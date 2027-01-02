package com.island.companion

import android.animation.Animator
import android.animation.AnimatorListenerAdapter
import android.animation.TimeInterpolator
import android.animation.ValueAnimator
import android.os.SystemClock
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.core.splashscreen.SplashScreen

// Same timing and easing as src/styles/motion.css. Compose applies Android's animator scale.
private val easeOut = CubicBezierEasing(.2f, .72f, .24f, 1f)
private val easeInOut = CubicBezierEasing(.42f, .04f, .24f, 1f)

internal fun <T> islandFeedback(pressed: Boolean = false) = tween<T>(if (pressed) 90 else 140, easing = easeOut)
internal fun <T> islandMovement() = tween<T>(200, easing = easeInOut)

// Use the system launch window once. A slow local read falls through to the normal loading UI.
internal fun SplashScreen.revealIsland(ready: () -> Boolean) {
    if (!ValueAnimator.areAnimatorsEnabled()) return
    val deadline = SystemClock.uptimeMillis() + 320L
    setKeepOnScreenCondition { SystemClock.uptimeMillis() < deadline && !ready() }
    setOnExitAnimationListener { splash ->
        val icon = splash.iconView
        val lift = 10f * icon.resources.displayMetrics.density
        ValueAnimator.ofFloat(0f, 1f).apply {
            duration = 320L
            interpolator = TimeInterpolator { easeInOut.transform(it) }
            addUpdateListener { animation ->
                val progress = animation.animatedFraction
                icon.translationY = -lift * progress
                icon.scaleX = 1f - .06f * progress
                icon.scaleY = icon.scaleX
                splash.view.alpha = 1f - progress
            }
            addListener(object : AnimatorListenerAdapter() {
                override fun onAnimationEnd(animation: Animator) = splash.remove()
            })
            start()
        }
    }
}

@Composable
internal fun islandProgress(value: Float) = animateFloatAsState(
    value.coerceIn(0f, 1f), tween(320, easing = easeOut), label = "progress"
)

@Composable
internal fun Modifier.islandDisclosure(expanded: Boolean): Modifier {
    val angle = animateFloatAsState(if (expanded) 180f else 0f, islandFeedback(), label = "disclosure")
    return graphicsLayer { rotationZ = angle.value }
}

@Composable
internal fun Modifier.islandCheck(checked: Boolean): Modifier {
    val amount = animateFloatAsState(if (checked) 1f else 0f, islandFeedback(!checked), label = "checkmark")
    return graphicsLayer {
        alpha = amount.value
        scaleX = .7f + .3f * amount.value
        scaleY = scaleX
    }
}

@Composable
internal fun Modifier.islandImage(loaded: Boolean): Modifier {
    val visible = animateFloatAsState(if (loaded) 1f else 0f, islandFeedback(), label = "image ready")
    return graphicsLayer { alpha = visible.value }
}

// Only animate the incoming page. Retaining the previous composition would keep its
// back handler, editable fields and private content alive during a fast second navigation.
@Composable
internal fun Modifier.islandPageChange(destination: Any, depth: Int = 0): Modifier {
    var lastDepth by remember { mutableIntStateOf(-1) }
    val from = remember(destination) { lastDepth }
    val remaining = remember(destination) { Animatable(if (from < 0) 0f else 1f) }
    LaunchedEffect(destination) {
        lastDepth = depth
        if (from >= 0) remaining.animateTo(0f, tween(200, easing = easeOut))
    }
    val direction = depth.compareTo(from) * if (LocalLayoutDirection.current == LayoutDirection.Rtl) -1 else 1
    return graphicsLayer {
        alpha = 1f - .32f * remaining.value
        translationX = direction * 16.dp.toPx() * remaining.value
    }
}
