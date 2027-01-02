package com.island.companion

import android.text.format.DateFormat
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

@Composable
internal fun ChangelogScreen(onBack: () -> Unit) {
    if (!LocalInspectionMode.current) BackHandler(onBack = onBack)
    val focus = LocalFocusManager.current
    val resources = LocalContext.current.resources
    val locale = LocalConfiguration.current.locales[0]
    val releases = remember(resources, locale) { resources.androidChangelog() }
    val scopes = remember(releases) { listOf("", MILESTONES) + releases.map { it.month }.distinct() }
    val monthFormat = remember(locale) {
        DateTimeFormatter.ofPattern(DateFormat.getBestDateTimePattern(locale, "yMMM"), locale)
    }
    val dayFormat = remember(locale) { DateTimeFormatter.ofLocalizedDate(FormatStyle.LONG).withLocale(locale) }
    var query by rememberSaveable { mutableStateOf("") }
    var scope by rememberSaveable { mutableStateOf("") }
    var expanded by rememberSaveable { mutableStateOf(emptyList<String>()) }
    val search = remember(query) { ReleaseQuery(query) }
    val matches = remember(releases, search, scope) { releases.filter { search.matches(it, scope) } }
    val clear = {
        focus.clearFocus()
        query = ""
        scope = ""
    }

    val title = stringResource(R.string.changelog_title)
    val scopeLabel: @Composable (String) -> String = { option ->
        when (option) {
            "" -> stringResource(R.string.changelog_all)
            MILESTONES -> stringResource(R.string.changelog_milestones)
            else -> YearMonth.parse(option).format(monthFormat)
        }
    }
    IslandSectionDrawer(
        title = title,
        groupLabel = stringResource(R.string.changelog_scope),
        options = scopes, current = scope, onSelect = { scope = it }, label = scopeLabel,
        icon = { option ->
            when (option) {
                "" -> IslandIcons.History
                MILESTONES -> IslandIcons.Star
                else -> IslandIcons.CalendarDays
            }
        }
    ) { drawerButton ->
        IslandHeader(title, subtitle = scopeLabel(scope), leading = drawerButton) {
            IconButton(onClick = onBack) {
                Icon(IslandIcons.X, stringResource(R.string.changelog_back), Modifier.size(20.dp))
            }
        }
        IslandField(
            value = query, onValueChange = { query = it },
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
            placeholder = stringResource(R.string.changelog_search), icon = IslandIcons.Search,
            singleLine = true,
            trailing = if (query.isEmpty()) null else {
                {
                    IconButton(onClick = { query = "" }) {
                        Icon(IslandIcons.X, stringResource(R.string.changelog_clear_search),
                            Modifier.size(16.dp), tint = LocalInk.current.secondary)
                    }
                }
            },
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            keyboardActions = KeyboardActions(onSearch = { focus.clearFocus() })
        )
        val list = key(query, scope) { rememberLazyListState() }
        LazyColumn(Modifier.fillMaxSize().islandPageChange(scope), state = list, contentPadding = PaddingValues(bottom = 24.dp)) {
            item(key = "filters") {
                if (matches.isNotEmpty() && (scope.isNotEmpty() || query.isNotBlank())) {
                    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(pluralStringResource(R.plurals.changelog_found, matches.size, matches.size),
                            Modifier.weight(1f), color = LocalInk.current.tertiary, style = MaterialTheme.typography.bodySmall)
                        TextButton(onClick = clear) { Text(stringResource(R.string.changelog_clear)) }
                    }
                }
            }
            if (matches.isEmpty()) item {
                IslandEmptyState(IslandIcons.Search, stringResource(R.string.changelog_empty), Modifier.fillMaxWidth()) {
                    IslandButton(onClick = clear) { Text(stringResource(R.string.changelog_clear)) }
                }
            }
            itemsIndexed(matches, key = { _, release -> release.version }) { index, release ->
                val open = release.version in expanded
                Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp)
                    .clip(JoinedShape(index == 0, index == matches.lastIndex)).islandPaper().steps()) {
                    if (release.date != matches.getOrNull(index - 1)?.date) {
                        Row(Modifier.fillMaxWidth().padding(start = 36.dp, end = 16.dp, top = 12.dp),
                            horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                            Text(release.date.format(dayFormat), Modifier.semantics { heading() },
                                style = MaterialTheme.typography.titleMedium.copy(
                                    fontFamily = MaterialTheme.typography.titleLarge.fontFamily))
                            IslandRule(Modifier.weight(1f))
                        }
                    }
                    ReleaseRow(release, release.version == releases.first().version, search, open) {
                        focus.clearFocus()
                        expanded = if (open) expanded - release.version else expanded + release.version
                    }
                    AnimatedVisibility(
                        visible = open,
                        enter = expandVertically(islandMovement(), expandFrom = Alignment.Top) + fadeIn(islandFeedback()),
                        exit = shrinkVertically(islandMovement(), shrinkTowards = Alignment.Top) + fadeOut(islandFeedback())
                    ) {
                        ReleaseDetails(release, search.keywords) {
                            expanded = expanded - release.version
                            // The filters occupy the first item. Return to this version after a long read.
                            list.requestScrollToItem(index + 1)
                        }
                    }
                }
            }
        }
    }
}

// Keep the desktop staircase in a narrow margin so the notes can wrap across the page.
@Composable
private fun Modifier.steps(): Modifier {
    val metal = LocalPalette.current.accent2
    return drawWithCache {
        val left = 13.dp.toPx()
        val width = 10.dp.toPx()
        val step = 7.dp.toPx()
        val treads = Path().apply {
            var y = 0f
            while (y < size.height) {
                moveTo(left, y)
                lineTo(left + width, y)
                y += step
            }
        }
        onDrawBehind {
            drawRect(metal, Offset(left, 0f), Size(width, size.height), alpha = .12f)
            drawPath(treads, metal, alpha = .32f, style = Stroke(1.dp.toPx()))
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ReleaseRow(
    release: AndroidRelease, current: Boolean, search: ReleaseQuery, open: Boolean, toggle: () -> Unit
) {
    val ink = LocalInk.current
    val expandable = release.details.isNotEmpty()
    val action = if (expandable) Modifier.clickable(
        role = Role.Button,
        onClickLabel = stringResource(if (open) R.string.changelog_collapse else R.string.changelog_expand),
        onClick = toggle
    ) else Modifier
    val lines = if (open || search.keywords.isEmpty()) release.summary else {
        // Surface hits from folded details without changing the user's expansion choices.
        (release.summary + release.details).filter { line -> search.keywords.any { line.contains(it, ignoreCase = true) } }
    }
    Column(Modifier.fillMaxWidth().then(action).padding(top = 8.dp, bottom = if (open) 8.dp else 12.dp, end = 16.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            val shape = if (release.milestone) RectangleShape else CircleShape
            Box(Modifier.width(36.dp), contentAlignment = Alignment.Center) {
                Spacer(Modifier.size(12.dp).rotate(if (release.milestone) 45f else 0f)
                    .background(ink.surface, shape).border(1.dp, ink.accent2Text, shape)
                    .padding(3.dp).background(if (open) ink.primaryText else ink.accent2Text, shape))
            }
            FlowRow(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(highlight(stringResource(R.string.changelog_version, release.version), search.versions),
                    color = ink.primaryText, style = MaterialTheme.typography.titleLarge)
                if (current) Box(Modifier.align(Alignment.CenterVertically)) {
                    IslandBadge(stringResource(R.string.changelog_current))
                }
                if (release.milestone) Box(Modifier.align(Alignment.CenterVertically)) {
                    IslandBadge(stringResource(R.string.changelog_milestone))
                }
            }
            if (expandable) Icon(IslandIcons.ChevronDown, contentDescription = null, tint = ink.tertiary,
                modifier = Modifier.size(20.dp).islandDisclosure(open))
        }
        for (line in lines) {
            Text(highlight(line, search.keywords), Modifier.padding(start = 36.dp),
                style = MaterialTheme.typography.bodyMedium)
        }
    }
}

@Composable
private fun ReleaseDetails(release: AndroidRelease, terms: List<String>, collapse: () -> Unit) {
    Column(Modifier.padding(start = 36.dp, end = 16.dp, bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        for (line in release.details) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Spacer(Modifier.padding(top = 8.dp).size(4.dp).rotate(45f).background(LocalPalette.current.accent2))
                Text(highlight(line, terms), color = LocalInk.current.secondary, style = MaterialTheme.typography.bodyMedium)
            }
        }
        if (release.details.size > 4) TextButton(onClick = collapse) {
            Icon(IslandIcons.ChevronDown, contentDescription = null, modifier = Modifier.size(16.dp).rotate(180f))
            Spacer(Modifier.width(6.dp))
            Text(stringResource(R.string.changelog_collapse))
        }
    }
}

@Composable
private fun highlight(text: String, terms: List<String>): AnnotatedString {
    val ink = LocalInk.current
    return buildAnnotatedString {
        append(text)
        for (term in terms) {
            var start = text.indexOf(term, ignoreCase = true)
            while (start >= 0) {
                addStyle(SpanStyle(color = ink.primaryText, background = ink.primaryMuted), start, start + term.length)
                start = text.indexOf(term, start + term.length, ignoreCase = true)
            }
        }
    }
}
