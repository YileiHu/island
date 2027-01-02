package com.island.companion

import androidx.compose.foundation.gestures.rememberTransformableState
import androidx.compose.foundation.gestures.transformable
import androidx.compose.foundation.layout.*
import androidx.compose.material3.FilledTonalIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties

@Composable
internal fun IslandPhotoPreview(onDismiss: () -> Unit, photo: @Composable (Modifier) -> Unit) {
    Dialog(onDismissRequest = onDismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        var scale by remember { mutableFloatStateOf(1f) }
        var offset by remember { mutableStateOf(Offset.Zero) }
        var bounds by remember { mutableStateOf(IntSize.Zero) }
        val transform = rememberTransformableState { zoom, pan, _ ->
            scale = (scale * zoom).coerceIn(1f, 4f)
            val limit = (scale - 1f) / 2f
            offset = Offset(
                (offset.x + pan.x).coerceIn(-bounds.width * limit, bounds.width * limit),
                (offset.y + pan.y).coerceIn(-bounds.height * limit, bounds.height * limit)
            )
        }
        Surface(Modifier.fillMaxSize(), color = LocalInk.current.base) {
            Box(Modifier.fillMaxSize().safeDrawingPadding().clipToBounds(), contentAlignment = Alignment.Center) {
                photo(Modifier.fillMaxSize().onSizeChanged { bounds = it }.transformable(transform)
                    .graphicsLayer {
                        scaleX = scale
                        scaleY = scale
                        translationX = offset.x
                        translationY = offset.y
                    })
                FilledTonalIconButton(onClick = onDismiss,
                    modifier = Modifier.align(Alignment.TopEnd).padding(12.dp)) {
                    Icon(IslandIcons.X, stringResource(R.string.close_preview))
                }
            }
        }
    }
}
