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
import java.security.KeyStore
import java.security.MessageDigest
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

    private fun encrypt(bytes: ByteArray, id: String): ByteArray {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, secret)
        cipher.updateAAD(id.toByteArray())
        return cipher.iv + cipher.doFinal(bytes)
    }

    private fun decrypt(bytes: ByteArray, id: String): ByteArray {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, secret, GCMParameterSpec(128, bytes, 0, 12))
        cipher.updateAAD(id.toByteArray())
        return cipher.doFinal(bytes, 12, bytes.size - 12)
    }

    fun seal(id: String, data: JSONObject) = encrypt(data.toString().toByteArray(), id)
    fun open(entry: Entry) = JSONObject(decrypt(entry.payload, entry.id).decodeToString())

    fun photoExists(id: String) = photoFile(id).exists()
    fun readPhoto(id: String): ByteArray = decrypt(photoFile(id).readBytes(), id)

    fun writePhoto(id: String, bytes: ByteArray) {
        val file = androidx.core.util.AtomicFile(photoFile(id))
        val out = file.startWrite()
        try {
            out.write(encrypt(bytes, id))
            file.finishWrite(out)
        } catch (failure: Exception) {
            file.failWrite(out)
            throw failure
        }
    }

    private fun photoFile(id: String): File {
        require(id.matches(Regex("[a-f0-9]{64}")))
        return File(photos, id)
    }
}

fun sha256(bytes: ByteArray): String =
    MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }

fun JSONObject.optionalString(key: String): String? = if (isNull(key)) null else getString(key)
fun JSONArray.objects(): List<JSONObject> = List(length(), ::getJSONObject)

data class DiaryBlock(val kind: String, val text: String = "", val photo: String? = null, val source: Int? = null) {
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
    val remote: Draft? = null
) {
    fun json(): JSONObject = JSONObject()
        .put("date", date).put("vault", vault ?: JSONObject.NULL).put("revision", revision ?: JSONObject.NULL)
        .put("blocks", JSONArray(blocks.map { it.json() })).put("pending", pending).put("edited", edited)
        .put("remote", remote?.json() ?: JSONObject.NULL)

    companion object {
        fun read(value: JSONObject): Draft = Draft(
            value.getString("date"), value.optionalString("vault"), value.optionalString("revision"),
            value.getJSONArray("blocks").objects().map { DiaryBlock.read(it) },
            value.optBoolean("pending"), value.optBoolean("edited"), value.optJSONObject("remote")?.let(::read)
        )

        fun empty(date: String) = Draft(date, null, null, emptyList())
    }
}
