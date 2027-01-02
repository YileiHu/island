package com.island.companion

import androidx.room.withTransaction
import org.json.JSONObject
import java.time.LocalDate
import java.util.UUID

data class TaskRow(
    val key: String,
    val title: String,
    val completed: Boolean,
    val group: String,
    val revision: String? = null,
    val start: String? = null,
    val end: String? = null,
    val pending: Boolean = false,
    val notes: String = "",
    val capability: String? = null,
    val challenge: String? = null,
    val createdAt: String? = null,
    val completedAt: String? = null,
    val firstCompletedAt: String? = null,
    val uid: String? = null,
    val capabilityId: Long? = null,
    val challengeId: Long? = null
) {
    val id: Long? get() = key.removePrefix("pc:").toLongOrNull()
}

enum class TaskAction(val wire: String) { RENAME("rename"), COMPLETE("complete"), DELETE("delete") }

data class TaskOption(
    val id: Long, val label: String, val group: String = "", val capabilityId: Long? = null
)

internal data class TaskOptions(
    val capabilities: List<TaskOption> = emptyList(),
    val challenges: List<TaskOption> = emptyList()
) {
    companion object {
        fun from(growth: JSONObject?, today: String): TaskOptions {
            if (growth == null) return TaskOptions()
            val byDomain = growth.rows("capabilities").groupBy { it.getLong("domainId") }
            val capabilities = growth.rows("domains").flatMap { domain ->
                byDomain[domain.getLong("id")].orEmpty().sortedBy { it.getString("name") }.map {
                    TaskOption(it.getLong("id"), it.getString("name"), domain.getString("name"))
                }
            }
            val seasons = growth.rows("seasons")
            val current = seasons.firstOrNull { today in it.getString("startDate")..it.getString("endDate") }
            val bySeason = growth.rows("challenges").filter { it.optString("status") == "open" }
                .groupBy { it.getLong("seasonId") }
            val challenges = seasons.filter { it === current || current == null && it.getString("endDate") >= today }
                .flatMap { season ->
                    bySeason[season.getLong("id")].orEmpty().map {
                        TaskOption(it.getLong("id"), it.getString("title"), season.getString("title"),
                            it.optionalId("capabilityId"))
                    }
                }
            return TaskOptions(capabilities, challenges)
        }
    }
}

data class TaskInput(
    val title: String, val scheduledDate: String? = null, val dueDate: String? = null, val notes: String = "",
    val capability: TaskOption? = null, val challenge: TaskOption? = null
) {
    fun linksChanged(task: TaskRow) = capability?.id != task.capabilityId || challenge?.id != task.challengeId

    // Keep display labels for offline rows and conflict review, send only IDs to the PC.
    fun links() = JSONObject().put("capabilityId", capability?.id ?: JSONObject.NULL)
        .put("challengeId", challenge?.id ?: JSONObject.NULL)
        .put("capability", capability?.label).put("challenge", challenge?.label)

    fun writeTo(data: JSONObject) = data.put("title", title.trim()).put("scheduledDate", scheduledDate)
        .put("dueDate", dueDate).put("notes", notes.trim()).put("links", links())
}

private fun TaskRow.withLinks(links: JSONObject?): TaskRow = if (links == null) this else copy(
    capabilityId = links.optionalId("capabilityId"), challengeId = links.optionalId("challengeId"),
    capability = links.optionalString("capability"), challenge = links.optionalString("challenge")
)

val taskGroups = listOf("overdue", "today", "soon", "later", "undated", "completed")

private const val CREATION = "task:"
private const val CHANGE = "task-change:"
private const val LINK = "task-link:"
private const val CONFLICT = "task-conflict:"

internal fun TaskRow.activeGroup(today: String): String {
    val first = start ?: end ?: return "undated"
    val last = end ?: first
    val lo = minOf(first, last)
    return when {
        last < today -> "overdue"
        lo <= today -> "today"
        lo <= LocalDate.parse(today).plusDays(7).toString() -> "soon"
        else -> "later"
    }
}

fun visibleTasks(data: Map<String, JSONObject>, today: String): List<TaskRow> {
    val snapshot = data["tasks"]
    val rows = linkedMapOf<String, TaskRow>()
    for ((key, task) in data.entries.reversed()) {
        if (!key.startsWith(CREATION)) continue
        val local = key.removePrefix(CREATION)
        val completed = task.optBoolean("completed")
        val row = TaskRow(local, task.getString("title"), completed, "undated",
            start = task.optionalString("scheduledDate"), end = task.optionalString("dueDate"),
            notes = task.optString("notes"), pending = true).withLinks(task.optJSONObject("links"))
        rows[local] = row.copy(group = if (completed) "completed" else row.activeGroup(today))
    }
    for (group in taskGroups) {
        for (task in snapshot?.optJSONArray(group)?.objects().orEmpty()) {
            val key = "pc:" + task.getLong("id")
            rows[key] = TaskRow(key, task.getString("title"), !task.isNull("completedAt"), group,
                task.optionalString("revision"), task.optionalString("scheduledDate"), task.optionalString("dueDate"),
                notes = task.optString("notes"),
                capability = task.optJSONObject("capability")?.getString("name"),
                challenge = task.optJSONObject("challenge")?.getString("title"),
                createdAt = task.optionalString("createdAt"), completedAt = task.optionalString("completedAt"),
                firstCompletedAt = task.optionalString("firstCompletedAt"), uid = task.optionalString("uid"),
                capabilityId = task.optJSONObject("capability")?.getLong("id"),
                challengeId = task.optJSONObject("challenge")?.getLong("id"))
        }
    }
    for ((key, change) in data) {
        if (!key.startsWith(CHANGE)) continue
        val target = change.getString("key")
        val resolved = if (rows.containsKey(target)) target else {
            data[LINK + target]?.let { "pc:" + it.getLong("id") } ?: target
        }
        val row = rows[resolved] ?: continue
        when (change.getString("kind")) {
            "edit" -> {
                val updated = row.copy(
                    title = change.optionalString("title") ?: row.title,
                    notes = change.optionalString("notes") ?: row.notes,
                    start = if (change.has("scheduledDate")) change.optionalString("scheduledDate") else row.start,
                    end = if (change.has("dueDate")) change.optionalString("dueDate") else row.end,
                    pending = true
                ).withLinks(change.optJSONObject("links"))
                rows[resolved] = updated.copy(group = if (updated.completed) "completed" else updated.activeGroup(today))
            }
            "rename" -> rows[resolved] = row.copy(title = change.getString("title"), pending = true)
            "complete" -> {
                val completed = change.getBoolean("completed")
                rows[resolved] = row.copy(completed = completed, group = if (completed) "completed" else row.activeGroup(today), pending = true)
            }
            "delete" -> rows.remove(resolved)
        }
    }
    return rows.values.toList()
}

internal class TaskSync(private val store: PrivateStore) {
    private val cache = store.cache


    suspend fun create(input: TaskInput) {
        require(input.title.trim().length in 1..500 && input.notes.length <= 100000)
        store.save(CREATION + UUID.randomUUID(), input.writeTo(JSONObject()))
    }

    suspend fun edit(task: TaskRow, input: TaskInput) {
        require(input.title.trim().length in 1..500 && (input.notes == task.notes || input.notes.length <= 100000))
        if (input.scheduledDate == task.start && input.dueDate == task.end && input.notes == task.notes && !input.linksChanged(task)) {
            if (input.title.trim() != task.title) change(task, TaskAction.RENAME, input.title)
            return
        }
        change(task, TaskAction.RENAME, input.title, input)
    }

    suspend fun change(task: TaskRow, action: TaskAction, title: String? = null, edit: TaskInput? = null) =
        store.database.withTransaction {
            if (action == TaskAction.RENAME) require(title != null && title.trim().length in 1..500)
            val localId = CREATION + task.key
            val local = if (task.id == null) cache.get(localId)?.let(store::open) else null
            if (local != null && !local.optBoolean("started")) {
                when (action) {
                    TaskAction.RENAME -> store.save(localId, edit?.writeTo(local) ?: local.put("title", title!!.trim()))
                    TaskAction.COMPLETE -> store.save(localId, local.put("completed", !task.completed))
                    TaskAction.DELETE -> cache.remove(localId)
                }
                return@withTransaction
            }

            val sequence = (cache.get("task-sequence")?.let(store::open)?.getLong("value") ?: 0L) + 1
            store.save("task-sequence", JSONObject().put("value", sequence))
            val change = JSONObject().put("key", task.key).put("operation", UUID.randomUUID().toString())
                .put("kind", if (edit == null) action.wire else "edit").put("label", task.title).apply {
                    when (action) {
                        TaskAction.RENAME -> {
                            val nextTitle = requireNotNull(title).trim()
                            if (nextTitle != task.title) put("title", nextTitle)
                                .put("expectedTitleHash", sha256(task.title.toByteArray()))
                            if (edit != null) {
                                if (edit.linksChanged(task)) {
                                    put("links", edit.links()
                                        .put("expectedCapabilityId", task.capabilityId ?: JSONObject.NULL)
                                        .put("expectedChallengeId", task.challengeId ?: JSONObject.NULL))
                                }
                                if (edit.notes != task.notes) put("notes", edit.notes)
                                    .put("expectedNotesHash", sha256(task.notes.toByteArray()))
                                if (edit.scheduledDate != task.start) put("scheduledDate", edit.scheduledDate ?: JSONObject.NULL)
                                    .put("expectedScheduledDate", task.start ?: JSONObject.NULL)
                                if (edit.dueDate != task.end) put("dueDate", edit.dueDate ?: JSONObject.NULL)
                                    .put("expectedDueDate", task.end ?: JSONObject.NULL)
                            }
                        }
                        TaskAction.COMPLETE -> put("completed", !task.completed).put("expectedCompleted", task.completed)
                        TaskAction.DELETE -> put("revision", task.revision)
                    }
                }
            store.save(CHANGE + sequence.toString().padStart(20, '0'), change)
        }

    suspend fun clearConflict(id: String) {
        if (id.startsWith(CONFLICT)) cache.remove(id)
    }

    suspend fun switchDesktop() = store.database.withTransaction {
        cache.remove("tasks")
        cache.list(LINK).forEach { cache.remove(it.id) }
        for (entry in cache.list(CHANGE) + cache.list(CREATION).filter { store.open(it).optBoolean("started") }) {
            retainConflict(entry, store.open(entry))
        }
    }

    private suspend fun retainConflict(entry: Entry, input: JSONObject) {
        store.save(CONFLICT + entry.id, input)
        cache.remove(entry.id)
    }

    suspend fun sync(api: DesktopApi, transfer: Transfer, loadSnapshot: suspend () -> JSONObject): Boolean {
        val sent = mutableSetOf<String>()
        val creations = cache.list(CREATION)
        var conflict = false
        transfer.forEach(creations) { entry ->
            val frozen = store.database.withTransaction {
                val current = cache.get(entry.id) ?: return@withTransaction null
                val data = store.open(current)
                if (!data.optBoolean("started")) store.save(entry.id, data.put("started", true))
                data
            } ?: return@forEach
            val operation = entry.id.removePrefix(CREATION)
            val links = frozen.optJSONObject("links")
            val input = JSONObject().put("operation", operation)
                .put("capabilityId", links?.optionalId("capabilityId") ?: JSONObject.NULL)
                .put("challengeId", links?.optionalId("challengeId") ?: JSONObject.NULL).put("title", frozen.getString("title"))
                .put("completed", frozen.optBoolean("completed"))
                .put("scheduledDate", frozen.optionalString("scheduledDate"))
                .put("dueDate", frozen.optionalString("dueDate"))
                .put("notes", frozen.optionalString("notes")?.takeIf { it.isNotEmpty() })
            val response = api.json("POST", "/v1/tasks", input)
            if (response.code == 409) {
                store.database.withTransaction { retainConflict(entry, frozen) }
                conflict = true
                return@forEach
            }
            val result = response.check().json().optJSONObject("task")
            if (result != null) store.save(LINK + operation, result)
            sent += entry.id
        }
        val blocked = mutableSetOf<String>()
        val advances = mutableMapOf<Long, MutableList<Pair<String, String>>>()
        fun latestOwnRevision(id: Long, original: String?) =
            advances[id].orEmpty().fold(original) { current, (before, after) ->
                if (current == before) after else current
            }

        transfer.forEach(cache.list(CHANGE)) { entry ->
            val change = store.open(entry)
            val target = change.getString("key")
            val link = if (!target.startsWith("pc:")) cache.get(LINK + target)?.let(store::open) else null
            val id = target.removePrefix("pc:").toLongOrNull() ?: link?.getLong("id")
            if (id == null || target in blocked) {
                store.database.withTransaction { retainConflict(entry, change) }
                conflict = true
                return@forEach
            }
            val request = JSONObject(change.toString()).apply {
                remove("key")
                remove("label")
                optJSONObject("links")?.apply { remove("capability"); remove("challenge") }
                put("id", id)
            }
            if (change.getString("kind") == "delete") {
                val original = change.optionalString("revision") ?: link?.getString("revision")
                if (original == null) {
                    blocked += target
                    store.database.withTransaction { retainConflict(entry, change) }
                    conflict = true
                    return@forEach
                }
                request.put("revision", latestOwnRevision(id, original))
            }
            val response = api.json("POST", "/v1/task-mutations", request)
            if (response.code == 409) {
                blocked += target
                store.database.withTransaction { retainConflict(entry, change) }
                conflict = true
                return@forEach
            }
            val result = response.check().json().optJSONObject("task")
            val before = result?.optionalString("previousRevision")
            if (result != null && before != null) {
                advances.getOrPut(id) { mutableListOf() }.add(before to result.getString("revision"))
            }
            sent += entry.id
        }

        val snapshot = loadSnapshot()
        store.database.withTransaction {
            if (transfer.pagesChanged ||
                cache.get("tasks")?.let(store::open)?.optionalString("manifest") != snapshot.getString("manifest")) {
                store.save("tasks", snapshot)
            }
            sent.forEach { cache.remove(it) }
            // A delete can be queued while an earlier edit is in flight.
            // Advance it only over revisions the PC says this phone changed.
            for (entry in cache.list(CHANGE)) {
                val change = store.open(entry)
                if (change.getString("kind") != "delete") continue
                val target = change.getString("key")
                val link = if (!target.startsWith("pc:")) cache.get(LINK + target)?.let(store::open) else null
                val id = target.removePrefix("pc:").toLongOrNull() ?: link?.getLong("id") ?: continue
                val revision = change.optionalString("revision") ?: link?.getString("revision")
                val latest = latestOwnRevision(id, revision)
                if (latest != null && latest != change.optionalString("revision")) {
                    store.save(entry.id, change.put("revision", latest))
                }
            }
        }
        return conflict || cache.list(CONFLICT).isNotEmpty()
    }
}

fun taskConflictLabel(entry: JSONObject, noLink: String): String {
    val links = entry.optJSONObject("links")
    return listOfNotNull(
        entry.optionalString("title") ?: entry.optionalString("label"),
        entry.optionalString("scheduledDate"), entry.optionalString("dueDate"),
        links?.let { listOfNotNull(it.optionalString("capability"), it.optionalString("challenge"))
            .joinToString(" · ").ifBlank { noLink } },
        entry.optionalString("notes")
    ).joinToString("\n")
}
