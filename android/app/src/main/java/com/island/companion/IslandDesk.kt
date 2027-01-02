package com.island.companion

import androidx.activity.compose.BackHandler
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch

internal fun islandPath(data: String) = PathParser().parsePathString(data).toPath()

// Same proportions as IslandBrand.CompassRose on the desktop task binding.
private val compassPoint = islandPath("M0-15 3-3 0 0-3-3Z")
private val compassFacet = islandPath("M0-15 3-3 0 0ZM3-3 8-8 5-2Z")

@Composable
private fun CompassRose() {
    val color = LocalInk.current.primaryText
    val metal = LocalPalette.current.accent2
    Canvas(Modifier.size(28.dp)) {
        translate(center.x, center.y) {
            scale(size.minDimension / 32f, pivot = Offset.Zero) {
                drawCircle(color, 10.5f, Offset.Zero, style = Stroke(1f))
                repeat(16) { index ->
                    rotate(index * 22.5f, pivot = Offset.Zero) {
                        drawLine(metal, Offset(0f, -8f), Offset(0f, -9.5f), 1f)
                    }
                }
                repeat(4) { index ->
                    rotate(index * 90f, pivot = Offset.Zero) {
                        drawPath(compassPoint, color, style = Stroke(.85f))
                        drawPath(compassFacet, color)
                    }
                }
                drawCircle(metal, 1.8f, Offset.Zero)
            }
        }
    }
}

@Composable
internal fun IslandRule(modifier: Modifier = Modifier) {
    val accent = LocalPalette.current.accent2
    Canvas(modifier.fillMaxWidth().height(8.dp)) {
        val delta = 8.dp.toPx().coerceAtMost(center.x)
        val fade = Brush.horizontalGradient(listOf(Color.Transparent, accent, Color.Transparent))
        drawLine(fade, Offset(0f, center.y), center.copy(x = center.x - delta), 1.dp.toPx(), alpha = .55f)
        drawLine(fade, center.copy(x = center.x + delta), Offset(size.width, center.y), 1.dp.toPx(), alpha = .55f)
        rotate(45f) {
            val half = 2.5.dp.toPx()
            drawRect(accent, center - Offset(half, half), androidx.compose.ui.geometry.Size(half * 2, half * 2))
        }
    }
}

// Build one cached set of fine threads for a surface. No bitmap or per-row drawing.
private fun Modifier.woven(ground: Color, thread: Color, accent: Color) = drawWithCache {
    val grain = Path()
    val step = 3.dp.toPx()
    var y = step
    while (y < size.height) {
        grain.moveTo(0f, y)
        grain.lineTo(size.width, y)
        y += step
    }
    val light = Brush.linearGradient(listOf(accent, Color.Transparent))
    onDrawBehind {
        drawRect(ground)
        drawRect(light)
        drawPath(grain, thread, style = Stroke(1f))
    }
}

@Composable
internal fun Modifier.islandPaper(): Modifier {
    val ink = LocalInk.current
    return woven(ink.surface, ink.primary.copy(alpha = .018f), LocalPalette.current.accent2.copy(alpha = .055f))
}

@Composable
internal fun IslandPaper(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    val shape = MaterialTheme.shapes.medium
    Column(
        modifier.fillMaxWidth().clip(shape).islandPaper().border(1.dp, LocalInk.current.line, shape)
            .padding(horizontal = 16.dp, vertical = 12.dp),
        content = content
    )
}

@Composable
internal fun IslandHeader(
    title: String, subtitle: String? = null, leading: @Composable () -> Unit = { CompassRose() },
    actions: @Composable RowScope.() -> Unit = {}
) {
    val ink = LocalInk.current
    val palette = LocalPalette.current
    Column(Modifier.woven(ink.base, ink.primary.copy(alpha = .032f), palette.accent.copy(alpha = .14f))) {
        Row(
            Modifier.fillMaxWidth().heightIn(min = 52.dp).padding(horizontal = 6.dp, vertical = 2.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(Modifier.size(48.dp), contentAlignment = Alignment.Center) { leading() }
            Column(Modifier.weight(1f).islandPageChange(title to subtitle).semantics(mergeDescendants = true) { heading() }) {
                Text(title, color = ink.primary, style = MaterialTheme.typography.titleLarge,
                    maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (subtitle != null) Text(subtitle, color = ink.primaryText,
                    style = MaterialTheme.typography.labelMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            CompositionLocalProvider(LocalContentColor provides ink.secondary) { actions() }
        }
        Spacer(Modifier.fillMaxWidth().height(1.dp).background(ink.strong.copy(alpha = .65f)))
    }
}

// Page-local navigation. Save the chosen section in the page, never a half-open sheet.
@Composable
internal fun <T> IslandSectionDrawer(
    title: String, options: List<T>, current: T, label: @Composable (T) -> String,
    icon: (T) -> ImageVector, onSelect: (T) -> Unit, groupLabel: String = title,
    content: @Composable ColumnScope.(@Composable () -> Unit) -> Unit
) {
    val drawer = remember { DrawerState(DrawerValue.Closed) }
    val scope = rememberCoroutineScope()
    val focus = LocalFocusManager.current
    val radius = LocalPalette.current.radius.card
    fun close() {
        scope.launch { drawer.close() }
    }
    if (!LocalInspectionMode.current) {
        BackHandler(enabled = drawer.isOpen || drawer.targetValue == DrawerValue.Open, onBack = ::close)
    }
    ModalNavigationDrawer(
        modifier = Modifier.clipToBounds(),
        drawerState = drawer,
        // A swipe can dismiss the sheet, but never intercept text selection or a horizontal pager.
        gesturesEnabled = drawer.isOpen,
        drawerContent = {
            ModalDrawerSheet(
                modifier = Modifier.widthIn(max = 360.dp).fillMaxWidth(.84f),
                drawerShape = RoundedCornerShape(topEnd = radius, bottomEnd = radius),
                drawerContainerColor = LocalInk.current.surface,
                windowInsets = WindowInsets(0, 0, 0, 0)
            ) {
                // Keep the measured sheet for its anchors, but remove hidden focus targets.
                if (drawer.isOpen || drawer.isAnimationRunning) {
                    IslandHeader(title) {
                        IconButton(onClick = ::close) {
                            Icon(IslandIcons.X, stringResource(R.string.close_sidebar), Modifier.size(20.dp))
                        }
                    }
                    LazyColumn(
                        Modifier.fillMaxSize().selectableGroup().semantics { contentDescription = groupLabel },
                        state = rememberLazyListState(initialFirstVisibleItemIndex = options.indexOf(current).coerceAtLeast(0)),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                        contentPadding = PaddingValues(horizontal = 4.dp, vertical = 8.dp)
                    ) {
                        items(options) { option ->
                            IslandMenuItem(label(option), icon(option), checked = option == current) {
                                // Selecting the current section also returns from a nested record.
                                onSelect(option)
                                close()
                            }
                        }
                    }
                }
            }
        }
    ) {
        Column(Modifier.fillMaxSize().then(if (drawer.isOpen) Modifier.clearAndSetSemantics {} else Modifier)) {
            content {
                IconButton(onClick = {
                    focus.clearFocus()
                    scope.launch { drawer.open() }
                }) {
                    Icon(IslandIcons.PanelLeft, stringResource(R.string.open_sidebar), Modifier.size(20.dp))
                }
            }
        }
    }
}

@Composable
internal fun IslandNavigation(page: IslandPage, enabled: Boolean, onPage: (IslandPage) -> Unit) {
    val ink = LocalInk.current
    Column(Modifier.background(ink.surface)) {
        Spacer(Modifier.fillMaxWidth().height(1.dp).background(ink.line))
        Row(
            Modifier.fillMaxWidth().windowInsetsPadding(NavigationBarDefaults.windowInsets)
                .selectableGroup().padding(horizontal = 8.dp, vertical = 4.dp),
            horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically
        ) {
            for (item in IslandPage.entries) {
                val active = page == item
                val color by animateColorAsState(when {
                    !enabled -> ink.muted
                    active -> ink.primaryText
                    else -> ink.tertiary
                }, islandFeedback(), label = "tab ink")
                val lift = animateFloatAsState(if (active) 1f else 0f, islandMovement(), label = "tab icon")
                Column(
                    Modifier.weight(1f).heightIn(min = 48.dp).clip(MaterialTheme.shapes.small)
                        .islandSelection(active, MaterialTheme.shapes.small)
                        .selectable(selected = active, enabled = enabled, role = Role.Tab) { onPage(item) }
                        .padding(vertical = 4.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(2.dp, Alignment.CenterVertically)
                ) {
                    Icon(item.icon, contentDescription = null, tint = color, modifier = Modifier.size(21.dp).graphicsLayer {
                        translationY = -1.dp.toPx() * lift.value
                        scaleX = 1f + .06f * lift.value
                        scaleY = scaleX
                    })
                    Text(stringResource(item.title), color = color, style = MaterialTheme.typography.labelMedium,
                        maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }
    }
}
