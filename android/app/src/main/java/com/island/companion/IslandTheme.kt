package com.island.companion

import androidx.annotation.StringRes
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.text.ExperimentalTextApi
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

internal enum class ThemeMode(@param:StringRes val label: Int) {
    SYSTEM(R.string.theme_system),
    LIGHT(R.string.theme_light),
    DARK(R.string.theme_dark);

    fun isDark(systemDark: Boolean): Boolean = when (this) {
        SYSTEM -> systemDark
        LIGHT -> false
        DARK -> true
    }
}

internal fun islandPalette(id: String?) =
    islandThemes.firstOrNull { it.id == id } ?: islandThemes.first { it.id == DEFAULT_THEME_ID }

internal val LocalPalette = staticCompositionLocalOf { islandPalette(DEFAULT_THEME_ID) }
internal val LocalInk = staticCompositionLocalOf { islandPalette(DEFAULT_THEME_ID).light }

private val hanSerif = FontFamily(Font(R.font.source_han_serif_cn_semibold, FontWeight.SemiBold))
@OptIn(ExperimentalTextApi::class)
private val cinzel = FontFamily(Font(
    R.font.cinzel_variable, FontWeight.SemiBold,
    variationSettings = FontVariation.Settings(FontVariation.weight(FontWeight.SemiBold.weight))
))

private fun islandTypography(display: FontFamily) = Typography(
    headlineSmall = TextStyle(fontFamily = display, fontSize = 24.sp, lineHeight = 32.sp, fontWeight = FontWeight.SemiBold),
    titleLarge = TextStyle(fontFamily = display, fontSize = 20.sp, lineHeight = 26.sp, fontWeight = FontWeight.SemiBold),
    titleMedium = TextStyle(fontSize = 16.sp, lineHeight = 22.sp, fontWeight = FontWeight.SemiBold),
    titleSmall = TextStyle(fontSize = 14.sp, lineHeight = 21.sp, fontWeight = FontWeight.SemiBold),
    bodyLarge = TextStyle(fontSize = 17.sp, lineHeight = 26.sp),
    bodyMedium = TextStyle(fontSize = 15.sp, lineHeight = 21.sp),
    bodySmall = TextStyle(fontSize = 13.sp, lineHeight = 18.sp, fontFeatureSettings = "tnum"),
    labelLarge = TextStyle(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium),
    labelMedium = TextStyle(fontSize = 12.sp, lineHeight = 16.sp, fontWeight = FontWeight.SemiBold, fontFeatureSettings = "tnum"),
    labelSmall = TextStyle(fontSize = 11.sp, lineHeight = 16.sp, fontWeight = FontWeight.Medium, fontFeatureSettings = "tnum")
)

internal fun IslandPalette.ink(dark: Boolean) = if (dark) this.dark else light

// Material controls use primary as both button fill and link text. Use the desktop's
// contrast-adjusted ink here, reserving the original pigment for decoration.
private fun IslandPalette.scheme(dark: Boolean, ink: IslandColors) = with(ink) {
    val initial = if (dark) darkColorScheme() else lightColorScheme()
    val inverse = this@scheme.ink(!dark)
    initial.copy(
        primary = primaryText, onPrimary = surface, inversePrimary = inverse.primaryText,
        primaryContainer = primaryMuted.compositeOver(surface), onPrimaryContainer = primaryText,
        secondary = secondary, onSecondary = surface, secondaryContainer = hover, onSecondaryContainer = secondary,
        tertiary = accent2Text, onTertiary = surface, onTertiaryContainer = accent2Text,
        tertiaryContainer = accent2.copy(alpha = .12f).compositeOver(surface),
        background = base, onBackground = primary, surface = surface, onSurface = primary,
        surfaceVariant = hover, onSurfaceVariant = tertiary, surfaceTint = accent,
        surfaceDim = base, surfaceBright = elevated,
        surfaceContainerLowest = surface, surfaceContainerLow = surface, surfaceContainer = hover,
        surfaceContainerHigh = elevated, surfaceContainerHighest = elevated,
        inverseSurface = inverse.surface, inverseOnSurface = inverse.primary,
        // Raised dark surfaces are lighter than the desktop hairline. Keep their edges visible.
        outline = if (dark) muted else strong, outlineVariant = if (dark) faint else line, scrim = overlay,
        error = danger, onError = surface, errorContainer = danger.copy(alpha = .10f).compositeOver(surface),
        onErrorContainer = attention
    )
}

@Composable
internal fun IslandTheme(
    dark: Boolean,
    palette: IslandPalette = islandPalette(DEFAULT_THEME_ID),
    content: @Composable () -> Unit
) {
    val ink = palette.ink(dark)
    val scheme = remember(palette, dark) { palette.scheme(dark, ink) }
    val chinese = LocalConfiguration.current.locales[0].language == "zh"
    val typography = remember(chinese) { islandTypography(if (chinese) hanSerif else cinzel) }
    val shapes = remember(palette.radius) {
        with(palette.radius) {
            Shapes(
                extraSmall = RoundedCornerShape(chip),
                small = RoundedCornerShape(control),
                medium = RoundedCornerShape(card),
                large = RoundedCornerShape(card),
                extraLarge = RoundedCornerShape(card)
            )
        }
    }
    CompositionLocalProvider(LocalPalette provides palette, LocalInk provides ink) {
        MaterialTheme(colorScheme = scheme, typography = typography, shapes = shapes, content = content)
    }
}
