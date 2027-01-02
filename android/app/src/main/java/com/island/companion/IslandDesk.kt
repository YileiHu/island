package com.island.companion

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp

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
        modifier.fillMaxWidth().clip(shape).islandPaper().border(1.dp, LocalInk.current.line, shape).padding(16.dp),
        content = content
    )
}

@Composable
internal fun IslandHeader(title: String, actions: @Composable RowScope.() -> Unit = {}) {
    val ink = LocalInk.current
    val palette = LocalPalette.current
    Column(Modifier.woven(ink.base, ink.primary.copy(alpha = .032f), palette.accent.copy(alpha = .14f))) {
        Row(
            Modifier.fillMaxWidth().heightIn(min = 60.dp).padding(start = 16.dp, end = 8.dp, top = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            CompassRose()
            Spacer(Modifier.width(10.dp))
            Text(title, Modifier.weight(1f).semantics { heading() }, color = ink.primary,
                style = MaterialTheme.typography.titleLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
            CompositionLocalProvider(LocalContentColor provides ink.secondary) { actions() }
        }
        Spacer(Modifier.fillMaxWidth().height(1.dp).background(ink.strong.copy(alpha = .65f)))
    }
}

@Composable
internal fun IslandNavigation(page: IslandPage, enabled: Boolean, onPage: (IslandPage) -> Unit) {
    val ink = LocalInk.current
    Column(Modifier.background(ink.surface)) {
        Spacer(Modifier.fillMaxWidth().height(1.dp).background(ink.line))
        Row(
            Modifier.fillMaxWidth().windowInsetsPadding(NavigationBarDefaults.windowInsets)
                .selectableGroup().padding(horizontal = 8.dp, vertical = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically
        ) {
            for (item in IslandPage.entries) {
                val active = page == item
                val color = when {
                    !enabled -> ink.muted
                    active -> ink.primaryText
                    else -> ink.tertiary
                }
                Column(
                    Modifier.weight(1f).heightIn(min = 52.dp).clip(MaterialTheme.shapes.small)
                        .islandSelection(active, MaterialTheme.shapes.small)
                        .selectable(selected = active, enabled = enabled, role = Role.Tab) { onPage(item) }
                        .padding(vertical = 5.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(3.dp, Alignment.CenterVertically)
                ) {
                    Icon(item.icon, contentDescription = null, tint = color, modifier = Modifier.size(21.dp))
                    Text(stringResource(item.title), color = color, style = MaterialTheme.typography.labelMedium,
                        maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }
    }
}
