package com.island.companion

import androidx.room.withTransaction
import org.json.JSONArray
import java.util.UUID

private fun Draft.photoIds() = (blocks.mapNotNull { it.photo } + photos.values).distinct()

internal class DiarySync(private val store: PrivateStore) {
    private val cache = store.cache
    private fun photos(api: DesktopApi, draft: Draft, transfer: Transfer) {
        for (id in draft.photoIds()) transfer.photo(store, id) { api.photo(draft.date, id) }
    }

    suspend fun push(api: DesktopApi, transfer: Transfer) {
        val drafts = cache.list("draft:").map { it to Draft.read(store.open(it)) }
        transfer.conflict = drafts.any { it.second.remote != null }
        transfer.forEach(drafts.filter { it.second.pending && it.second.remote == null }) { (entry, draft) ->
            if (transfer.locked) return@forEach
            try {
                for (block in draft.blocks.filter { it.kind == "photo" && it.source == null }) {
                    val id = requireNotNull(block.photo)
                    api.putPhoto(id, store.readPhoto(id)).check()
                }
                val body = draft.json().apply {
                    remove("pending")
                    remove("edited")
                    remove("remote")
                    remove("name")
                    remove("starred")
                    remove("photos")
                    if (!draft.appendOnly) put("base", JSONArray())
                }
                val reply = api.json("PUT", "/v2/diary/${draft.date}", body)
                val next = if (reply.code == 409) {
                    transfer.conflict = true
                    val remote = Draft.read(reply.json())
                    draft.copy(remote = remote, pending = false)
                } else Draft.read(reply.check().json())
                // An edit made while the request was in flight wins over the response.
                cache.updateIfCurrent(entry.id, entry.stamp, UUID.randomUUID().toString(), store.seal(entry.id, next.json()))
            } catch (failure: SyncResponse) {
                when (failure.status) {
                    423 -> transfer.locked = true
                    401 -> throw failure
                    else -> transfer.failure = failure
                }
            }
        }
    }

    // Only the PC decides which date is current. A conditional response is
    // reusable only while the original, unedited snapshot is still in Room.
    suspend fun pull(api: DesktopApi, transfer: Transfer) {
        val previous = cache.list("draft:").asSequence().map(store::open)
            .firstOrNull { it.has("etag") }
        val reply = api.index("/v2/diary", previous?.optionalString("etag"))
        val json = if (reply.code == 304) requireNotNull(previous) else reply.check().json()
        val today = Draft.read(json)
        val id = "draft:" + today.date
        photos(api, today, transfer)
        store.database.withTransaction {
            for (entry in cache.list("draft:")) {
                val draft = Draft.read(store.open(entry))
                if (draft.dirty) {
                    // Keep every file needed by an offline submission, even across midnight.
                    transfer.referencedImages.addAll(draft.photoIds())
                    draft.remote?.let { transfer.referencedImages.addAll(it.photoIds()) }
                } else if (entry.id != id) cache.remove(entry.id)
            }
            val current = cache.get(id)?.let(store::open)?.let { Draft.read(it) }
            if (current?.dirty != true && (reply.code != 304 || current == null)) {
                store.save(id, today.json().put("etag", reply.etag))
            }
            transfer.referencedImages.addAll(today.photoIds())
            cache.remove("history")
        }
    }
}
