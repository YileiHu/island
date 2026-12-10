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
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID
import java.util.concurrent.TimeUnit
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
    val drafts: List<Draft> = emptyList()
) {
    fun today(): String {
        val zone = tasks?.optionalString("timeZone")
        val date = runCatching { zone?.let { LocalDate.now(ZoneId.of(it)) } }.getOrNull() ?: LocalDate.now()
        return date.toString()
    }
}

enum class SyncStatus { IDLE, WORKING, DONE, WAITING, LOCKED, CONFLICT, TASK_CONFLICT, UNPAIRED, FAILED }
enum class Resolution { DESKTOP, MERGE }

class IslandRepository(private val context: Context) {
    val store = PrivateStore(context)
    private val cache = store.cache
    private val syncLock = Mutex()
    private val taskSync = TaskSync(store)
    val status = MutableStateFlow(SyncStatus.IDLE)

    val state = cache.watch().map { rows ->
        val data = rows.associate { it.id to store.open(it) }
        val state = LocalState(
            loaded = true,
            desktop = data["desktop"]?.let { Desktop.read(it) },
            tasks = data["tasks"],
            taskConflicts = data.filterKeys { it.startsWith("task-conflict:") },
            pendingTaskDeletes = data.count { (key, change) -> key.startsWith("task-change:") && change.optString("kind") == "delete" },
            drafts = data.filterKeys { it.startsWith("draft:") }.values.map { Draft.read(it) }.sortedByDescending { it.date }
        )
        state.copy(taskRows = visibleTasks(data, state.today()))
    }

    private suspend fun save(id: String, json: JSONObject) =
        cache.put(Entry(id, UUID.randomUUID().toString(), store.seal(id, json)))

    suspend fun pair(payload: String) = withContext(Dispatchers.IO) {
        val invitation = JSONObject(payload)
        require(invitation.getInt("version") == 1)
        val current = Desktop.read(invitation)
        val token = DesktopApi(current).json("POST", "/v1/pair",
            JSONObject().put("code", invitation.getString("code"))).check().json().getString("token")
        syncLock.withLock {
            val previous = cache.get("desktop")?.let { Desktop.read(store.open(it)) }
            if (previous != null && previous.fingerprint != current.fingerprint) {
                taskSync.switchDesktop()
            }
            save("desktop", current.copy(token = token).json())
        }
    }

    suspend fun updateAddress(address: String) = withContext(Dispatchers.IO) {
        syncLock.withLock {
            val desktop = cache.get("desktop")?.let { Desktop.read(store.open(it)) } ?: return@withLock
            save("desktop", desktop.copy(address = address.trim()).json())
        }
    }

    suspend fun addTask(title: String, scheduledDate: String?) = withContext(Dispatchers.IO) {
        taskSync.create(title, scheduledDate)
    }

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
            save(id, next.json())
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
        save("draft:" + draft.date, result.json())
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
        val desktop = cache.get("desktop")?.let { Desktop.read(store.open(it)) } ?: return true
        status.value = SyncStatus.WORKING
        return try {
            val api = DesktopApi(desktop)
            val taskConflict = taskSync.sync(api)
            var locked = false
            var conflict = false
            for (entry in cache.list("draft:")) {
                val draft = Draft.read(store.open(entry))
                if (draft.remote != null) conflict = true
                if (!draft.pending || draft.remote != null) continue
                try {
                    for (photo in draft.blocks.filter { it.kind == "photo" && it.source == null }) {
                        val id = requireNotNull(photo.photo)
                        api.putPhoto(id, store.readPhoto(id)).check()
                    }
                    val reply = api.json("PUT", "/v1/diary/${draft.date}", draft.json().removeLocalFields())
                    val next = if (reply.code == 409) {
                        conflict = true
                        val remote = Draft.read(reply.json())
                        fetchPhotos(api, remote)
                        draft.copy(remote = remote, pending = false)
                    } else {
                        Draft.read(reply.check().json())
                    }
                    cache.updateIfCurrent(entry.id, entry.stamp, UUID.randomUUID().toString(), store.seal(entry.id, next.json()))
                } catch (failure: SyncResponse) {
                    if (failure.status == 423) locked = true else throw failure
                }
            }
            val today = api.json("GET", "/v1/diary")
            if (today.code == 423) {
                locked = true
            } else {
                val remote = Draft.read(today.check().json())
                fetchPhotos(api, remote)
                store.database.withTransaction {
                    val id = "draft:" + remote.date
                    val old = cache.get(id)?.let { Draft.read(store.open(it)) }
                    if (old == null || !old.edited && !old.pending && old.remote == null) save(id, remote.json())
                    for (entry in cache.list("draft:")) {
                        val previous = Draft.read(store.open(entry))
                        if (previous.date < remote.date && !previous.edited && !previous.pending && previous.remote == null) {
                            cache.remove(entry.id)
                        }
                    }
                }
            }
            status.value = when {
                conflict -> SyncStatus.CONFLICT
                taskConflict -> SyncStatus.TASK_CONFLICT
                locked -> SyncStatus.LOCKED
                else -> SyncStatus.DONE
            }
            !locked
        } catch (failure: SyncResponse) {
            status.value = if (failure.status == 401) SyncStatus.UNPAIRED else SyncStatus.FAILED
            failure.status in 400..499
        } catch (_: IOException) {
            status.value = SyncStatus.WAITING
            false
        }
    }

    private fun JSONObject.removeLocalFields() = apply {
        remove("pending")
        remove("edited")
        remove("remote")
    }

    private fun fetchPhotos(api: DesktopApi, draft: Draft) {
        draft.blocks.mapNotNull(DiaryBlock::photo).distinct().forEach { photo ->
            if (!store.photoExists(photo)) {
                val reply = api.photo(draft.date, photo)
                if (reply.code in 200..299) store.writePhoto(photo, reply.bytes)
            }
        }
    }
}
