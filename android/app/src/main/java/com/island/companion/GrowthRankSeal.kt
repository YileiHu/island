package com.island.companion

import android.content.res.AssetManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.util.LruCache
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Spacer
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asAndroidPath
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.core.graphics.ColorUtils
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONObject
import kotlin.math.roundToInt

// Keep only the finished seals. The five full-resolution desktop sheets stay out of composition.
private const val SealPixels = 384
private val seals = LruCache<Pair<String, Int>, ImageBitmap>(7)
// A long season archive can request several tiers at once. Only decode one pair of sheets at a time.
private val sealLock = Mutex()

@Composable
internal fun GrowthRankSeal(tier: String, modifier: Modifier) {
    val assets = LocalContext.current.assets
    val shadow = LocalInk.current.overlay.toArgb()
    val id = tier.lowercase() to shadow
    key(id) {
        val image = if (LocalInspectionMode.current) {
            remember { renderSeal(assets, id.first, shadow) }
        } else {
            val loaded by produceState(seals.get(id)) {
                if (value == null) value = withContext(Dispatchers.Default) {
                    sealLock.withLock {
                        seals.get(id) ?: renderSeal(assets, id.first, shadow).also { seals.put(id, it) }
                    }
                }
            }
            loaded
        }
        val face = modifier.islandImage(image != null)
        if (image == null) Spacer(modifier) else Image(image, contentDescription = null, face)
    }
}

private fun sourceRect(viewBox: String): Rect {
    val (x, y, width, height) = viewBox.split(' ').map(String::toInt)
    return Rect(x, y, x + width, y + height)
}

private fun AssetManager.sheet(name: String) =
    open("seals/$name").use { requireNotNull(BitmapFactory.decodeStream(it)) }

// Map desktop source pixels to the 100 × 100 viewBox. The path is in source coordinates.
private fun Canvas.crop(sheet: Bitmap, from: Rect, to: RectF, paint: Paint, cut: String? = null) {
    save()
    translate(to.left, to.top)
    scale(to.width() / from.width(), to.height() / from.height())
    translate(-from.left.toFloat(), -from.top.toFloat())
    if (cut != null) clipPath(islandPath(cut).asAndroidPath())
    drawBitmap(sheet, from, from, paint)
    restore()
}

private fun Canvas.contactShadow(x: Float, y: Float, rx: Float, ry: Float, ink: Int) {
    save()
    translate(x, y)
    scale(rx, ry)
    drawCircle(0f, 0f, 1f, Paint(Paint.ANTI_ALIAS_FLAG).apply {
        shader = RadialGradient(0f, 0f, 1f, ink, ColorUtils.setAlphaComponent(ink, 0), Shader.TileMode.CLAMP)
        alpha = 200
    })
    restore()
}

// Match the SVG filters in straight sRGB. Clamp brightness BEFORE overlay so a bright
// bevel cannot overflow a colour channel. Keep the original silhouette, including soft edges.
private fun stoneBase(original: Bitmap, source: Rect, sheet: Bitmap, material: Rect, paint: Paint): Bitmap {
    val w = source.width()
    val h = source.height()
    val base = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
    Canvas(base).drawBitmap(sheet, material, Rect(0, 0, w, h), paint)
    val texture = IntArray(w * h)
    val stone = IntArray(w * h)
    base.getPixels(texture, 0, w, 0, 0, w, h)
    original.getPixels(stone, 0, w, source.left, source.top, w, h)
    for (i in stone.indices) {
        val pixel = stone[i]
        val alpha = Color.alpha(pixel)
        if (alpha == 0) continue
        val luma = .2126f * Color.red(pixel) + .7152f * Color.green(pixel) + .0722f * Color.blue(pixel)
        val gray = (luma * 1.5f / 255f).coerceIn(0f, 1f)
        val pigment = texture[i]
        val amount = Color.alpha(pigment) / 255f
        fun overlay(channel: Int): Int {
            val mixed = if (gray <= .5f) 2f * gray * channel else 255f - 2f * (1f - gray) * (255 - channel)
            return (mixed * amount + gray * 255f * (1f - amount)).roundToInt().coerceIn(0, 255)
        }
        stone[i] = Color.argb(alpha, overlay(Color.red(pigment)), overlay(Color.green(pigment)), overlay(Color.blue(pigment)))
    }
    base.setPixels(stone, 0, w, 0, 0, w, h)
    return base
}

private fun renderSeal(assets: AssetManager, tier: String, shadow: Int): ImageBitmap {
    val layout = assets.open("seals/rank-seals.json").bufferedReader().use { JSONObject(it.readText()) }
    val artwork = layout.getJSONObject("artwork")
    val spec = artwork.optJSONObject(tier) ?: artwork.getJSONObject("bronze")
    val base = layout.getJSONObject("plinth")
    val source = Rect().apply {
        left = base.getInt("x")
        top = base.getInt("y")
        right = left + base.getInt("width")
        bottom = top + base.getInt("height")
    }
    val dest = RectF(19.625f, 63.625f, 80.375f, 92.875f)
    val original = assets.sheet("rank-seals.png")
    val name = spec.getString("sheet")
    val sheet = if (name == "rank-seals.png") original else assets.sheet(name)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    val seal = Bitmap.createBitmap(SealPixels, SealPixels, Bitmap.Config.ARGB_8888)
    val scale = SealPixels / 100f
    with(Canvas(seal)) {
        scale(scale, scale)
        val stone = stoneBase(original, source, sheet, sourceRect(spec.getString("material")), paint)
        drawBitmap(stone, null, dest, paint)
        stone.recycle()
        crop(original, source, dest, paint, layout.getString("gilding"))
        contactShadow(50f, 69.2f, 24f, 2.8f, shadow)
        val half = spec.getInt("width") / 2f
        crop(sheet, sourceRect(spec.getString("viewBox")), RectF(50f - half, 6.5f, 50f + half, 70.5f),
            paint, spec.getString("cut"))
    }
    if (sheet !== original) sheet.recycle()
    original.recycle()

    val result = Bitmap.createBitmap(SealPixels, SealPixels, Bitmap.Config.ARGB_8888)
    with(Canvas(result)) {
        contactShadow(50f * scale, 91f * scale, 40f * scale, 8f * scale, shadow)
        paint.setShadowLayer(3.5f * scale, 2f * scale, 2.5f * scale, ColorUtils.setAlphaComponent(shadow, 140))
        drawBitmap(seal, 0f, 0f, paint)
    }
    seal.recycle()
    return result.asImageBitmap()
}
