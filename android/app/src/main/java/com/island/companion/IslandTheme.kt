package com.island.companion

import androidx.annotation.StringRes
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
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

// Graphite Ice follows the desktop theme's neutral surfaces and ice-blue emphasis.
private val GraphiteLight = lightColorScheme(
    primary = Color(0xFF176180),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFFDCEEF6),
    onPrimaryContainer = Color(0xFF17485C),
    secondary = Color(0xFF565D68),
    onSecondary = Color(0xFFFFFFFF),
    secondaryContainer = Color(0xFFE8EAEE),
    onSecondaryContainer = Color(0xFF353B45),
    background = Color(0xFFF1F2F5),
    onBackground = Color(0xFF20242B),
    surface = Color(0xFFFBFBFC),
    onSurface = Color(0xFF20242B),
    surfaceVariant = Color(0xFFE9EBEF),
    onSurfaceVariant = Color(0xFF55606E),
    surfaceContainerLowest = Color(0xFFFFFFFF),
    surfaceContainerLow = Color(0xFFF6F7F9),
    surfaceContainer = Color(0xFFEEF0F3),
    surfaceContainerHigh = Color(0xFFEAECF0),
    surfaceContainerHighest = Color(0xFFE1E5EA),
    surfaceTint = Color(0xFF71717A),
    outline = Color(0xFF737E8C),
    outlineVariant = Color(0xFFD9DEE6),
    error = Color(0xFF9E383E),
    errorContainer = Color(0xFFF6E3E4),
    onErrorContainer = Color(0xFF76252D)
)

private val GraphiteDark = darkColorScheme(
    primary = Color(0xFF83D6F5),
    onPrimary = Color(0xFF093347),
    primaryContainer = Color(0xFF203947),
    onPrimaryContainer = Color(0xFFBAE9FC),
    secondary = Color(0xFFBAC4D1),
    onSecondary = Color(0xFF262B33),
    secondaryContainer = Color(0xFF2D333C),
    onSecondaryContainer = Color(0xFFD7DDE5),
    background = Color(0xFF111216),
    onBackground = Color(0xFFE8E8EB),
    surface = Color(0xFF1B1D23),
    onSurface = Color(0xFFE8E8EB),
    surfaceVariant = Color(0xFF272C35),
    onSurfaceVariant = Color(0xFFABB6C5),
    surfaceContainerLowest = Color(0xFF13151A),
    surfaceContainerLow = Color(0xFF181A20),
    surfaceContainer = Color(0xFF20232B),
    surfaceContainerHigh = Color(0xFF282C35),
    surfaceContainerHighest = Color(0xFF30353F),
    surfaceTint = Color(0xFF71717A),
    outline = Color(0xFF838C9A),
    outlineVariant = Color(0xFF323842),
    error = Color(0xFFFFB3B6),
    errorContainer = Color(0xFF48292F),
    onErrorContainer = Color(0xFFFAC9CB)
)

private val IslandTypography = Typography(
    headlineSmall = TextStyle(fontSize = 28.sp, lineHeight = 35.sp, fontWeight = FontWeight.SemiBold),
    titleMedium = TextStyle(fontSize = 15.sp, lineHeight = 21.sp, fontWeight = FontWeight.SemiBold),
    bodyLarge = TextStyle(fontSize = 16.sp, lineHeight = 26.sp),
    bodyMedium = TextStyle(fontSize = 14.sp, lineHeight = 21.sp),
    bodySmall = TextStyle(fontSize = 12.sp, lineHeight = 18.sp),
    labelLarge = TextStyle(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium),
    labelMedium = TextStyle(fontSize = 12.sp, lineHeight = 16.sp, fontWeight = FontWeight.SemiBold)
)

internal fun islandColors(dark: Boolean) = if (dark) GraphiteDark else GraphiteLight

@Composable
internal fun IslandTheme(dark: Boolean, content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = islandColors(dark),
        typography = IslandTypography,
        shapes = Shapes(
            extraSmall = RoundedCornerShape(4.dp),
            small = RoundedCornerShape(8.dp),
            medium = RoundedCornerShape(12.dp),
            large = RoundedCornerShape(16.dp),
            extraLarge = RoundedCornerShape(20.dp)
        ),
        content = content
    )
}
