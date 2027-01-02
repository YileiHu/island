package com.island.companion

import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream

internal class Transfer(private val progress: MutableStateFlow<Pair<Int, Int>?>) {
    var missingMedia = false
    var imagesChanged = false
    var pagesChanged = false
    var locked = false
    var conflict = false
    var failure: SyncResponse? = null
    val referencedImages = mutableSetOf<String>()

    suspend fun <T> forEach(items: Collection<T>, action: suspend (T) -> Unit) {
        if (items.isEmpty()) return
        progress.value = 0 to items.size
        for ((index, item) in items.withIndex()) {
            currentCoroutineContext().ensureActive()
            action(item)
            progress.value = index + 1 to items.size
        }
        progress.value = null
    }

    fun photo(store: PrivateStore, id: String, fetch: () -> Reply) {
        if (store.photoExists(id)) return
        val reply = fetch()
        when (reply.code) {
            404 -> missingMedia = true
            413 -> failure = SyncResponse(413)
            else -> {
                store.writeDownload(id, reply.check().bytes)
                imagesChanged = true
            }
        }
    }
}

internal data class GrowthBundle(val tasks: JSONObject, val growth: JSONObject)

// Only fetch sections that have a reader on this phone, even from an older desktop.
private val supportedSections = taskGroups.toSet() + setOf(
    "seasons", "domains", "capabilities", "challenges", "artifacts",
    "evidence", "snapshots", "rankEvents", "diaryDays", "relations"
)

private fun JSONObject.pages() = getJSONObject("sections").let { sections ->
    supportedSections.filter(sections::has).associateWith { sections.getJSONArray(it).strings() }
}

private fun JSONObject.stripUnsupported(): Set<String> {
    val sections = getJSONObject("sections")
    val obsolete = sections.keys().asSequence().filterNot { it in supportedSections }.toList()
    return obsolete.flatMap { name ->
        val pages = sections.getJSONArray(name).strings()
        sections.remove(name)
        pages
    }.toSet()
}

/** Room holds a pointer only. The old manifest remains readable until all new pages are durable. */
internal class GrowthSync(private val store: PrivateStore) {
    private var cached: Pair<String, GrowthBundle>? = null

    @Synchronized
    fun read(id: String): GrowthBundle {
        cached?.takeIf { it.first == id }?.let { return it.second }
        val index = store.readIndex(id)
        val tasks = JSONObject().put("timeZone", index.getString("timeZone"))
        val growth = JSONObject()
        for ((name, pages) in index.pages()) {
            // A UTF-8 character or a single long Markdown field can straddle a page boundary.
            val bytes = ByteArrayOutputStream()
            pages.forEach { bytes.write(store.readBlob(it)) }
            val rows = JSONArray(bytes.toString("UTF-8"))
            val target = if (name in taskGroups) tasks else growth
            target.put(name, rows)
        }
        require(taskGroups.all(tasks::has) && growth.has("seasons") && growth.has("artifacts"))
        return GrowthBundle(tasks, growth).also { cached = id to it }
    }

    // Called under syncLock before networking. Only remove retired growth pages here.
    suspend fun cleanLocalIndex() {
        val pointer = store.cache.get("tasks")?.let(store::open) ?: return
        val old = pointer.optionalString("manifest") ?: return
        val index = runCatching { store.readIndex(old) }.getOrNull() ?: return
        val retired = index.stripUnsupported()
        if (retired.isEmpty()) return
        val keep = index.pages().values.flatten().toMutableSet()
        val current = store.storeIndex(index)
        keep.add(current)
        store.save("tasks", pointer.put("manifest", current))
        store.removeArchiveFiles((retired + old) - keep)
    }

    suspend fun download(api: DesktopApi, dataset: String, transfer: Transfer): JSONObject {
        val pointer = store.cache.get("tasks")?.let(store::open)
        val previous = pointer?.optionalString("manifest")?.let { runCatching { store.readIndex(it) }.getOrNull() }
        val reply = api.index("/v1/growth", previous?.let { pointer?.optionalString("etag") })
        val index = if (reply.code == 304) requireNotNull(previous) else reply.check().json()
        if (index.getString("dataset") != dataset) throw SyncResponse(401)
        val stripped = index.stripUnsupported()
        val needed = index.pages().values.flatten().distinct().filterNot(store::hasBlob)
        transfer.pagesChanged = needed.isNotEmpty() || previous == null
        transfer.forEach(needed) { id ->
            val bytes = api.page(id).check().bytes
            require(sha256(bytes) == id)
            store.writeBlob(id, bytes)
        }
        val id = if (reply.code == 304 && stripped.isEmpty()) requireNotNull(pointer).getString("manifest")
            else store.storeIndex(index)
        read(id) // Reject an incomplete snapshot before acknowledging any queued task changes.
        return JSONObject().put("manifest", id).put("etag", reply.etag)
    }

    suspend fun images(api: DesktopApi, manifest: String, transfer: Transfer) {
        val images = store.readIndex(manifest).getJSONArray("media").strings()
        transfer.referencedImages.addAll(images)
        transfer.forEach(images.filterNot(store::photoExists)) { id -> transfer.photo(store, id) { api.workImage(id) } }
    }

    fun files(manifest: String): Set<String> =
        store.readIndex(manifest).pages().values.flatten().toSet() + manifest
}
