package com.island.companion

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import androidx.room.Dao
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import kotlinx.coroutines.flow.Flow
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.security.KeyStore
import java.security.MessageDigest
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

@Entity
data class Entry(@PrimaryKey val id: String, val stamp: String, val payload: ByteArray)

@Dao
interface Cache {
    @Query("SELECT * FROM Entry ORDER BY id")
    fun watch(): Flow<List<Entry>>

    @Query("SELECT * FROM Entry WHERE id = :id")
    suspend fun get(id: String): Entry?

    @Query("SELECT * FROM Entry WHERE id LIKE :prefix || '%' ORDER BY id")
    suspend fun list(prefix: String): List<Entry>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun put(entry: Entry)

    @Query("DELETE FROM Entry WHERE id = :id")
    suspend fun remove(id: String)

    @Query("UPDATE Entry SET stamp = :next, payload = :payload WHERE id = :id AND stamp = :previous")
    suspend fun updateIfCurrent(id: String, previous: String, next: String, payload: ByteArray): Int
}

@Database(entities = [Entry::class], version = 1, exportSchema = false)
abstract class IslandDatabase : RoomDatabase() {
    abstract fun cache(): Cache
}

class PrivateStore(context: Context) {
    val database = Room.databaseBuilder(context, IslandDatabase::class.java, "island.db").build()
    val cache = database.cache()
    private val photos = File(context.noBackupFilesDir, "diary-photos").apply { mkdirs() }
    private val downloads = File(context.noBackupFilesDir, "synced-images").apply { mkdirs() }
    private val archive = File(context.noBackupFilesDir, "sync-archive").apply { mkdirs() }
    private val large = File(context.noBackupFilesDir, "local-entries").apply { mkdirs() }

    private val secret: SecretKey by lazy {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        val alias = "island-companion-storage"
        (store.getKey(alias, null) as SecretKey?) ?: KeyGenerator.getInstance(
            KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore"
        ).run {
            init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build())
            generateKey()
        }
    }

    private fun writer(id: String): Cipher {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, secret)
        cipher.updateAAD(id.toByteArray())
        return cipher
    }

    private fun decrypt(bytes: ByteArray, id: String): ByteArray {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, secret, GCMParameterSpec(128, bytes, 0, 12))
        cipher.updateAAD(id.toByteArray())
        return cipher.doFinal(bytes, 12, bytes.size - 12)
    }

    // A long conflict contains both versions. Keep its payload outside Room's CursorWindow.
    // Files are immutable so a failed transaction cannot overwrite the previous draft.
    fun seal(id: String, data: JSONObject): ByteArray {
        val bytes = data.toString().toByteArray()
        val payload = if (bytes.size > 512 * 1024) {
            // A fresh ref also prevents a pending save from reusing a file selected for cleanup.
            val ref = sha256(UUID.randomUUID().toString().toByteArray())
            write(file(large, ref), "local:$ref", bytes)
            JSONObject().put("_largeEntry", ref).toString().toByteArray()
        } else bytes
        val cipher = writer(id)
        return cipher.iv + cipher.doFinal(payload)
    }

    suspend fun save(id: String, data: JSONObject) =
        cache.put(Entry(id, UUID.randomUUID().toString(), seal(id, data)))

    private fun envelope(entry: Entry) = JSONObject(decrypt(entry.payload, entry.id).decodeToString())

    fun open(entry: Entry): JSONObject {
        val data = envelope(entry)
        val ref = data.optionalString("_largeEntry") ?: return data
        return JSONObject(decrypt(file(large, ref).readBytes(), "local:$ref").decodeToString())
    }

    suspend fun pruneLargeEntries() {
        val cutoff = System.currentTimeMillis() - 24 * 60 * 60 * 1000L
        val stale = large.listFiles()?.filter { it.isFile && it.lastModified() < cutoff }.orEmpty()
        if (stale.isEmpty()) return
        val live = cache.list("").mapNotNull { envelope(it).optionalString("_largeEntry") }.toSet()
        stale.filterNot { it.name in live }.forEach { it.delete() }
    }

    fun photoExists(id: String) = file(photos, id).isFile || file(downloads, id).isFile
    fun readPhoto(id: String): ByteArray {
        val local = file(photos, id)
        val target = if (local.isFile) local else file(downloads, id)
        return try {
            decrypt(target.readBytes(), id)
        } catch (failure: javax.crypto.AEADBadTagException) {
            if (target != local) target.delete()
            throw failure
        }
    }
    @Synchronized
    fun writePhoto(id: String, bytes: ByteArray) = write(file(photos, id), id, bytes)
    fun writeDownload(id: String, bytes: ByteArray) = write(file(downloads, id), id, bytes)

    @Synchronized
    fun pruneDownloads(keep: Set<String>) {
        downloads.listFiles()?.forEach { if (it.name !in keep && it.isFile) it.delete() }
        // An import can reach disk before its editor change reaches Room. Only
        // expire unreferenced app copies after a full day. Never touch the gallery.
        val cutoff = System.currentTimeMillis() - 24 * 60 * 60 * 1000L
        photos.listFiles()?.forEach {
            if (it.isFile && it.name !in keep && it.lastModified() in 1L until cutoff) it.delete()
        }
    }

    // Keep large growth pages outside Room and its CursorWindow.
    fun hasBlob(id: String) = file(archive, id).isFile
    fun readBlob(id: String): ByteArray {
        val target = file(archive, id)
        return try {
            decrypt(target.readBytes(), "archive:$id")
        } catch (failure: Exception) {
            // Only these disposable downloads may be invalidated. Local drafts are never removed here.
            if (failure is javax.crypto.AEADBadTagException || target.length() < 28) target.delete()
            throw failure
        }
    }
    fun writeBlob(id: String, bytes: ByteArray) = write(file(archive, id), "archive:$id", bytes)

    fun storeIndex(index: JSONObject): String {
        val bytes = index.toString().toByteArray()
        val id = sha256(bytes)
        if (!hasBlob(id) || runCatching { readBlob(id) }.isFailure) writeBlob(id, bytes)
        return id
    }

    fun readIndex(id: String) = JSONObject(readBlob(id).decodeToString())

    fun removeArchiveFiles(ids: Set<String>) {
        ids.forEach { file(archive, it).delete() }
    }

    fun pruneArchive(keep: Set<String>) {
        archive.listFiles()?.forEach { if (it.name !in keep && it.isFile) it.delete() }
    }

    private fun write(target: File, id: String, bytes: ByteArray) {
        val file = androidx.core.util.AtomicFile(target)
        val out = try { file.startWrite() } catch (failure: IOException) { throw LocalWriteFailure(failure) }
        try {
            val cipher = writer(id)
            out.write(cipher.iv)
            var offset = 0
            while (offset < bytes.size) {
                val length = minOf(64 * 1024, bytes.size - offset)
                cipher.update(bytes, offset, length)?.let { out.write(it) }
                offset += length
            }
            out.write(cipher.doFinal())
            file.finishWrite(out)
        } catch (failure: Exception) {
            file.failWrite(out)
            throw LocalWriteFailure(failure)
        }
    }

    private fun file(folder: File, id: String): File {
        require(id.matches(Regex("[a-f0-9]{64}")))
        return File(folder, id)
    }
}

internal class LocalWriteFailure(cause: Throwable) : IOException(cause)

fun sha256(bytes: ByteArray): String =
    MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

fun JSONObject.optionalString(key: String): String? = if (isNull(key)) null else getString(key)
internal fun JSONObject.rows(key: String) = optJSONArray(key)?.objects().orEmpty()
internal fun JSONObject.optionalId(key: String) = if (isNull(key)) null else getLong(key)
fun JSONArray.objects(): List<JSONObject> = List(length(), ::getJSONObject)
fun JSONArray.strings(): List<String> = List(length(), ::getString)

data class DiaryBlock(
    val kind: String, val text: String = "", val photo: String? = null, val source: Int? = null
) {
    fun json() = JSONObject().put("kind", kind).apply {
        if (kind != "photo") put("text", text)
        if (photo != null) put("photo", photo)
        if (source != null) put("source", source)
    }

    companion object {
        fun read(value: JSONObject) = DiaryBlock(
            value.getString("kind"), value.optString("text"), value.optionalString("photo"),
            if (value.isNull("source")) null else value.getInt("source")
        )
    }
}

data class Draft(
    val date: String,
    val vault: String?,
    val revision: String?,
    val blocks: List<DiaryBlock>,
    val pending: Boolean = false,
    val edited: Boolean = false,
    val remote: Draft? = null,
    val name: String? = null,
    val starred: Boolean = false,
    val appendOnly: Boolean = false,
    val base: List<String> = emptyList(),
    val photos: Map<String, String> = emptyMap()
) {
    val dirty get() = edited || pending || remote != null

    fun appendTo(remote: Draft) = copy(
        vault = remote.vault, revision = remote.revision, remote = null, appendOnly = true, pending = true
    )

    fun json(): JSONObject = JSONObject()
        .put("date", date).put("vault", vault ?: JSONObject.NULL).put("revision", revision ?: JSONObject.NULL)
        .put("blocks", JSONArray(blocks.map { it.json() })).put("pending", pending).put("edited", edited)
        .put("remote", remote?.json() ?: JSONObject.NULL).put("name", name).put("starred", starred).put("appendOnly", appendOnly)
        .put("base", JSONArray(base)).put("photos", JSONObject(photos))

    companion object {
        fun read(value: JSONObject): Draft = Draft(
            value.getString("date"), value.optionalString("vault"), value.optionalString("revision"),
            value.getJSONArray("blocks").objects().map { DiaryBlock.read(it) },
            value.optBoolean("pending"), value.optBoolean("edited"), value.optJSONObject("remote")?.let(::read),
            value.optionalString("name"), value.optBoolean("starred"), value.optBoolean("appendOnly"),
            value.getJSONArray("base").strings(), value.getJSONObject("photos").let { photos ->
                photos.keys().asSequence().associateWith { photos.getString(it) }
            }
        )

        fun empty(date: String) = Draft(date, null, null, emptyList())
    }
}
