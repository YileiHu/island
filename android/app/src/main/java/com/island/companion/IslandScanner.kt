package com.island.companion

import android.Manifest
import android.graphics.Rect
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathFillType
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.compose.LifecycleResumeEffect
import com.google.zxing.BarcodeFormat
import com.journeyapps.barcodescanner.BarcodeView
import com.journeyapps.barcodescanner.CameraPreview
import com.journeyapps.barcodescanner.DefaultDecoderFactory

/** The system owns the permission prompt. Island owns the viewfinder, navigation and errors. */
@Composable
internal fun rememberIslandScanner(onInvitation: (String) -> Unit): () -> Unit {
    var scanning by rememberSaveable { mutableStateOf(false) }
    var error by remember { mutableStateOf<Int?>(null) }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) scanning = true else error = R.string.scan_permission
    }
    if (scanning) {
        val close = { scanning = false }
        Dialog(onDismissRequest = close, properties = DialogProperties(usePlatformDefaultWidth = false)) {
            Column(Modifier.fillMaxSize().background(LocalInk.current.base).safeDrawingPadding()) {
                IslandHeader(stringResource(R.string.scan), leading = {
                    IconButton(onClick = close) {
                        Icon(IslandIcons.ArrowBack, stringResource(R.string.scan_cancel), Modifier.size(20.dp))
                    }
                })
                Column(
                    Modifier.fillMaxSize().padding(16.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(16.dp, Alignment.CenterVertically)
                ) {
                    Box(Modifier.weight(1f, fill = false).sizeIn(maxWidth = 520.dp, maxHeight = 520.dp)
                        .aspectRatio(1f).clip(MaterialTheme.shapes.medium).background(LocalInk.current.overlay)) {
                        IslandCamera(
                            onRead = { text ->
                                if (scanning) {
                                    close()
                                    onInvitation(text)
                                }
                            },
                            onError = {
                                if (scanning) {
                                    close()
                                    error = R.string.scan_unavailable
                                }
                            }
                        )
                    }
                    IslandRule(Modifier.widthIn(max = 240.dp))
                    Text(stringResource(R.string.scan_hint), style = MaterialTheme.typography.bodyMedium,
                        color = LocalInk.current.secondary, textAlign = TextAlign.Center)
                }
            }
        }
    }
    error?.let { message ->
        IslandDialog(
            onDismissRequest = { error = null },
            title = { Text(stringResource(R.string.scan)) },
            text = { Text(stringResource(message)) },
            confirmButton = {
                IslandButton(onClick = { error = null }) { Text(stringResource(android.R.string.ok)) }
            }
        )
    }
    return { permission.launch(Manifest.permission.CAMERA) }
}

@Composable
private fun BoxScope.IslandCamera(onRead: (String) -> Unit, onError: () -> Unit) {
    val context = LocalContext.current
    val read by rememberUpdatedState(onRead)
    val failed by rememberUpdatedState(onError)
    var frame by remember { mutableStateOf<Rect?>(null) }
    val camera = remember(context) {
        BarcodeView(context).apply {
            keepScreenOn = true
            // TextureView lets the preview follow the same rounded clip as the overlay.
            setUseTextureView(true)
            decoderFactory = DefaultDecoderFactory(listOf(BarcodeFormat.QR_CODE))
            addStateListener(object : CameraPreview.StateListener {
                override fun previewSized() { frame = framingRect?.let(::Rect) }
                override fun previewStarted() = Unit
                override fun previewStopped() { frame = null }
                override fun cameraClosed() = Unit
                override fun cameraError(error: Exception) = failed()
            })
        }
    }
    AndroidView(factory = { camera }, modifier = Modifier.matchParentSize())
    LifecycleResumeEffect(camera) {
        camera.decodeSingle { read(it.text) }
        camera.resume()
        onPauseOrDispose {
            camera.stopDecoding()
            camera.pause()
        }
    }
    // Follow the actual decoder crop, including changes to the preview after rotation.
    val ink = LocalInk.current
    val accent = LocalPalette.current.accent
    val radius = LocalPalette.current.radius.control
    Canvas(Modifier.matchParentSize()) {
        val area = frame ?: return@Canvas
        val corner = CornerRadius(radius.toPx())
        val bounds = androidx.compose.ui.geometry.Rect(area.left.toFloat(), area.top.toFloat(),
            area.right.toFloat(), area.bottom.toFloat())
        val mask = Path().apply {
            fillType = PathFillType.EvenOdd
            addRect(androidx.compose.ui.geometry.Rect(Offset.Zero, size))
            addRoundRect(RoundRect(bounds, corner))
        }
        drawPath(mask, ink.overlay.copy(alpha = .66f))
        drawRoundRect(ink.elevated, bounds.topLeft, bounds.size, corner, style = Stroke(2.dp.toPx()))
        drawLine(accent, bounds.centerLeft, bounds.centerRight, 2.dp.toPx())
    }
}
