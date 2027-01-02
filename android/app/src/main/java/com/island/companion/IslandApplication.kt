package com.island.companion

import android.app.Application
import android.content.Context
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import androidx.room.withTransaction
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.FileNotFoundException
import java.time.ZonedDateTime
import java.time.ZoneId
import java.util.concurrent.TimeUnit
import javax.net.ssl.SSLException
import kotlin.math.roundToInt

class IslandApplication : Application() {
    val island by lazy { IslandRepository(this) }

    override fun onCreate() {
        super.onCreate()
        WorkManager.getInstance(this).enqueueUniquePeriodicWork(
            "island-periodic-sync", ExistingPeriodicWorkPolicy.KEEP,
            PeriodicWorkRequestBuilder<SyncWorker>(30, TimeUnit.MINUTES)
                .setConstraints(syncConstraints()).build()
        )
    }
}

private fun syncConstraints() = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

class SyncWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val island = (applicationContext as IslandApplication).island
        return if (island.sync()) Result.success() else Result.retry()
    }
}

data class LocalState(
    val loaded: Boolean = false,
    val desktop: Desktop? = null,
    val tasks: JSONObject? = null,
    val taskRows: List<TaskRow> = emptyList(),
    val taskConflicts: Map<String, JSONObject> = emptyMap(),
    val pendingTaskDeletes: Int = 0,
    val drafts: List<Draft> = emptyList(),
    val growth: JSONObject? = null,
    val pendingCount: Int = 0,
    val cacheRevision: String? = null,
    val lastSyncedAt: Long? = null
) {
    fun now(): ZonedDateTime {
        val zone = tasks?.optionalString("timeZone")
        return runCatching { zone?.let { ZonedDateTime.now(ZoneId.of(it)) } }.getOrNull() ?: ZonedDateTime.now()
    }

    fun today(): String = now().toLocalDate().toString()
}

enum class SyncStatus {
    IDLE, WORKING, DONE, WAITING, LOCKED, CONFLICT, TASK_CONFLICT, UNPAIRED, FAILED,
    MEDIA_MISSING, IDENTITY, TOO_LARGE, STORAGE
}
enum class SyncStage { CONNECT, UPLOAD, GROWTH, DIARY, IMAGES }
class PendingChangesException : IllegalStateException()
enum class Resolution { DESKTOP, MERGE }

class IslandRepository(private val context: Context) {
    val store = PrivateStore(context)
    private val cache = store.cache
    private val syncLock = Mutex()
    private val taskSync = TaskSync(store)
    private val growthSync = GrowthSync(store)
    private val diarySync = DiarySync(store)
    val status = MutableStateFlow(SyncStatus.IDLE)
    val progress = MutableStateFlow<Pair<Int, Int>?>(null)
    val stage = MutableStateFlow(SyncStage.CONNECT)

    val state = cache.watch().map { rows ->
        val data = rows.associateTo(mutableMapOf()) { it.id to store.open(it) }
        val snapshot = data["tasks"]?.optionalString("manifest")?.let { id ->
            runCatching { growthSync.read(id) }.onFailure { status.value = SyncStatus.STORAGE }.getOrNull()
        }
        if (snapshot != null) data["tasks"] = snapshot.tasks
        val drafts = data.filterKeys { it.startsWith("draft:") }.values.map { Draft.read(it) }.sortedByDescending { it.date }
        val state = LocalState(
            loaded = true,
            desktop = data["desktop"]?.let { Desktop.read(it) },
            tasks = data["tasks"],
            growth = snapshot?.growth,
            cacheRevision = rows.filter { it.id == "tasks" || it.id == "images" }
                .joinToString { it.stamp },
            lastSyncedAt = data["last-sync"]?.getLong("at"),
            pendingCount = data.keys.count { it.startsWith("task:") || it.startsWith("task-change:") } +
                drafts.count { it.pending },
            taskConflicts = data.filterKeys { it.startsWith("task-conflict:") },
            pendingTaskDeletes = data.count { (key, change) -> key.startsWith("task-change:") && change.optString("kind") == "delete" },
            drafts = drafts
        )
        state.copy(taskRows = visibleTasks(data, state.today()))
    }.flowOn(Dispatchers.IO)

    private suspend fun hasLocalChanges() =
        cache.list("task:").isNotEmpty() || cache.list("task-change:").isNotEmpty() ||
            cache.list("task-conflict:").isNotEmpty() || cache.list("draft:").any { Draft.read(store.open(it)).dirty }

    suspend fun pair(payload: String) = withContext(Dispatchers.IO) {
        val invitation = JSONObject(payload)
        require(invitation.getInt("version") == 1)
        val current = Desktop.read(invitation).copy(token = null)
        syncLock.withLock {
            val previous = cache.get("desktop")?.let { Desktop.read(store.open(it)) }
            val switching = previous != null && previous.dataset != current.dataset
            if (switching && hasLocalChanges()) throw PendingChangesException()
            val reply = DesktopApi(current).json("POST", "/v1/pair",
                JSONObject().put("code", invitation.getString("code"))).check().json()
            val next = current.copy(token = reply.getString("token"), dataset = reply.getString("dataset"))
            require(next.dataset == current.dataset)
            store.database.withTransaction {
                if (switching) {
                    if (hasLocalChanges()) throw PendingChangesException()
                    taskSync.switchDesktop()
                    cache.list("draft:").forEach { cache.remove(it.id) }
                    cache.remove("history")
                    cache.remove("last-sync")
                }
                store.save("desktop", next.json())
            }
            if (switching) {
                store.pruneArchive(emptySet())
                store.pruneDownloads(emptySet())
            }
            status.value = SyncStatus.IDLE
        }
    }

    suspend fun updateAddress(address: String) = withContext(Dispatchers.IO) {
        syncLock.withLock {
            val desktop = cache.get("desktop")?.let { Desktop.read(store.open(it)) } ?: return@withLock
            store.save("desktop", desktop.copy(address = address.trim()).json())
        }
    }

    suspend fun addTask(input: TaskInput) = withContext(Dispatchers.IO) { taskSync.create(input) }

    suspend fun editTask(task: TaskRow, input: TaskInput) = withContext(Dispatchers.IO) { taskSync.edit(task, input) }

    suspend fun changeTask(task: TaskRow, action: TaskAction, title: String? = null) =
        withContext(Dispatchers.IO) { taskSync.change(task, action, title) }

    suspend fun clearTaskConflict(id: String) = withContext(Dispatchers.IO) { taskSync.clearConflict(id) }

    suspend fun persist(draft: Draft, editing: Boolean) = withContext(Dispatchers.IO) {
        store.database.withTransaction {
            val id = "draft:" + draft.date
            val current = cache.get(id)?.let { Draft.read(store.open(it)) }
            val next = if (editing) {
                if (current?.remote != null) draft.copy(remote = current.remote, pending = false) else draft
            } else {
                draft.copy(pending = true, edited = true)
            }
            store.save(id, next.json())
        }
    }

    suspend fun resolve(draft: Draft, action: Resolution) = withContext(Dispatchers.IO) {
        val remote = draft.remote ?: return@withContext
        val result = when (action) {
            Resolution.DESKTOP -> remote
            Resolution.MERGE -> {
                val localText = draft.blocks.filter { block ->
                    block.kind == "text" && block.text.isNotBlank() &&
                        remote.blocks.none { it.kind == "text" && it.text == block.text }
                }.map { it.copy(source = null) }
                val localPhotos = draft.blocks.filter { it.kind == "photo" && it.source == null }
                remote.copy(blocks = remote.blocks + localText + localPhotos, edited = true, pending = true)
            }
        }
        store.save("draft:" + draft.date, result.json())
    }

    // The sync panel exposes a date and an action, never an older diary body.
    suspend fun submitEarlierDraft(date: String, append: Boolean) = withContext(Dispatchers.IO) {
        store.database.withTransaction {
            val id = "draft:$date"
            val draft = cache.get(id)?.let { Draft.read(store.open(it)) } ?: return@withTransaction
            if (draft.pending || !draft.dirty || append != (draft.remote != null)) return@withTransaction
            val next = if (append) {
                val remote = requireNotNull(draft.remote)
                draft.copy(vault = remote.vault, revision = remote.revision, remote = null, appendOnly = true)
            } else draft
            store.save(id, next.copy(pending = true).json())
        }
    }

    suspend fun importPhoto(uri: Uri): DiaryBlock = withContext(Dispatchers.IO) {
        val bitmap = if (Build.VERSION.SDK_INT >= 28) {
            ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, uri)) { decoder, info, _ ->
                decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                val scale = 2000.0 / maxOf(info.size.width, info.size.height, 2000)
                decoder.setTargetSize(
                    (info.size.width * scale).roundToInt().coerceAtLeast(1),
                    (info.size.height * scale).roundToInt().coerceAtLeast(1)
                )
            }
        } else {
            val options = android.graphics.BitmapFactory.Options().apply { inJustDecodeBounds = true }
            context.contentResolver.openInputStream(uri).use { android.graphics.BitmapFactory.decodeStream(it, null, options) }
            options.inJustDecodeBounds = false
            while (maxOf(options.outWidth, options.outHeight) / options.inSampleSize.coerceAtLeast(1) > 3500) {
                options.inSampleSize = options.inSampleSize.coerceAtLeast(1) * 2
            }
            context.contentResolver.openInputStream(uri).use {
                android.graphics.BitmapFactory.decodeStream(it, null, options)
            } ?: throw IOException("Cannot read photo")
        }
        val bytes = ByteArrayOutputStream().use {
            try {
                if (!bitmap.compress(Bitmap.CompressFormat.JPEG, 87, it)) throw IOException("Cannot encode photo")
                it.toByteArray()
            } finally { bitmap.recycle() }
        }
        require(bytes.size <= 8 * 1024 * 1024)
        val id = sha256(bytes)
        store.writePhoto(id, bytes)
        DiaryBlock("photo", photo = id)
    }

    fun retryLater() {
        WorkManager.getInstance(context).enqueueUniqueWork(
            "island-retry-sync", ExistingWorkPolicy.KEEP,
            OneTimeWorkRequestBuilder<SyncWorker>().setConstraints(syncConstraints())
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 10, TimeUnit.MINUTES).build()
        )
    }

    suspend fun sync(): Boolean = withContext(Dispatchers.IO) {
        syncLock.withLock { syncOnce() }
    }

    private suspend fun syncOnce(): Boolean {
        val transfer = Transfer(progress)
        stage.value = SyncStage.CONNECT
        try {
            growthSync.cleanLocalIndex()
            val desktop = cache.get("desktop")?.let { Desktop.read(store.open(it)) } ?: return true
            status.value = SyncStatus.WORKING
            val api = DesktopApi(desktop)
            val dataset = api.syncDataset()

            stage.value = SyncStage.UPLOAD
            lateinit var active: String
            val taskConflict = taskSync.sync(api, transfer) {
                diarySync.push(api, transfer)
                stage.value = SyncStage.GROWTH
                growthSync.download(api, dataset, transfer).also { active = it.getString("manifest") }
            }
            if (!transfer.locked) {
                stage.value = SyncStage.DIARY
                try {
                    diarySync.pull(api, transfer)
                    store.pruneArchive(growthSync.files(active))
                } catch (failure: SyncResponse) {
                    when (failure.status) {
                        423 -> transfer.locked = true
                        401 -> throw failure
                        else -> transfer.failure = failure
                    }
                }
            }
            stage.value = SyncStage.IMAGES
            growthSync.images(api, active, transfer)
            transfer.failure?.let { throw it }
            if (!transfer.locked) store.pruneDownloads(transfer.referencedImages)
            store.pruneLargeEntries()
            if (!transfer.locked && !transfer.missingMedia) {
                store.save("last-sync", JSONObject().put("at", System.currentTimeMillis()))
            }
            status.value = when {
                transfer.conflict -> SyncStatus.CONFLICT
                taskConflict -> SyncStatus.TASK_CONFLICT
                transfer.locked -> SyncStatus.LOCKED
                transfer.missingMedia -> SyncStatus.MEDIA_MISSING
                else -> SyncStatus.DONE
            }
            return !transfer.locked
        } catch (cancelled: CancellationException) {
            status.value = SyncStatus.IDLE
            throw cancelled
        } catch (failure: SyncResponse) {
            status.value = when (failure.status) {
                401 -> SyncStatus.UNPAIRED
                413 -> SyncStatus.TOO_LARGE
                423 -> SyncStatus.LOCKED
                else -> SyncStatus.FAILED
            }
            return failure.status in 400..499 && failure.status !in listOf(409, 423)
        } catch (failure: Exception) {
            status.value = when (failure) {
                is SSLException -> SyncStatus.IDENTITY
                is FileNotFoundException, is LocalWriteFailure, is android.database.SQLException,
                is java.security.GeneralSecurityException -> SyncStatus.STORAGE
                is IOException -> SyncStatus.WAITING
                else -> SyncStatus.FAILED
            }
            return status.value != SyncStatus.WAITING
        } finally {
            progress.value = null
            if (transfer.imagesChanged) {
                try {
                    store.save("images", JSONObject())
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (_: Exception) {
                    status.value = SyncStatus.STORAGE
                }
            }
        }
    }
}
