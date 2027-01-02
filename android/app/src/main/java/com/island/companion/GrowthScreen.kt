package com.island.companion

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.ZoneOffset

private enum class Section(val label: Int, val kind: String? = null) {
    SEASONS(R.string.growth_seasons, "season"),
    CAPABILITIES(R.string.growth_capabilities, "capability"),
    CHALLENGES(R.string.growth_challenges, "challenge"),
    ARTIFACTS(R.string.growth_artifacts, "artifact"),
    LINKS(R.string.growth_related),
    TASKS(R.string.tasks, "task"),
    ACTIVITY(R.string.growth_activity)
}

private typealias OpenRecord = (Section, Long) -> Unit

private fun JSONObject.text(key: String) = optionalString(key).orEmpty()
private fun JSONObject.id(key: String = "id") = optLong(key, -1L)
private fun JSONObject.title() = text("title").ifBlank { text("name") }
private fun metadata(vararg parts: String) = parts.filter(String::isNotBlank).joinToString(" · ")
private fun period(start: String, end: String) = listOf(start, end).filter(String::isNotBlank).distinct().joinToString(" – ")
private val grades = listOf("C", "B", "A", "S", "SS", "SSS")
private fun JSONObject.grade(key: String) = grades.getOrNull(optInt(key) - 1).orEmpty()

/** SQLite timestamps are UTC. Scheduled dates, evidence dates and rank days are already local. */
private fun JSONObject.localDay(key: String): String {
    val value = text(key)
    if (value.isEmpty()) return ""
    return runCatching {
        LocalDateTime.parse(value.replace(' ', 'T').removeSuffix("Z"))
            .atOffset(ZoneOffset.UTC).atZoneSameInstant(ZoneId.systemDefault()).toLocalDate().toString()
    }.getOrElse { value.take(10) }
}

private data class LinkedRecord(val section: Section, val id: Long, val title: String)

private class GrowthCatalog(snapshot: JSONObject, taskRows: List<TaskRow>) {
    val seasons = snapshot.rows("seasons")
    val domains = snapshot.rows("domains")
    val capabilities = snapshot.rows("capabilities")
    val challenges = snapshot.rows("challenges")
    val artifacts = snapshot.rows("artifacts")
    val bySeason = challenges.groupBy { it.id("seasonId") }
    val byDomain = capabilities.groupBy { it.id("domainId") }
    val evidence = snapshot.rows("evidence").groupBy { it.id("capabilityId") }
    val snapshots = snapshot.rows("snapshots").groupBy { it.id("capabilityId") }
    val activity = (snapshot.rows("rankEvents") + snapshot.rows("diaryDays"))
        .sortedByDescending { it.text("day") }.groupBy { it.id("seasonId") }
    val tasks = taskRows.filter { it.id != null }.associateBy { it.id }
    val links = indexLinks(snapshot.rows("relations"))
    val connected = links.values.flatten().distinct().groupBy { it.section }

    private fun all(section: Section) = when (section) {
        Section.SEASONS, Section.ACTIVITY -> seasons
        Section.CAPABILITIES -> capabilities
        Section.CHALLENGES -> challenges
        Section.ARTIFACTS -> artifacts
        Section.LINKS, Section.TASKS -> emptyList()
    }

    fun find(section: Section, id: Long) = all(section).firstOrNull { it.id() == id }

    /** Resolve both directions from this snapshot, skipping pending deletions and unavailable records. */
    private fun indexLinks(relations: List<JSONObject>): Map<Pair<Section, Long>, List<LinkedRecord>> {
        if (relations.isEmpty()) return emptyMap()
        val records = mutableMapOf<Pair<String, String>, LinkedRecord>()
        for (section in Section.entries) {
            val kind = section.kind ?: continue
            for (row in all(section)) {
                records[kind to row.text("uid")] = LinkedRecord(section, row.id(), row.title())
            }
        }
        for (task in tasks.values) {
            val uid = task.uid ?: continue
            records["task" to uid] = LinkedRecord(Section.TASKS, requireNotNull(task.id), task.title)
        }
        val result = mutableMapOf<Pair<Section, Long>, MutableList<LinkedRecord>>()
        for (relation in relations) {
            fun resolve(side: String) = relation.optJSONObject(side)?.let { records[it.text("kind") to it.text("uid")] }
            val left = resolve("left") ?: continue
            val right = resolve("right") ?: continue
            result.getOrPut(left.section to left.id) { mutableListOf() }.add(right)
            result.getOrPut(right.section to right.id) { mutableListOf() }.add(left)
        }
        return result
    }

    // Same membership rule as seasonArtifacts on the desktop.
    fun worksFor(season: JSONObject): List<JSONObject> {
        val ids = bySeason[season.id()].orEmpty().mapTo(hashSetOf()) { it.id() }
        return artifacts.filter {
            it.id("challengeId") in ids || it.text("createdOn") in season.text("startDate")..season.text("endDate")
        }
    }
}

@Composable
internal fun GrowthScreen(state: LocalState, store: PrivateStore) {
    GrowthScreen(state, state.today()) { id, description ->
        Photo(id, store, description, retryAt = state.cacheRevision)
    }
}

@Composable
internal fun GrowthScreen(state: LocalState, today: String, photo: @Composable (String, String) -> Unit) {
    val snapshot = state.growth
    if (snapshot == null) {
        IslandEmptyState(IslandPage.GROWTH.icon,
            stringResource(if (state.desktop == null) R.string.growth_pair else R.string.growth_waiting),
            Modifier.fillMaxSize())
        return
    }
    // Index the full history once per snapshot off the UI thread. Keep the last view while refreshing.
    val preview = LocalInspectionMode.current
    val catalog = if (preview) {
        // Static previews render one frame without waiting for background indexing.
        remember(snapshot, state.taskRows) { GrowthCatalog(snapshot, state.taskRows) }
    } else produceState<GrowthCatalog?>(null, snapshot, state.taskRows) {
        value = withContext(Dispatchers.Default) { GrowthCatalog(snapshot, state.taskRows) }
    }.value
    if (catalog == null) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
        return
    }
    var tab by rememberSaveable { mutableStateOf(Section.SEASONS) }
    // Keep only IDs in navigation. A fresh snapshot must update even an open detail page.
    var path by rememberSaveable { mutableStateOf(emptyList<String>()) }
    val screens = rememberSaveableStateHolder()
    val route = path.lastOrNull()
    val section = route?.let { Section.valueOf(it.substringBefore(':')) } ?: tab
    val id = route?.substringAfter(':')?.toLongOrNull()
    val open: OpenRecord = { target, targetId ->
        val key = "${target.name}:$targetId"
        val existing = path.indexOf(key)
        if (existing >= 0) path.drop(existing + 1).forEach { screens.removeState(it) }
        path = if (existing >= 0) path.take(existing + 1) else path + key
    }
    val back = {
        path.lastOrNull()?.let { screens.removeState(it) }
        path = path.dropLast(1)
    }
    if (!preview) BackHandler(enabled = route != null, onBack = back)

    if (route == null) {
        screens.SaveableStateProvider("sections") {
            val options = Section.entries.filter {
                it != Section.ACTIVITY && it != Section.TASKS &&
                    (it != Section.LINKS || catalog.links.isNotEmpty() || tab == Section.LINKS)
            }
            IslandFilterRow(options, tab, stringResource(R.string.title_growth), { stringResource(it.label) }) { tab = it }
        }
    } else {
        TextButton(onClick = back, modifier = Modifier.padding(horizontal = 8.dp)) {
            Icon(IslandIcons.ArrowBack, contentDescription = stringResource(R.string.growth_back))
            Spacer(Modifier.width(8.dp))
            Text(stringResource(section.label))
        }
    }
    screens.SaveableStateProvider(route ?: tab.name) {
        val record = id?.let { catalog.find(section, it) }
        val task = if (section == Section.TASKS) catalog.tasks[id] else null
        LazyColumn(Modifier.fillMaxSize().clipToBounds(), contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 32.dp)) {
            when {
                id == null -> overview(tab, catalog, today, open)
                task != null -> taskDetail(catalog, task, open)
                record == null -> notice(R.string.growth_missing)
                section == Section.SEASONS -> season(catalog, record, open)
                section == Section.ACTIVITY -> activity(catalog, record)
                section == Section.CAPABILITIES -> capability(catalog, record, open)
                section == Section.CHALLENGES -> challenge(catalog, record, open)
                section == Section.ARTIFACTS -> artifact(catalog, record, photo, open)
            }
            if (id != null) linkedRows(catalog.links[section to id].orEmpty(), R.string.growth_related, open)
        }
    }
}

private fun LazyListScope.notice(label: Int) {
    item { IslandEmptyState(IslandPage.GROWTH.icon, stringResource(label), Modifier.fillMaxWidth()) }
}

private fun LazyListScope.linkedRows(rows: List<LinkedRecord>, label: Int, open: OpenRecord) {
    if (rows.isEmpty()) return
    item { IslandSectionHeading(stringResource(label), rows.size) }
    itemsIndexed(rows) { index, link ->
        val details = if (label == link.section.label) "" else stringResource(link.section.label)
        RecordRow(link.title, details, first = index == 0, last = index == rows.lastIndex) { open(link.section, link.id) }
    }
}

@Composable
private fun RecordTitle(title: String, details: String, history: String = "") {
    Column(Modifier.fillMaxWidth().padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(title, Modifier.semantics { heading() }, style = MaterialTheme.typography.headlineSmall)
        if (details.isNotBlank()) Text(details, color = MaterialTheme.colorScheme.primary,
            style = MaterialTheme.typography.labelLarge)
        if (history.isNotBlank()) Text(history, style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant)
        IslandRule(Modifier.padding(top = 6.dp))
    }
}

private fun LazyListScope.description(label: Int, text: String) {
    if (text.isBlank()) return
    item { IslandSectionHeading(stringResource(label)) }
    item { SelectionContainer { Text(text, style = MaterialTheme.typography.bodyLarge) } }
}

@Composable
private fun RecordRow(
    title: String,
    details: String = "",
    badge: String = "",
    first: Boolean = true,
    last: Boolean = true,
    onOpen: () -> Unit
) {
    Surface(onClick = onOpen, shape = JoinedShape(first, last), color = MaterialTheme.colorScheme.surface) {
        Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(horizontal = 12.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(title, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                if (details.isNotBlank()) Text(details, color = MaterialTheme.colorScheme.onSurfaceVariant,
                    style = MaterialTheme.typography.bodySmall, maxLines = 3, overflow = TextOverflow.Ellipsis)
            }
            if (badge.isNotBlank()) IslandBadge(badge)
        }
    }
}

@Composable
private fun statusLabel(row: JSONObject) = stringResource(when (row.text("status")) {
    "passed" -> R.string.growth_passed
    "failed" -> R.string.growth_failed
    "expired" -> R.string.growth_expired
    "abandoned" -> R.string.growth_abandoned
    else -> R.string.growth_open
})

@Composable
private fun kindLabel(row: JSONObject) = stringResource(when (row.text("kind")) {
    "demo" -> R.string.growth_demo
    "doc" -> R.string.growth_document
    "software" -> R.string.growth_software
    "release" -> R.string.growth_release
    "artifact" -> R.string.growth_work
    "feedback" -> R.string.growth_feedback
    "metric" -> R.string.growth_metric
    "usage" -> R.string.growth_usage
    else -> R.string.growth_other
})

@Composable
private fun rankName(rank: JSONObject): String {
    val stars = rank.optInt("stars")
    val tier = rank.text("tier").replaceFirstChar { it.uppercase() }
    return if (stars > 0) stringResource(R.string.growth_stars, tier, stars) else tier
}

@Composable
private fun rankLabel(season: JSONObject): String {
    val rank = season.optJSONObject("rank") ?: return stringResource(R.string.growth_unranked)
    return metadata(rankName(rank), stringResource(R.string.growth_points, rank.optInt("total")))
}

// Simplified from GrowthRankProgress.Relief. The mountains are decoration only:
// rank and points always come from the synced season, including settled seasons.
private object SeasonRelief {
    val ridge = islandPath("M5 139 L73 99 85 102 109 81 117 83 150 51 160 63 170 62 213 98 227 92 270 52 285 59 311 31 326 53 334 51 427 146Z")
    val shadow = islandPath("M150 51 L140 77 155 67 152 81 171 62 206 100 124 136 132 95 114 113Z M311 31 L316 59 309 55 306 71 279 89 271 81 289 67Z")
    val peaks = islandPath("M15 141 L93 119 116 102 139 108 178 79 197 85 225 76 241 87 283 56 305 73 332 65 347 53 356 55 386 34 415 77 437 143Z")
    val facets = islandPath("M386 34 L398 79 390 72 404 101 392 94 404 121 364 113 324 139 419 132 427 104 410 69Z M283 56 L300 97 285 88 299 112 280 103 269 129 331 99 314 83Z")
    val shore = islandPath("M3 147 L44 133 81 137 119 131 156 140 194 116 229 128 267 115 295 118 341 98 370 119 409 98 439 120 V149 L366 153 310 148 210 155 129 150Z")
}

@Composable
private fun SeasonLandscape() {
    val ink = MaterialTheme.colorScheme.primary
    val sun = MaterialTheme.colorScheme.tertiary
    Canvas(Modifier.widthIn(max = 156.dp).fillMaxWidth().aspectRatio(440f / 172f)) {
        scale(size.width / 440f, size.height / 172f, pivot = Offset.Zero) {
            drawCircle(sun, radius = 36f, center = Offset(224f, 54f), alpha = .48f)
            drawPath(SeasonRelief.ridge, ink, alpha = .14f)
            drawPath(SeasonRelief.shadow, ink, alpha = .27f)
            drawPath(SeasonRelief.peaks, ink, alpha = .20f)
            drawPath(SeasonRelief.facets, ink, alpha = .26f)
            drawPath(SeasonRelief.shore, ink, alpha = .40f)
            drawLine(ink, Offset(26f, 154f), Offset(70f, 154f), strokeWidth = 2f, alpha = .46f)
            drawLine(ink, Offset(327f, 160f), Offset(375f, 160f), strokeWidth = 2f, alpha = .46f)
        }
    }
}

@Composable
private fun SeasonHeader(season: JSONObject, current: Boolean) {
    val rank = season.optJSONObject("rank")
    val dates = period(season.text("startDate"), season.text("endDate"))
    Text(if (current) metadata(stringResource(R.string.growth_current), dates) else dates,
        style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
    Text(season.title(), Modifier.padding(top = 6.dp).semantics { heading() },
        style = MaterialTheme.typography.headlineSmall)
    Row(Modifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Column(Modifier.weight(1f)) {
            if (rank == null) {
                Text(stringResource(R.string.growth_unranked), style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant)
            } else {
                Text(rankName(rank), style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.primary)
                Text(stringResource(R.string.growth_points, rank.optInt("total")), style = MaterialTheme.typography.titleMedium)
            }
        }
        // Give long tier names and star counts the entire row at larger accessibility scales.
        if (LocalDensity.current.fontScale < 1.3f) {
            Box(Modifier.weight(.9f), contentAlignment = Alignment.CenterEnd) { SeasonLandscape() }
        }
    }
}

private fun LazyListScope.records(
    section: Section, rows: List<JSONObject>, open: OpenRecord, showHeading: Boolean = true
) {
    if (rows.isEmpty()) return
    if (showHeading) item { IslandSectionHeading(stringResource(section.label), rows.size) }
    itemsIndexed(rows) { index, row ->
        val details = when (section) {
            Section.SEASONS -> metadata(period(row.text("startDate"), row.text("endDate")), rankLabel(row))
            Section.CAPABILITIES -> metadata(stringResource(R.string.growth_evidence_count, row.optInt("evidenceCount")),
                row.grade("targetLevel").takeIf(String::isNotEmpty)?.let { stringResource(R.string.growth_target, it) }.orEmpty())
            Section.CHALLENGES -> metadata(statusLabel(row), row.text("capabilityName"))
            Section.ARTIFACTS -> metadata(kindLabel(row), row.text("createdOn"), row.text("note"))
            else -> ""
        }
        val grade = when (section) {
            Section.CAPABILITIES -> row.grade("level")
            Section.CHALLENGES -> row.grade("difficultyLevel")
            else -> ""
        }
        RecordRow(row.title(), details, grade, index == 0, index == rows.lastIndex) { open(section, row.id()) }
    }
}

private fun LazyListScope.overview(tab: Section, catalog: GrowthCatalog, today: String, open: OpenRecord) {
    when (tab) {
        Section.SEASONS -> {
            val current = catalog.seasons.find { today in it.text("startDate")..it.text("endDate") }
            if (current != null) {
                val challenges = catalog.bySeason[current.id()].orEmpty()
                val passed = challenges.count { it.text("status") == "passed" }
                item {
                    IslandPaper(Modifier.fillMaxWidth().padding(top = 12.dp).clip(MaterialTheme.shapes.medium)
                        .clickable(role = Role.Button) { open(Section.SEASONS, current.id()) }) {
                        SeasonHeader(current, current = true)
                        if (challenges.isNotEmpty()) {
                            Text(stringResource(R.string.growth_challenge_count, passed, challenges.size),
                                Modifier.padding(top = 12.dp, bottom = 6.dp), style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant)
                            LinearProgressIndicator(
                                progress = { passed.toFloat() / challenges.size },
                                modifier = Modifier.fillMaxWidth(), trackColor = MaterialTheme.colorScheme.outlineVariant
                            )
                        }
                    }
                }
                records(Section.CHALLENGES, challenges, open)
            }
            records(Section.SEASONS, catalog.seasons.filter { it != current }, open)
            if (catalog.seasons.isEmpty()) notice(R.string.growth_empty)
        }
        Section.CAPABILITIES -> {
            if (catalog.domains.isEmpty()) notice(R.string.growth_empty)
            catalog.domains.forEach { domain ->
                val rows = catalog.byDomain[domain.id()].orEmpty()
                item { IslandSectionHeading(domain.title(), rows.size) }
                records(tab, rows, open, showHeading = false)
            }
        }
        Section.CHALLENGES -> {
            if (catalog.challenges.isEmpty()) notice(R.string.growth_empty)
            catalog.seasons.forEach { season ->
                val rows = catalog.bySeason[season.id()].orEmpty()
                if (rows.isNotEmpty()) {
                    item { IslandSectionHeading(season.title(), rows.size) }
                    records(tab, rows, open, showHeading = false)
                }
            }
        }
        Section.ARTIFACTS -> {
            if (catalog.artifacts.isEmpty()) notice(R.string.growth_empty)
            records(tab, catalog.artifacts, open)
        }
        Section.LINKS -> {
            if (catalog.links.isEmpty()) notice(R.string.growth_empty)
            Section.entries.forEach { linkedRows(catalog.connected[it].orEmpty(), it.label, open) }
        }
        Section.ACTIVITY, Section.TASKS -> Unit
    }
}

private fun LazyListScope.entries(label: Int, rows: List<JSONObject>, content: @Composable (JSONObject) -> Unit) {
    if (rows.isEmpty()) return
    item { IslandSectionHeading(stringResource(label), rows.size) }
    items(rows) { row -> content(row) }
}

@Composable
private fun EntryText(label: String, body: String) {
    Column(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(label, color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.labelLarge)
        if (body.isNotBlank()) SelectionContainer { Text(body, style = MaterialTheme.typography.bodyMedium) }
    }
}

private fun LazyListScope.season(catalog: GrowthCatalog, row: JSONObject, open: OpenRecord) {
    val rank = row.optJSONObject("rank")
    item {
        IslandPaper(Modifier.fillMaxWidth().padding(top = 8.dp)) { SeasonHeader(row, current = false) }
        if (rank != null) {
            Spacer(Modifier.height(12.dp))
            val details = listOf(
                R.string.growth_challenges to "challengePoints", R.string.growth_reviews to "reviewPoints",
                R.string.tasks to "taskPoints", R.string.diary to "diaryPoints"
            ).map { (label, field) -> stringResource(R.string.growth_subtotal, stringResource(label), rank.optInt(field)) }
            RecordRow(stringResource(R.string.growth_activity), details.joinToString(" · ")) { open(Section.ACTIVITY, row.id()) }
        }
    }
    description(R.string.growth_outcome, row.text("outcome"))
    records(Section.CHALLENGES, catalog.bySeason[row.id()].orEmpty(), open)
    records(Section.ARTIFACTS, catalog.worksFor(row), open)
}

private fun LazyListScope.activity(catalog: GrowthCatalog, season: JSONObject) {
    item { RecordTitle(season.title(), rankLabel(season)) }
    val events = catalog.activity[season.id()].orEmpty()
    if (events.isEmpty()) notice(R.string.growth_empty)
    items(events) { event ->
        val source = stringResource(when (event.text("source")) {
            "diary" -> R.string.diary
            "task" -> R.string.tasks
            "review" -> R.string.growth_reviews
            else -> R.string.growth_challenges
        })
        val levels = listOf(event.grade("previous"), event.grade("level")).filter(String::isNotEmpty).joinToString(" → ")
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Box(Modifier.weight(1f)) {
                EntryText(metadata(event.text("day"), source), metadata(event.text("title"), levels))
            }
            IslandBadge(stringResource(R.string.growth_earned, event.optInt("points")))
        }
    }
}

private fun LazyListScope.capability(catalog: GrowthCatalog, row: JSONObject, open: OpenRecord) {
    val id = row.id()
    val domain = catalog.domains.firstOrNull { it.id() == row.id("domainId") }
    item {
        val target = metadata(row.grade("targetLevel"), row.text("targetDate"))
        val history = metadata(
            row.localDay("lastEvidenceAt").takeIf(String::isNotEmpty)?.let { stringResource(R.string.growth_last_evidence, it) }.orEmpty(),
            row.localDay("lastReviewedAt").takeIf(String::isNotEmpty)?.let { stringResource(R.string.growth_last_review, it) }.orEmpty()
        )
        RecordTitle(row.title(), metadata(domain?.title().orEmpty(), stringResource(R.string.growth_level, row.grade("level")),
            if (target.isEmpty()) "" else stringResource(R.string.growth_target, target)), history)
    }
    description(R.string.growth_standards, row.text("evidenceDefinition"))
    entries(R.string.growth_insights, row.rows("insights").sortedByDescending { it.optBoolean("pinned") }) { insight ->
        EntryText(metadata(insight.text("date"), if (insight.optBoolean("pinned")) stringResource(R.string.growth_pinned) else ""),
            insight.text("body"))
    }
    entries(R.string.growth_evidence, catalog.evidence[id].orEmpty()) { evidence ->
        val day = evidence.text("happenedOn").ifBlank { evidence.localDay("createdAt") }
        val body = listOf(evidence.title(), evidence.text("detail"), evidence.text("url")).filter(String::isNotBlank)
        EntryText(metadata(day, kindLabel(evidence)), body.joinToString("\n"))
    }
    entries(R.string.growth_reviews, catalog.snapshots[id].orEmpty()) { mark ->
        EntryText(metadata(mark.localDay("takenAt"), mark.grade("level")), mark.text("note"))
    }
    records(Section.CHALLENGES, catalog.challenges.filter { it.id("capabilityId") == id }, open)
    records(Section.ARTIFACTS, catalog.artifacts.filter { it.id("capabilityId") == id }, open)
    relatedTasks(catalog.tasks.values.filter { it.capabilityId == id }, open)
}

private fun LazyListScope.challenge(catalog: GrowthCatalog, row: JSONObject, open: OpenRecord) {
    item {
        RecordTitle(row.title(), metadata(statusLabel(row), stringResource(R.string.growth_difficulty, row.grade("difficultyLevel")),
            period(row.localDay("createdAt"), row.text("resolvedOn"))))
    }
    description(R.string.growth_overview, row.text("description"))
    description(R.string.growth_process, row.text("body"))
    description(R.string.growth_reflection, row.text("reflection"))
    parentLink(catalog, Section.SEASONS, row.id("seasonId"), open)
    parentLink(catalog, Section.CAPABILITIES, row.id("capabilityId"), open)
    records(Section.ARTIFACTS, catalog.artifacts.filter { it.id("challengeId") == row.id() }, open)
    relatedTasks(catalog.tasks.values.filter { it.challengeId == row.id() }, open)
}

private fun LazyListScope.parentLink(catalog: GrowthCatalog, section: Section, id: Long?, open: OpenRecord) {
    if (id == null || id < 0) return
    val row = catalog.find(section, id) ?: return
    records(section, listOf(row), open)
}

private fun LazyListScope.relatedTasks(tasks: List<TaskRow>, open: OpenRecord) {
    if (tasks.isEmpty()) return
    item { IslandSectionHeading(stringResource(R.string.tasks), tasks.size) }
    itemsIndexed(tasks) { index, row ->
        val detail = metadata(period(row.start.orEmpty(), row.end.orEmpty()), row.notes.take(160))
        RecordRow(row.title, detail, if (row.completed) stringResource(R.string.completed_tasks) else "",
            first = index == 0, last = index == tasks.lastIndex) { open(Section.TASKS, requireNotNull(row.id)) }
    }
}

private fun LazyListScope.taskDetail(catalog: GrowthCatalog, task: TaskRow, open: OpenRecord) {
    item {
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            RecordTitle(task.title, stringResource(if (task.completed) R.string.completed_tasks else R.string.growth_open))
            TaskDetails(task)
        }
    }
    parentLink(catalog, Section.CAPABILITIES, task.capabilityId, open)
    parentLink(catalog, Section.CHALLENGES, task.challengeId, open)
}

private fun LazyListScope.artifact(
    catalog: GrowthCatalog, row: JSONObject, photo: @Composable (String, String) -> Unit, open: OpenRecord
) {
    item { RecordTitle(row.title(), metadata(kindLabel(row), period(row.text("createdOn"), row.text("endedOn")))) }
    val cover = row.text("cover")
    val images = row.optJSONArray("images")?.strings().orEmpty()
        .ifEmpty { listOfNotNull(cover.takeIf(String::isNotEmpty)) }
    if (images.isNotEmpty()) item(key = "gallery:$cover:${images.hashCode()}") {
        val pager = rememberPagerState(initialPage = images.indexOf(cover).coerceAtLeast(0), pageCount = { images.size })
        Surface(Modifier.fillMaxWidth().padding(top = 16.dp), shape = MaterialTheme.shapes.medium) {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                HorizontalPager(state = pager, modifier = Modifier.fillMaxWidth().height(240.dp)) { index ->
                    key(images[index]) {
                        val label = if (images[index] == cover) R.string.growth_cover else R.string.growth_artwork
                        photo(images[index], stringResource(label))
                    }
                }
                if (images.size > 1) {
                    val position = stringResource(R.string.growth_photo_count, pager.currentPage + 1, images.size)
                    Text(metadata(if (images.getOrNull(pager.currentPage) == cover) stringResource(R.string.growth_cover) else "", position),
                        Modifier.padding(vertical = 8.dp), style = MaterialTheme.typography.labelMedium)
                }
            }
        }
    }
    description(R.string.growth_overview, row.text("note"))
    description(R.string.growth_description, row.text("body"))
    parentLink(catalog, Section.CAPABILITIES, row.id("capabilityId"), open)
    parentLink(catalog, Section.CHALLENGES, row.id("challengeId"), open)
}
