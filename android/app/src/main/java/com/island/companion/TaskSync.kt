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
    val pending: Boolean = false
) {
    val id: Long? get() = key.removePrefix("pc:").toLongOrNull()
}

enum class TaskAction(val wire: String) { RENAME("rename"), COMPLETE("complete"), DELETE("delete") }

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
            start = task.optionalString("scheduledDate"), pending = true)
        rows[local] = row.copy(group = if (completed) "completed" else row.activeGroup(today))
    }
    for (group in taskGroups) {
        for (task in snapshot?.optJSONArray(group)?.objects().orEmpty()) {
            val key = "pc:" + task.getLong("id")
            rows[key] = TaskRow(key, task.getString("title"), !task.isNull("completedAt"), group,
                task.optionalString("revision"), task.optionalString("scheduledDate"), task.optionalString("dueDate"))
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

    private suspend fun save(id: String, value: JSONObject) =
        cache.put(Entry(id, UUID.randomUUID().toString(), store.seal(id, value)))

    suspend fun create(title: String, scheduledDate: String?) {
        require(title.trim().length in 1..500)
        save(CREATION + UUID.randomUUID(), JSONObject().put("title", title.trim()).put("scheduledDate", scheduledDate))
    }

    suspend fun change(task: TaskRow, action: TaskAction, title: String? = null) =
        store.database.withTransaction {
            if (action == TaskAction.RENAME) require(title != null && title.trim().length in 1..500)
            val localId = CREATION + task.key
            val local = if (task.id == null) cache.get(localId)?.let(store::open) else null
            if (local != null && !local.optBoolean("started")) {
                when (action) {
                    TaskAction.RENAME -> save(localId, local.put("title", title!!.trim()))
                    TaskAction.COMPLETE -> save(localId, local.put("completed", !task.completed))
                    TaskAction.DELETE -> cache.remove(localId)
                }
                return@withTransaction
            }

            val sequence = (cache.get("task-sequence")?.let(store::open)?.getLong("value") ?: 0L) + 1
            save("task-sequence", JSONObject().put("value", sequence))
            val change = JSONObject().put("key", task.key).put("operation", UUID.randomUUID().toString())
                .put("kind", action.wire).put("label", task.title).apply {
                    when (action) {
                        TaskAction.RENAME -> put("title", title!!.trim())
                            .put("expectedTitleHash", sha256(task.title.toByteArray()))
                        TaskAction.COMPLETE -> put("completed", !task.completed).put("expectedCompleted", task.completed)
                        TaskAction.DELETE -> put("revision", task.revision)
                    }
                }
            save(CHANGE + sequence.toString().padStart(20, '0'), change)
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
        save(CONFLICT + entry.id, input)
        cache.remove(entry.id)
    }

    suspend fun sync(api: DesktopApi): Boolean {
        val sent = mutableSetOf<String>()
        val creations = cache.list(CREATION)
        // Old peers accept unknown fields on POST. Check support before sending a date they would discard.
        val hasDatedCreations = creations.any { store.open(it).optionalString("scheduledDate") != null }
        val canSchedule = hasDatedCreations && api.json("GET", "/v1/tasks").check().json().optBoolean("taskScheduling")
        val deferred = mutableSetOf<String>()
        for (entry in creations) {
            val frozen = store.database.withTransaction {
                val current = cache.get(entry.id) ?: return@withTransaction null
                val data = store.open(current)
                if (!canSchedule && data.optionalString("scheduledDate") != null) {
                    deferred += entry.id.removePrefix(CREATION)
                    return@withTransaction null
                }
                if (!data.optBoolean("started")) save(entry.id, data.put("started", true))
                data
            } ?: continue
            val operation = entry.id.removePrefix(CREATION)
            val input = JSONObject().put("operation", operation).put("title", frozen.getString("title"))
                .put("completed", frozen.optBoolean("completed"))
                .put("scheduledDate", frozen.optionalString("scheduledDate"))
            val result = api.json("POST", "/v1/tasks", input).check().json().optJSONObject("task")
            if (result != null) save(LINK + operation, result)
            sent += entry.id
        }
        var conflict = false
        val blocked = mutableSetOf<String>()
        val advances = mutableMapOf<Long, MutableList<Pair<String, String>>>()
        fun latestOwnRevision(id: Long, original: String?) =
            advances[id].orEmpty().fold(original) { current, (before, after) ->
                if (current == before) after else current
            }

        for (entry in cache.list(CHANGE)) {
            val change = store.open(entry)
            val target = change.getString("key")
            if (target in deferred) continue
            val link = if (!target.startsWith("pc:")) cache.get(LINK + target)?.let(store::open) else null
            val id = target.removePrefix("pc:").toLongOrNull() ?: link?.getLong("id")
            if (id == null || target in blocked) {
                store.database.withTransaction { retainConflict(entry, change) }
                conflict = true
                continue
            }
            val request = JSONObject(change.toString()).apply {
                remove("key")
                remove("label")
                put("id", id)
            }
            if (change.getString("kind") == "delete") {
                val original = change.optionalString("revision") ?: link?.getString("revision")
                if (original == null) {
                    blocked += target
                    store.database.withTransaction { retainConflict(entry, change) }
                    conflict = true
                    continue
                }
                request.put("revision", latestOwnRevision(id, original))
            }
            val response = api.json("POST", "/v1/task-mutations", request)
            if (response.code == 409) {
                blocked += target
                store.database.withTransaction { retainConflict(entry, change) }
                conflict = true
                continue
            }
            val result = response.check().json().optJSONObject("task")
            val before = result?.optionalString("previousRevision")
            if (result != null && before != null) {
                advances.getOrPut(id) { mutableListOf() }.add(before to result.getString("revision"))
            }
            sent += entry.id
        }

        val snapshot = api.json("GET", "/v1/tasks").check().json()
        store.database.withTransaction {
            save("tasks", snapshot)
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
                    save(entry.id, change.put("revision", latest))
                }
            }
        }
        return conflict || cache.list(CONFLICT).isNotEmpty()
    }
}

fun taskConflictLabel(entry: JSONObject): String = entry.optionalString("title")
    ?: entry.optionalString("label").orEmpty()
