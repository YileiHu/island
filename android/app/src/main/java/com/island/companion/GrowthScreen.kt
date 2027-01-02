package com.island.companion

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.commonmark.node.Node
import org.json.JSONObject
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.ZoneOffset

internal enum class Section(val label: Int, val icon: ImageVector, val kind: String? = null) {
    SEASONS(R.string.growth_seasons, IslandIcons.CalendarDays, "season"),
    CAPABILITIES(R.string.growth_capabilities, IslandIcons.Radar, "capability"),
    CHALLENGES(R.string.growth_challenges, IslandIcons.Flag, "challenge"),
    ARTIFACTS(R.string.growth_artifacts, IslandIcons.Images, "artifact"),
    LINKS(R.string.growth_related, IslandIcons.Link),
    TASKS(R.string.tasks, IslandIcons.ListTodo, "task"),
    ACTIVITY(R.string.growth_activity, IslandIcons.History)
}

internal data class Visit(val section: Section, val id: Long) {
    // Revisiting A through A → B → A must not overwrite the first visit's scroll position.
    fun screen(index: Int) = "$index:${section.name}:$id"
}

internal val visitSaver = listSaver<List<Visit>, String>(
    save = { path -> path.map { "${it.section.name}:${it.id}" } },
    restore = { keys -> keys.map { Visit(Section.valueOf(it.substringBefore(':')), it.substringAfter(':').toLong()) } }
)

private typealias OpenRecord = (Section, Long) -> Unit
internal typealias GrowthPhoto = @Composable (String, String, Modifier, ContentScale) -> Unit

private fun JSONObject.text(key: String) = optionalString(key).orEmpty()
private fun JSONObject.id(key: String = "id") = optLong(key, -1L)
private fun JSONObject.title() = text("title").ifBlank { text("name") }
private fun metadata(vararg parts: String) = parts.filter(String::isNotBlank).joinToString(" · ")
private fun period(start: String, end: String) = listOf(start, end).filter(String::isNotBlank).distinct().joinToString(" – ")
private fun JSONObject.grade(key: String) = growthGrades.getOrNull(optInt(key) - 1).orEmpty()

@Composable
private fun GrowthGradeBadge(grade: String, label: String = grade) {
    val color = growthGradeColor(grade)
    Surface(
        shape = MaterialTheme.shapes.extraSmall,
        color = color.copy(alpha = .14f),
        contentColor = color,
        border = BorderStroke(1.dp, color.copy(alpha = .48f))
    ) {
        Text(label, Modifier.padding(horizontal = 7.dp, vertical = 2.dp),
            style = MaterialTheme.typography.labelMedium)
    }
}

@Composable
private fun ChallengeStatus(status: String, showLabel: Boolean = false) {
    val (icon, color) = when (status) {
        "passed" -> IslandIcons.CircleCheck to LocalInk.current.success
        "failed" -> IslandIcons.X to LocalInk.current.danger
        "expired" -> IslandIcons.TriangleAlert to LocalInk.current.warning
        "abandoned" -> IslandIcons.RotateCcw to LocalInk.current.muted
        else -> IslandIcons.Flag to LocalInk.current.primaryText
    }
    Icon(icon, null, Modifier.size(20.dp), tint = color)
    if (showLabel) Text(stringResource(statusLabel(status)), style = MaterialTheme.typography.labelLarge, color = color)
}

/** SQLite timestamps are UTC. Scheduled dates, evidence dates and rank days are already local. */
private fun JSONObject.localDay(key: String): String {
    val value = text(key)
    if (value.isEmpty()) return ""
    return runCatching {
        LocalDateTime.parse(value.replace(' ', 'T').removeSuffix("Z"))
            .atOffset(ZoneOffset.UTC).atZoneSameInstant(ZoneId.systemDefault()).toLocalDate().toString()
    }.getOrElse { value.take(10) }
}

internal data class LinkedRecord(val section: Section, val id: Long, val title: String)

internal class GrowthCatalog(snapshot: JSONObject, taskRows: List<TaskRow>) {
    val seasons = snapshot.rows("seasons")
    val domains = snapshot.rows("domains")
    val domainById = domains.associateBy { it.id() }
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
    private val bySection = mapOf(
        Section.SEASONS to seasons, Section.CAPABILITIES to capabilities,
        Section.CHALLENGES to challenges, Section.ARTIFACTS to artifacts
    ).mapValues { (_, rows) -> rows.associateBy { it.id() } }
    val records = indexRecords()
    val links = indexLinks(snapshot.rows("relations"))
    val connected = links.values.flatten().distinct().groupBy { it.section }

    fun find(section: Section, id: Long) = bySection[if (section == Section.ACTIVITY) Section.SEASONS else section]?.get(id)

    fun titleOf(visit: Visit) = if (visit.section == Section.TASKS) tasks[visit.id]?.title
        else find(visit.section, visit.id)?.title()

    // Manual relations and Markdown links resolve against exactly the same visible snapshot.
    private fun indexRecords(): Map<Pair<String, String>, LinkedRecord> {
        val records = mutableMapOf<Pair<String, String>, LinkedRecord>()
        for ((section, rows) in bySection) {
            val kind = section.kind ?: continue
            for (row in rows.values) {
                val uid = row.text("uid").takeIf { it.isNotBlank() } ?: continue
                records[kind to uid] = LinkedRecord(section, row.id(), row.title())
            }
        }
        for (task in tasks.values) {
            val uid = task.uid ?: continue
            records[requireNotNull(Section.TASKS.kind) to uid] = LinkedRecord(Section.TASKS, requireNotNull(task.id), task.title)
        }
        return records
    }

    private fun indexLinks(relations: List<JSONObject>): Map<Pair<Section, Long>, List<LinkedRecord>> {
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
internal fun rememberGrowthCatalog(state: IslandUiState): GrowthCatalog? {
    val snapshot = state.growth ?: return null
    if (LocalInspectionMode.current) return remember(snapshot, state.taskRows) { GrowthCatalog(snapshot, state.taskRows) }
    return produceState<GrowthCatalog?>(null, snapshot, state.taskRows) {
        value = withContext(Dispatchers.Default) { GrowthCatalog(snapshot, state.taskRows) }
    }.value
}

@Composable
internal fun GrowthScreen(
    state: IslandUiState, catalog: GrowthCatalog?, syncAction: @Composable () -> Unit, photo: GrowthPhoto,
    initialPath: List<Visit>, returnToDiary: () -> Unit
) {
    val title = stringResource(R.string.title_growth)
    if (catalog == null) {
        IslandHeader(title) { syncAction() }
        if (state.growth == null) {
            IslandEmptyState(IslandPage.GROWTH.icon,
                stringResource(if (state.desktopAddress == null) R.string.growth_pair else R.string.growth_waiting),
                Modifier.fillMaxSize())
        } else Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
        return
    }
    val today = state.today
    var selected by rememberSaveable { mutableStateOf(initialPath.firstOrNull()?.section
        ?.takeUnless { it == Section.TASKS } ?: Section.SEASONS) }
    var path by rememberSaveable(stateSaver = visitSaver) { mutableStateOf(initialPath) }
    var fromDiary by rememberSaveable { mutableStateOf(initialPath.isNotEmpty()) }
    val screens = rememberSaveableStateHolder()
    val root = selected
    val history = path
    val route = history.lastOrNull()
    val screen = route?.screen(history.lastIndex) ?: root.name
    // A sync can remove an ancestor while its child is still open.
    val parent = (history.lastIndex - 1 downTo 0).firstOrNull { catalog.titleOf(history[it]) != null }
    val showLinksFirst = root == Section.LINKS && history.size == 1
    fun popTo(depth: Int) {
        for (i in depth until path.size) screens.removeState(path[i].screen(i))
        path = path.take(depth)
    }
    fun select(section: Section) {
        popTo(0)
        fromDiary = false
        selected = section
    }
    val backToDiary = fromDiary && parent == null
    val back = { if (backToDiary) returnToDiary() else popTo(parent?.plus(1) ?: 0) }
    val open: OpenRecord = { target, targetId ->
        val next = Visit(target, targetId)
        if (path.lastOrNull() != next) path = path + next
    }
    if (!LocalInspectionMode.current) BackHandler(enabled = route != null, onBack = back)
    val options = Section.entries.filter {
        it != Section.ACTIVITY && it != Section.TASKS &&
            (it != Section.LINKS || catalog.links.isNotEmpty() || root == Section.LINKS)
    }
    IslandSectionDrawer(
        title, options, root, label = { stringResource(it.label) }, icon = { it.icon }, onSelect = ::select
    ) { drawerButton ->
        if (route == null) {
            IslandHeader(title, subtitle = stringResource(root.label), leading = drawerButton) { syncAction() }
        }
        // Keep the motion outside the saved screen so it can see both navigation depths.
        val listModifier = Modifier.fillMaxSize().clipToBounds().islandPageChange(screen, depth = history.size)
        screens.SaveableStateProvider(screen) {
            val list = rememberLazyListState()
            if (route != null) {
                val pastTitle by remember(list) { derivedStateOf { list.firstVisibleItemIndex > 0 } }
                val kind = stringResource(route.section.label)
                val name = catalog.titleOf(route)?.takeIf {
                    it.isNotBlank() && route.section != Section.ACTIVITY && (pastTitle || showLinksFirst)
                }
                val returnLabel = if (backToDiary) stringResource(R.string.growth_back_to, stringResource(R.string.diary))
                    else if (parent == null) stringResource(R.string.growth_back_list, stringResource(root.label))
                    else stringResource(R.string.growth_back_to, catalog.titleOf(history[parent]).orEmpty())
                IslandHeader(name ?: kind, subtitle = if (name == null) returnLabel else metadata(kind, returnLabel), leading = {
                    IconButton(onClick = back) {
                        Icon(IslandIcons.ArrowBack, returnLabel, Modifier.size(20.dp))
                    }
                }) {
                    drawerButton()
                    syncAction()
                }
            }
            val sections = rememberReadingSections(route, catalog)
            // Don't clamp a restored scroll position to the length of a loading placeholder.
            if (sections.any { it.blocks == null }) {
                Box(listModifier, contentAlignment = Alignment.Center) { CircularProgressIndicator() }
            } else MarkdownTargets(catalog, { open(it.section, it.id) }) {
                LazyColumn(listModifier, state = list, contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 24.dp)) {
                    if (route == null) overview(root, catalog, today, open, photo)
                    else detail(route, catalog, photo, open, showLinksFirst, sections) {
                        IslandEmptyState(route.section.icon, stringResource(R.string.growth_missing), Modifier.fillMaxWidth()) {
                            IslandButton(onClick = { select(root) }) {
                                Text(stringResource(R.string.growth_back_list, stringResource(root.label)))
                            }
                        }
                    }
                }
            }
        }
    }
}

private fun LazyListScope.detail(
    route: Visit, catalog: GrowthCatalog, photo: GrowthPhoto, open: OpenRecord,
    showLinksFirst: Boolean, sections: List<ReadingSection>, missing: @Composable () -> Unit
) {
    val (section, id) = route
    val record = catalog.find(section, id)
    val task = if (section == Section.TASKS) catalog.tasks[id] else null
    val links = catalog.links[section to id].orEmpty()
    if (showLinksFirst) linkedRows(links, R.string.growth_related, open)
    when {
        task != null -> taskDetail(catalog, task, open)
        record == null -> item { missing() }
        section == Section.SEASONS -> season(catalog, record, photo, open)
        section == Section.ACTIVITY -> activity(catalog, record)
        section == Section.CAPABILITIES -> capability(catalog, record, photo, open)
        section == Section.CHALLENGES -> challenge(catalog, record, photo, open, sections)
        section == Section.ARTIFACTS -> artifact(catalog, record, photo, open, sections)
    }
    if (!showLinksFirst) linkedRows(links, R.string.growth_related, open)
}

private fun LazyListScope.notice(label: Int) {
    item { IslandEmptyState(IslandPage.GROWTH.icon, stringResource(label), Modifier.fillMaxWidth()) }
}

private fun LazyListScope.linkedRows(
    rows: List<LinkedRecord>, label: Int, open: OpenRecord, catalog: GrowthCatalog? = null
) {
    if (rows.isEmpty()) return
    item { IslandSectionHeading(stringResource(label), rows.size) }
    itemsIndexed(rows) { index, link ->
        val peers = catalog?.links?.get(link.section to link.id)
        val details = if (peers.isNullOrEmpty()) stringResource(link.section.label) else
            stringResource(R.string.growth_linked_to, peers.joinToString(" · ", limit = 2, truncated = "…") { it.title })
        RecordRow(link.title, details, leading = { RecordIcon(link.section) },
            first = index == 0, last = index == rows.lastIndex) { open(link.section, link.id) }
    }
}

@Composable
private fun RecordIcon(section: Section) {
    Icon(section.icon, null, Modifier.size(19.dp), tint = LocalInk.current.primaryText)
}

@Composable
private fun RecordChevron() {
    Icon(IslandIcons.ChevronRight, null, Modifier.size(16.dp), tint = LocalInk.current.muted)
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

private class ReadingSection(
    val label: Int, val source: String, val blocks: List<Node>?, val raw: MutableState<Boolean>
)

// Only parse Markdown fields on the open record. Introductions, insights, standards
// and task notes retain the desktop's plain-text semantics.
@Composable
private fun rememberReadingSections(route: Visit?, catalog: GrowthCatalog): List<ReadingSection> {
    if (route == null) return emptyList()
    val row = catalog.find(route.section, route.id) ?: return emptyList()
    val fields = when (route.section) {
        Section.CHALLENGES -> listOf(
            R.string.growth_overview to row.text("description"),
            R.string.growth_process to row.text("body"),
            R.string.growth_reflection to row.text("reflection")
        )
        Section.ARTIFACTS -> listOf(R.string.growth_description to row.text("body"))
        else -> return emptyList()
    }
    return fields.filter { it.second.isNotBlank() }.map { (label, source) ->
        key(label) { ReadingSection(label, source, rememberMarkdown(source), rememberSaveable { mutableStateOf(false) }) }
    }
}

private fun LazyListScope.readingSections(sections: List<ReadingSection>) {
    for (section in sections) {
        val label = section.label
        item(key = "md-title-$label") {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IslandSectionHeading(stringResource(label), modifier = Modifier.weight(1f))
                MarkdownModeButton(section.raw.value) { section.raw.value = !section.raw.value }
            }
        }
        if (section.raw.value) {
            item(key = "md-source-$label") { MarkdownSource(section.source) }
        } else {
            itemsIndexed(section.blocks.orEmpty(), key = { index, _ -> "md-$label-$index" }) { index, block ->
                if (index > 0) Spacer(Modifier.height(8.dp))
                IslandMarkdown(listOf(block))
            }
        }
    }
}

@Composable
private fun RecordRow(
    title: String,
    details: String = "",
    badge: String = "",
    grade: String = "",
    leading: @Composable () -> Unit = {},
    first: Boolean = true,
    last: Boolean = true,
    onOpen: () -> Unit
) {
    Surface(onClick = onOpen, shape = JoinedShape(first, last), color = MaterialTheme.colorScheme.surface) {
        Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            leading()
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(title, style = MaterialTheme.typography.titleMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
                if (details.isNotBlank()) Text(details, color = MaterialTheme.colorScheme.onSurfaceVariant,
                    style = MaterialTheme.typography.bodySmall, maxLines = 3, overflow = TextOverflow.Ellipsis)
            }
            if (grade.isNotBlank()) GrowthGradeBadge(grade)
            else if (badge.isNotBlank()) IslandBadge(badge)
            RecordChevron()
        }
    }
}

private fun statusLabel(status: String) = when (status) {
    "passed" -> R.string.growth_passed
    "failed" -> R.string.growth_failed
    "expired" -> R.string.growth_expired
    "abandoned" -> R.string.growth_abandoned
    else -> R.string.growth_open
}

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

@Composable
private fun SeasonRankProgress(rank: JSONObject) {
    val tier = rank.text("tier")
    val color = growthRankColor(tier)
    val points = rank.optInt("total").coerceAtLeast(0)
    val progress = islandProgress(points.toFloat() / FIRST_STAR_POINTS)
    Row(Modifier.fillMaxWidth().padding(top = 10.dp), verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        GrowthRankSeal(tier, Modifier.size(96.dp))
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(5.dp)) {
            Text(rankName(rank), style = MaterialTheme.typography.titleLarge, color = color)
            LinearProgressIndicator(
                progress = { progress.value },
                modifier = Modifier.fillMaxWidth().height(8.dp).clip(CircleShape),
                color = color, trackColor = color.copy(alpha = .16f)
            )
            val score = if (points < FIRST_STAR_POINTS) stringResource(R.string.growth_first_star, points, FIRST_STAR_POINTS)
                else stringResource(R.string.growth_points, points)
            Text(score, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SeasonHeader(season: JSONObject, challenges: List<JSONObject>, current: Boolean) {
    val rank = season.optJSONObject("rank")
    val dates = period(season.text("startDate"), season.text("endDate"))
    Text(if (current) metadata(stringResource(R.string.growth_current), dates) else dates,
        style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
    Text(season.title(), Modifier.padding(top = 6.dp).semantics { heading() },
        style = MaterialTheme.typography.headlineSmall)
    if (rank == null) {
        Text(stringResource(R.string.growth_unranked), Modifier.padding(top = 8.dp),
            style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
    } else {
        SeasonRankProgress(rank)
    }
    val passed = challenges.count { it.text("status") == "passed" }
    val summary = if (challenges.isEmpty()) null else stringResource(R.string.growth_challenge_count, passed, challenges.size)
    if (current) {
        FlowRow(Modifier.fillMaxWidth().padding(top = 12.dp), horizontalArrangement = Arrangement.SpaceBetween,
            verticalArrangement = Arrangement.spacedBy(6.dp)) {
            if (summary != null) Text(summary, Modifier.align(Alignment.CenterVertically).padding(end = 8.dp),
                style = MaterialTheme.typography.labelMedium, color = LocalInk.current.tertiary)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(stringResource(R.string.growth_season_details), color = LocalInk.current.primaryText,
                    style = MaterialTheme.typography.labelLarge)
                RecordChevron()
            }
        }
    } else if (summary != null) {
        val progress = islandProgress(passed.toFloat() / challenges.size)
        Text(summary, Modifier.padding(top = 12.dp, bottom = 6.dp),
            style = MaterialTheme.typography.labelMedium, color = LocalInk.current.tertiary)
        LinearProgressIndicator(progress = { progress.value }, modifier = Modifier.fillMaxWidth(),
            trackColor = MaterialTheme.colorScheme.outlineVariant)
    }
}

private fun LazyListScope.records(
    section: Section, rows: List<JSONObject>, open: OpenRecord, heading: Int? = section.label,
    catalog: GrowthCatalog
) {
    if (rows.isEmpty()) return
    if (heading != null) item { IslandSectionHeading(stringResource(heading), rows.size) }
    itemsIndexed(rows, key = { _, row -> "${section.name}:${row.id()}" }) { index, row ->
        val details = when (section) {
            Section.SEASONS -> metadata(period(row.text("startDate"), row.text("endDate")), rankLabel(row))
            Section.CAPABILITIES -> metadata(stringResource(R.string.growth_evidence_count, row.optInt("evidenceCount")),
                row.grade("targetLevel").takeIf(String::isNotEmpty)?.let { stringResource(R.string.growth_target, it) }.orEmpty())
            Section.CHALLENGES -> metadata(stringResource(statusLabel(row.text("status"))), row.text("capabilityName"))
            else -> ""
        }
        val grade = when (section) {
            Section.CAPABILITIES -> row.grade("level")
            Section.CHALLENGES -> row.grade("difficultyLevel")
            else -> ""
        }
        RecordRow(
            title = row.title(), details = details, grade = grade,
            leading = {
                when (section) {
                    Section.CHALLENGES -> ChallengeStatus(row.text("status"))
                    Section.SEASONS -> row.optJSONObject("rank")?.let {
                        GrowthRankSeal(it.text("tier"), Modifier.size(54.dp))
                    }
                    Section.CAPABILITIES -> catalog.domainById[row.id("domainId")]?.let {
                        DomainMark(it)
                    }
                    else -> Unit
                }
            },
            first = index == 0, last = index == rows.lastIndex
        ) { open(section, row.id()) }
    }
}

@Composable
private fun DomainMark(domain: JSONObject) {
    Spacer(Modifier.size(7.dp).rotate(45f).background(growthDomainColor(domain.text("theme"))))
}

@Composable
private fun ArtifactWallCard(
    row: JSONObject, photo: GrowthPhoto,
    onOpen: () -> Unit, modifier: Modifier = Modifier
) {
    val cover = row.text("cover")
    val shape = MaterialTheme.shapes.medium
    Surface(onClick = onOpen, modifier = modifier, shape = shape, color = MaterialTheme.colorScheme.surface) {
        Column {
            Box(
                Modifier.fillMaxWidth().aspectRatio(1.2f).clip(shape)
                    .background(MaterialTheme.colorScheme.surfaceContainerLow),
                contentAlignment = Alignment.Center
            ) {
                if (cover.isNotBlank()) {
                    photo(cover, stringResource(R.string.growth_cover), Modifier.fillMaxSize(), ContentScale.Crop)
                } else {
                    Icon(IslandIcons.Image, null, Modifier.size(34.dp), tint = LocalInk.current.muted)
                }
            }
            Column(Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(row.title(), Modifier.weight(1f), style = MaterialTheme.typography.titleMedium,
                        maxLines = 2, overflow = TextOverflow.Ellipsis)
                    RecordChevron()
                }
                Text(metadata(kindLabel(row), row.text("createdOn")),
                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
        }
    }
}

private fun LazyListScope.artifactsWall(
    rows: List<JSONObject>, photo: GrowthPhoto, open: OpenRecord
) {
    if (rows.isEmpty()) return
    item { IslandSectionHeading(stringResource(Section.ARTIFACTS.label), rows.size) }
    items(rows.chunked(2), key = { "works:${it.first().id()}" }) { pair ->
        Row(Modifier.fillMaxWidth().padding(bottom = 12.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            pair.forEach { row ->
                ArtifactWallCard(row, photo, { open(Section.ARTIFACTS, row.id()) }, Modifier.weight(1f))
            }
            if (pair.size == 1) Spacer(Modifier.weight(1f))
        }
    }
}

private fun LazyListScope.overview(
    tab: Section, catalog: GrowthCatalog, today: String, open: OpenRecord,
    photo: GrowthPhoto
) {
    when (tab) {
        Section.SEASONS -> {
            val current = catalog.seasons.find { today in it.text("startDate")..it.text("endDate") }
            if (current != null) {
                item(key = "current:${current.id()}") {
                    IslandPaper(Modifier.fillMaxWidth().padding(top = 12.dp).clip(MaterialTheme.shapes.medium)
                        .clickable(role = Role.Button, onClickLabel = stringResource(R.string.growth_season_details)) {
                            open(Section.SEASONS, current.id())
                        }) {
                        SeasonHeader(current, catalog.bySeason[current.id()].orEmpty(), current = true)
                    }
                }
                scoreHistory(current, open)
            }
            records(tab, catalog.seasons.filter { it != current }, open,
                heading = if (current == null) tab.label else R.string.growth_other_seasons, catalog = catalog)
            if (catalog.seasons.isEmpty()) notice(R.string.growth_empty)
        }
        Section.CAPABILITIES -> {
            if (catalog.domains.isEmpty()) notice(R.string.growth_empty)
            catalog.domains.forEach { domain ->
                val rows = catalog.byDomain[domain.id()].orEmpty()
                item {
                    CompositionLocalProvider(LocalContentColor provides growthDomainColor(domain.text("theme"))) {
                        IslandSectionHeading(domain.title(), rows.size)
                    }
                }
                records(tab, rows, open, heading = null, catalog = catalog)
            }
        }
        Section.CHALLENGES -> {
            if (catalog.challenges.isEmpty()) notice(R.string.growth_empty)
            catalog.seasons.forEach { season ->
                val rows = catalog.bySeason[season.id()].orEmpty()
                if (rows.isNotEmpty()) {
                    item {
                        val current = today in season.text("startDate")..season.text("endDate")
                        IslandSectionHeading(if (current) metadata(stringResource(R.string.growth_current), season.title())
                            else season.title(), rows.size)
                    }
                    records(tab, rows, open, heading = null, catalog = catalog)
                }
            }
        }
        Section.ARTIFACTS -> {
            if (catalog.artifacts.isEmpty()) notice(R.string.growth_empty)
            artifactsWall(catalog.artifacts, photo, open)
        }
        Section.LINKS -> {
            if (catalog.links.isEmpty()) notice(R.string.growth_empty)
            Section.entries.forEach { linkedRows(catalog.connected[it].orEmpty(), it.label, open, catalog) }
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

private fun LazyListScope.scoreHistory(row: JSONObject, open: OpenRecord) {
    val rank = row.optJSONObject("rank") ?: return
    item {
        Spacer(Modifier.height(12.dp))
        val details = listOf(
            R.string.growth_challenges to "challengePoints", R.string.growth_reviews to "reviewPoints",
            R.string.tasks to "taskPoints", R.string.diary to "diaryPoints"
        ).map { (label, field) -> stringResource(R.string.growth_subtotal, stringResource(label), rank.optInt(field)) }
        RecordRow(stringResource(R.string.growth_activity), details.joinToString(" · "),
            leading = { RecordIcon(Section.ACTIVITY) }, onOpen = { open(Section.ACTIVITY, row.id()) })
    }
}

private fun LazyListScope.season(catalog: GrowthCatalog, row: JSONObject, photo: GrowthPhoto, open: OpenRecord) {
    val challenges = catalog.bySeason[row.id()].orEmpty()
    item {
        IslandPaper(Modifier.fillMaxWidth().padding(top = 8.dp)) {
            SeasonHeader(row, challenges, current = false)
        }
    }
    scoreHistory(row, open)
    description(R.string.growth_outcome, row.text("outcome"))
    records(Section.CHALLENGES, challenges, open, catalog = catalog)
    artifactsWall(catalog.worksFor(row), photo, open)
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

private fun LazyListScope.capability(catalog: GrowthCatalog, row: JSONObject, photo: GrowthPhoto, open: OpenRecord) {
    val id = row.id()
    val domain = catalog.domainById[row.id("domainId")]
    item {
        val history = metadata(
            row.localDay("lastEvidenceAt").takeIf(String::isNotEmpty)?.let { stringResource(R.string.growth_last_evidence, it) }.orEmpty(),
            row.localDay("lastReviewedAt").takeIf(String::isNotEmpty)?.let { stringResource(R.string.growth_last_review, it) }.orEmpty()
        )
        RecordTitle(row.title(), "", history)
        domain?.let {
            val color = growthDomainColor(it.text("theme"))
            Row(Modifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                DomainMark(it)
                Text(it.title(), style = MaterialTheme.typography.labelLarge, color = color)
            }
        }
        FlowRow(Modifier.fillMaxWidth().padding(top = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            val grade = row.grade("level")
            if (grade.isNotEmpty()) GrowthGradeBadge(grade, stringResource(R.string.growth_level, grade))
            row.grade("targetLevel").takeIf(String::isNotEmpty)?.let {
                GrowthGradeBadge(it, stringResource(R.string.growth_target, it))
            }
            row.text("targetDate").takeIf(String::isNotBlank)?.let {
                Text(it, style = MaterialTheme.typography.bodySmall, color = LocalInk.current.tertiary)
            }
        }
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
    records(Section.CHALLENGES, catalog.challenges.filter { it.id("capabilityId") == id }, open, catalog = catalog)
    artifactsWall(catalog.artifacts.filter { it.id("capabilityId") == id }, photo, open)
    relatedTasks(catalog.tasks.values.filter { it.capabilityId == id }, open)
}

private fun LazyListScope.challenge(
    catalog: GrowthCatalog, row: JSONObject, photo: GrowthPhoto, open: OpenRecord, sections: List<ReadingSection>
) {
    item {
        RecordTitle(row.title(), period(row.localDay("createdAt"), row.text("resolvedOn")))
        Row(Modifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            ChallengeStatus(row.text("status"), showLabel = true)
            val grade = row.grade("difficultyLevel")
            if (grade.isNotEmpty()) GrowthGradeBadge(grade, stringResource(R.string.growth_difficulty, grade))
        }
    }
    parents(catalog, open, Section.SEASONS to row.id("seasonId"), Section.CAPABILITIES to row.id("capabilityId"))
    readingSections(sections)
    artifactsWall(catalog.artifacts.filter { it.id("challengeId") == row.id() }, photo, open)
    relatedTasks(catalog.tasks.values.filter { it.challengeId == row.id() }, open)
}

private fun LazyListScope.parents(catalog: GrowthCatalog, open: OpenRecord, vararg refs: Pair<Section, Long?>) {
    val rows = refs.mapNotNull { (section, id) ->
        if (id == null || id < 0) return@mapNotNull null
        catalog.find(section, id)?.let { LinkedRecord(section, id, it.title()) }
    }
    linkedRows(rows, R.string.growth_parents, open)
}

private fun LazyListScope.relatedTasks(tasks: List<TaskRow>, open: OpenRecord) {
    if (tasks.isEmpty()) return
    item { IslandSectionHeading(stringResource(R.string.tasks), tasks.size) }
    itemsIndexed(tasks, key = { _, row -> row.key }) { index, row ->
        val detail = metadata(period(row.start.orEmpty(), row.end.orEmpty()), row.notes.take(160))
        RecordRow(row.title, detail, if (row.completed) stringResource(R.string.completed_tasks) else "",
            first = index == 0, last = index == tasks.lastIndex) { open(Section.TASKS, requireNotNull(row.id)) }
    }
}

private fun LazyListScope.taskDetail(catalog: GrowthCatalog, task: TaskRow, open: OpenRecord) {
    item { RecordTitle(task.title, stringResource(if (task.completed) R.string.completed_tasks else R.string.task_open)) }
    parents(catalog, open, Section.CAPABILITIES to task.capabilityId, Section.CHALLENGES to task.challengeId)
    item { Column(Modifier.padding(top = 10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) { TaskDetails(task) } }
}

private fun LazyListScope.artifact(
    catalog: GrowthCatalog, row: JSONObject, photo: GrowthPhoto, open: OpenRecord, sections: List<ReadingSection>
) {
    item { RecordTitle(row.title(), metadata(kindLabel(row), period(row.text("createdOn"), row.text("endedOn")))) }
    val cover = row.text("cover")
    val gallery = row.optJSONArray("images")?.strings().orEmpty()
    val images = if (cover.isNotBlank() && cover !in gallery) listOf(cover) + gallery else gallery
    if (images.isNotEmpty()) item(key = "gallery:$cover:${images.hashCode()}") {
        var previewIndex by remember { mutableStateOf<Int?>(null) }
        val pager = rememberPagerState(initialPage = images.indexOf(cover).coerceAtLeast(0), pageCount = { images.size })
        Surface(Modifier.fillMaxWidth().padding(top = 16.dp), shape = MaterialTheme.shapes.medium) {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                HorizontalPager(state = pager, modifier = Modifier.fillMaxWidth().height(320.dp)) { index ->
                    key(images[index]) {
                        val label = if (images[index] == cover) R.string.growth_cover else R.string.growth_artwork
                        Box(Modifier.fillMaxSize().clickable(
                            role = Role.Button, onClickLabel = stringResource(R.string.view_photo),
                            onClick = { previewIndex = index }
                        ), contentAlignment = Alignment.Center) {
                            photo(images[index], stringResource(label), Modifier.fillMaxSize(), ContentScale.Fit)
                        }
                    }
                }
                if (images.size > 1) {
                    val position = stringResource(R.string.growth_photo_count, pager.currentPage + 1, images.size)
                    Text(metadata(if (images.getOrNull(pager.currentPage) == cover) stringResource(R.string.growth_cover) else "", position),
                        Modifier.padding(vertical = 8.dp), style = MaterialTheme.typography.labelMedium)
                }
            }
        }
        previewIndex?.let { index ->
            IslandPhotoPreview(onDismiss = { previewIndex = null }) { modifier ->
                photo(images[index], stringResource(R.string.growth_artwork), modifier, ContentScale.Fit)
            }
        }
    }
    parents(catalog, open, Section.CAPABILITIES to row.id("capabilityId"), Section.CHALLENGES to row.id("challengeId"))
    description(R.string.growth_overview, row.text("note"))
    readingSections(sections)
}
