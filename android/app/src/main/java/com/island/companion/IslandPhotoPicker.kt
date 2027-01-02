package com.island.companion

import android.Manifest.permission
import android.content.ContentResolver
import android.content.ContentUris
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.provider.MediaStore.Images
import android.provider.Settings
import android.util.Size
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.compose.LifecycleResumeEffect
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext

private val photoPermissions = when {
    Build.VERSION.SDK_INT >= 34 -> arrayOf(permission.READ_MEDIA_IMAGES, permission.READ_MEDIA_VISUAL_USER_SELECTED)
    Build.VERSION.SDK_INT >= 33 -> arrayOf(permission.READ_MEDIA_IMAGES)
    else -> arrayOf(permission.READ_EXTERNAL_STORAGE)
}

private enum class PhotoAccess { NONE, LIMITED, FULL }

private fun Context.photoAccess(): PhotoAccess = when {
    checkSelfPermission(photoPermissions.first()) == PackageManager.PERMISSION_GRANTED -> PhotoAccess.FULL
    Build.VERSION.SDK_INT >= 34 && checkSelfPermission(permission.READ_MEDIA_VISUAL_USER_SELECTED) ==
        PackageManager.PERMISSION_GRANTED -> PhotoAccess.LIMITED
    else -> PhotoAccess.NONE
}

private data class DevicePhoto(val id: Long, val name: String) {
    val uri: Uri get() = ContentUris.withAppendedId(Images.Media.EXTERNAL_CONTENT_URI, id)
}

private class PhotoLibrary {
    val all = mutableListOf<DevicePhoto>()
    val albums = linkedMapOf<String, MutableList<DevicePhoto>>()
}

private suspend fun ContentResolver.readAlbums() = withContext(Dispatchers.IO) {
    val library = PhotoLibrary()
    val columns = arrayOf(Images.Media._ID, Images.Media.DISPLAY_NAME, Images.Media.BUCKET_DISPLAY_NAME)
    val order = "${Images.Media.DATE_ADDED} DESC, ${Images.Media._ID} DESC"
    checkNotNull(query(Images.Media.EXTERNAL_CONTENT_URI, columns, null, null, order)).use { cursor ->
        while (cursor.moveToNext()) {
            ensureActive()
            val photo = DevicePhoto(cursor.getLong(0), cursor.getString(1) ?: cursor.getLong(0).toString())
            library.all.add(photo)
            val album = cursor.getString(2)
            if (!album.isNullOrBlank()) library.albums.getOrPut(album) { mutableListOf() }.add(photo)
        }
    }
    library
}

// Keep the single-image system picker available even when the user declines library access.
@Composable
internal fun rememberIslandPhotoPicker(
    importPhoto: suspend (Uri) -> DiaryBlock, onPhoto: (DiaryBlock) -> Unit
): () -> Unit {
    var open by rememberSaveable { mutableStateOf(false) }
    val deliver by rememberUpdatedState(onPhoto)
    if (open) {
        var importing by rememberSaveable { mutableStateOf<Uri?>(null) }
        var failed by remember { mutableStateOf(false) }
        val system = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
            importing = uri
        }
        val close = { open = false }
        LaunchedEffect(importing) {
            val uri = importing ?: return@LaunchedEffect
            val block = try {
                importPhoto(uri)
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                importing = null
                failed = true
                return@LaunchedEffect
            }
            if (!open) return@LaunchedEffect
            close()
            deliver(block)
        }
        Dialog(onDismissRequest = close, properties = DialogProperties(usePlatformDefaultWidth = false)) {
            PhotoBrowser(
                busy = importing != null, close = close, choose = { importing = it },
                systemPicker = {
                    system.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                }
            )
            if (failed) IslandDialog(
                onDismissRequest = { failed = false },
                text = { Text(stringResource(R.string.photo_import_failed)) },
                confirmButton = { TextButton(onClick = { failed = false }) { Text(stringResource(android.R.string.ok)) } }
            )
        }
    }
    return { open = true }
}

@Composable
private fun PhotoBrowser(busy: Boolean, close: () -> Unit, choose: (Uri) -> Unit, systemPicker: () -> Unit) {
    val context = LocalContext.current
    var access by remember { mutableStateOf(context.photoAccess()) }
    var denied by remember { mutableStateOf(false) }
    var revision by remember { mutableIntStateOf(0) }
    // Preserve the album, selection ID and grid position across the system picker, never the query results.
    val gridState = rememberSaveableStateHolder()
    val permissionRequest = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        access = context.photoAccess()
        denied = access == PhotoAccess.NONE
        revision++
    }
    val authorize = { permissionRequest.launch(photoPermissions) }
    // The accessible subset may change while Android owns the screen, even for the same permission.
    var foreground by remember { mutableStateOf(false) }
    LifecycleResumeEffect(Unit) {
        access = context.photoAccess()
        foreground = true
        revision++
        onPauseOrDispose { foreground = false }
    }
    Column(Modifier.fillMaxSize().background(LocalInk.current.base).safeDrawingPadding()
        .wrapContentWidth().widthIn(max = 800.dp).fillMaxWidth()) {
        IslandHeader(stringResource(R.string.photo_picker),
            subtitle = if (access == PhotoAccess.LIMITED) stringResource(R.string.photo_limited) else null,
            leading = {
                IconButton(onClick = close) {
                    Icon(IslandIcons.ArrowBack, stringResource(android.R.string.cancel), Modifier.size(20.dp))
                }
            }) {
            if (access != PhotoAccess.NONE) {
                TextButton(onClick = systemPicker, enabled = !busy) { Text(stringResource(R.string.photo_system)) }
            }
        }
        when {
            busy -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
            !foreground -> Unit
            access == PhotoAccess.NONE -> {
                IslandEmptyState(IslandIcons.Images,
                    stringResource(if (denied) R.string.photo_denied else R.string.photo_permission),
                    Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
                    if (denied) {
                        IslandButton(onClick = {
                            context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                                Uri.fromParts("package", context.packageName, null)))
                        }) { Text(stringResource(R.string.photo_settings)) }
                    } else {
                        IslandButton(onClick = authorize) { Text(stringResource(R.string.photo_allow)) }
                    }
                    TextButton(onClick = systemPicker) { Text(stringResource(R.string.photo_system)) }
                }
            }
            else -> {
                var library by remember(revision) { mutableStateOf<PhotoLibrary?>(null) }
                var failed by remember(revision) { mutableStateOf(false) }
                LaunchedEffect(revision) {
                    try {
                        library = context.contentResolver.readAlbums()
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (_: Exception) {
                        failed = true
                    }
                }
                val photos = library
                when {
                    failed -> IslandEmptyState(IslandIcons.Images, stringResource(R.string.photo_load_failed),
                        Modifier.fillMaxSize().verticalScroll(rememberScrollState())) {
                        IslandButton(onClick = { revision++ }) { Text(stringResource(R.string.retry_sync)) }
                    }
                    photos == null -> LinearProgressIndicator(Modifier.fillMaxWidth())
                    else -> gridState.SaveableStateProvider("photos") {
                        PhotoGrid(photos, if (access == PhotoAccess.LIMITED) authorize else null, choose)
                    }
                }
            }
        }
    }
}

@Composable
private fun ColumnScope.PhotoGrid(library: PhotoLibrary, manage: (() -> Unit)?, choose: (Uri) -> Unit) {
    val ink = LocalInk.current
    var requestedAlbum by rememberSaveable { mutableStateOf<String?>(null) }
    val album = requestedAlbum?.takeIf { it in library.albums }
    var expanded by remember { mutableStateOf(false) }
    val photos = album?.let(library.albums::get) ?: library.all
    val all = stringResource(R.string.photo_all)
    Row(Modifier.fillMaxWidth().padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.weight(1f)) {
            TextButton(onClick = { expanded = true }, enabled = library.albums.isNotEmpty()) {
                Text(album ?: all, Modifier.weight(1f, fill = false), maxLines = 1, overflow = TextOverflow.Ellipsis)
                Icon(IslandIcons.ChevronDown, null, Modifier.padding(start = 6.dp).size(16.dp).islandDisclosure(expanded))
            }
            IslandMenu(expanded, { expanded = false }, Modifier.selectableGroup()) {
                for (name in listOf(null) + library.albums.keys) {
                    IslandMenuItem(name ?: all, checked = album == name) {
                        requestedAlbum = name
                        expanded = false
                    }
                }
            }
        }
        if (manage != null) TextButton(onClick = manage) { Text(stringResource(R.string.photo_manage)) }
    }
    if (photos.isEmpty()) {
        IslandEmptyState(IslandIcons.Images, stringResource(R.string.photo_empty), Modifier.fillMaxSize())
        return
    }
    var selectedId by rememberSaveable(album) { mutableStateOf<Long?>(null) }
    // A previously selected ID may no longer be accessible after a permission change.
    val choice = remember(photos, selectedId) { selectedId?.let { id -> photos.find { it.id == id } } }
    var preview by remember { mutableStateOf(false) }
    val shape = MaterialTheme.shapes.small
    val gap = Arrangement.spacedBy(6.dp)
    key(album) {
        LazyVerticalGrid(GridCells.Adaptive(92.dp), Modifier.weight(1f).selectableGroup(),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 6.dp),
            horizontalArrangement = gap, verticalArrangement = gap) {
            items(photos, key = { it.id }) { photo ->
                val checked = photo == choice
                Box(Modifier.aspectRatio(1f).clip(shape).background(ink.hover)
                    .selectable(selected = checked, role = Role.RadioButton) { selectedId = photo.id }
                    .then(if (checked) Modifier.border(3.dp, ink.primaryText, shape) else Modifier),
                    contentAlignment = Alignment.Center) {
                    DeviceImage(photo, Modifier.fillMaxSize())
                    if (checked) Icon(IslandIcons.Check, null,
                        Modifier.align(Alignment.TopEnd).padding(6.dp).size(24.dp)
                            .background(ink.primaryText, CircleShape).padding(4.dp), tint = ink.surface)
                }
            }
        }
    }
    Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
        TextButton(modifier = Modifier.weight(1f, fill = false), enabled = choice != null, onClick = { preview = true }) {
            Text(stringResource(R.string.view_photo))
        }
        IslandButton(modifier = Modifier.weight(1f, fill = false), enabled = choice != null,
            onClick = { if (choice != null) choose(choice.uri) }) {
            Text(stringResource(R.string.photo_use))
        }
    }
    if (preview && choice != null) IslandPhotoPreview(onDismiss = { preview = false }) { modifier ->
        DeviceImage(choice, modifier, preview = true)
    }
}

// Bound concurrent decodes during a fling. Only the confirmed image goes through importPhoto.
private val thumbnailSlots = Semaphore(3)

@Suppress("DEPRECATION")
@Composable
private fun DeviceImage(photo: DevicePhoto, modifier: Modifier, preview: Boolean = false) {
    val resolver = LocalContext.current.contentResolver
    var bitmap by remember(photo, preview) { mutableStateOf<Bitmap?>(null) }
    var unavailable by remember(photo, preview) { mutableStateOf(false) }
    LaunchedEffect(photo, preview) {
        bitmap = withContext(Dispatchers.IO) {
            thumbnailSlots.withPermit {
                try {
                    if (Build.VERSION.SDK_INT >= 29) {
                        val edge = if (preview) 1440 else 320
                        resolver.loadThumbnail(photo.uri, Size(edge, edge), null)
                    } else {
                        Images.Thumbnails.getThumbnail(resolver, photo.id, Images.Thumbnails.MINI_KIND, null)
                    }
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (_: Exception) {
                    null
                }
            }
        }
        unavailable = bitmap == null
    }
    val image = bitmap
    val imageModifier = modifier.islandImage(image != null)
    if (image != null) Image(image.asImageBitmap(), photo.name, imageModifier,
        contentScale = if (preview) ContentScale.Fit else ContentScale.Crop)
    else if (unavailable) Icon(IslandIcons.Image, stringResource(R.string.photo_import_failed), tint = LocalInk.current.muted)
    else if (preview) CircularProgressIndicator()
}
