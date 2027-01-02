package com.island.companion

import android.app.Application
import android.content.res.Configuration
import android.graphics.BitmapFactory
import android.graphics.drawable.ColorDrawable
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.StringRes
import androidx.compose.foundation.Image
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.core.view.WindowCompat
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import androidx.lifecycle.viewModelScope
import com.journeyapps.barcodescanner.ScanContract
import com.journeyapps.barcodescanner.ScanOptions
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONException
import java.io.IOException
import java.net.SocketTimeoutException
import javax.net.ssl.SSLException

class MainActivity : ComponentActivity() {
    private val model by lazy { androidx.lifecycle.ViewModelProvider(this)[CompanionModel::class.java] }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val appearance = getSharedPreferences("appearance", MODE_PRIVATE)
        val themeModeKey = "theme_mode"
        val themeKey = "theme_id"
        var palette by mutableStateOf(islandPalette(appearance.getString(themeKey, null)))
        val savedMode = appearance.getString(themeModeKey, null)
        var themeMode by mutableStateOf(
            ThemeMode.entries.firstOrNull { it.name == savedMode } ?: ThemeMode.SYSTEM
        )
        enableEdgeToEdge()
        val systemNightMode = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
        applySystemBarTheme(palette, themeMode.isDark(systemNightMode == Configuration.UI_MODE_NIGHT_YES))
        setContent {
            val dark = themeMode.isDark(isSystemInDarkTheme())
            LaunchedEffect(palette, dark) { applySystemBarTheme(palette, dark) }
            IslandTheme(dark, palette) {
                IslandRoute(model, themeMode, palette.id,
                    onThemeModeChange = { selected ->
                        themeMode = selected
                        appearance.edit().putString(themeModeKey, selected.name).apply()
                    },
                    onThemeChange = { id ->
                        palette = islandPalette(id)
                        appearance.edit().putString(themeKey, palette.id).apply()
                    }
                )
            }
        }
    }

    @Suppress("DEPRECATION")
    private fun applySystemBarTheme(palette: IslandPalette, dark: Boolean) {
        val navigationColor = palette.ink(dark).surface.toArgb()
        window.setBackgroundDrawable(ColorDrawable(navigationColor))
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.isNavigationBarContrastEnforced = false
        }
        // Android 15+ gets the same color from the Compose surface behind its transparent navigation bar.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            window.navigationBarColor = navigationColor
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) window.navigationBarDividerColor = navigationColor
        }
        WindowCompat.getInsetsController(window, window.decorView).apply {
            isAppearanceLightStatusBars = !dark
            isAppearanceLightNavigationBars = !dark
        }
    }
}

class CompanionModel(application: Application) : AndroidViewModel(application) {
    val island = (application as IslandApplication).island
    val local = island.state.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), LocalState())
    private val changes = Channel<suspend () -> Unit>(Channel.UNLIMITED)
    private var syncJob: Job? = null
    private var syncRequested = false
    var failure by mutableStateOf(false)
        private set
    var pairing by mutableStateOf(PairingStatus.IDLE)
        private set

    init {
        viewModelScope.launch {
            for (change in changes) {
                try {
                    change()
                } catch (cancelled: CancellationException) {
                    throw cancelled
                } catch (_: Exception) {
                    failure = true
                }
            }
        }
    }

    fun change(action: suspend IslandRepository.() -> Unit) {
        changes.trySend { island.action() }
    }

    fun clearFailure() { failure = false }

    fun reportFailure() { failure = true }

    fun clearPairing() {
        if (pairing == PairingStatus.WORKING) return
        pairing = PairingStatus.IDLE
    }

    fun pair(invitation: String) {
        if (pairing == PairingStatus.WORKING) return
        pairing = PairingStatus.WORKING
        // Let the previous peer's queued edits reach Room before checking for unsent data.
        changes.trySend {
            try {
                island.pair(invitation.trim())
                pairing = PairingStatus.COMPLETE
                sync()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                pairing = when (error) {
                    is PendingChangesException -> PairingStatus.PENDING_CHANGES
                    is JSONException, is IllegalArgumentException -> PairingStatus.INVALID
                    is SSLException -> PairingStatus.TLS
                    is SocketTimeoutException -> PairingStatus.TIMEOUT
                    is SyncResponse -> when (error.status) {
                        400 -> PairingStatus.INVALID
                        401 -> PairingStatus.EXPIRED
                        403 -> PairingStatus.NETWORK
                        else -> PairingStatus.DESKTOP
                    }
                    is IOException -> PairingStatus.UNREACHABLE
                    else -> PairingStatus.FAILED
                }
            }
        }
    }

    fun sync() {
        syncRequested = true
        if (syncJob?.isActive == true) return
        syncJob = viewModelScope.launch {
            try {
                while (syncRequested) {
                    syncRequested = false
                    if (!island.sync()) island.retryLater()
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: Exception) {
                failure = true
            }
        }
    }

    fun refreshIfIdle() {
        if (pairing != PairingStatus.WORKING && syncJob?.isActive != true &&
            island.status.value != SyncStatus.WORKING && island.status.value != SyncStatus.UNPAIRED
        ) sync()
    }
}

enum class PairingStatus(@param:StringRes val message: Int? = null) {
    IDLE,
    WORKING(R.string.pair_working),
    COMPLETE(R.string.pair_complete),
    PENDING_CHANGES(R.string.pair_changes_pending),
    INVALID(R.string.pair_invalid),
    EXPIRED(R.string.pair_expired),
    NETWORK(R.string.pair_network),
    UNREACHABLE(R.string.pair_unreachable),
    TIMEOUT(R.string.pair_timeout),
    TLS(R.string.pair_tls),
    DESKTOP(R.string.pair_desktop),
    FAILED(R.string.operation_failed)
}

@Composable
private fun IslandRoute(
    model: CompanionModel, themeMode: ThemeMode, themeId: String,
    onThemeModeChange: (ThemeMode) -> Unit, onThemeChange: (String) -> Unit
) {
    val local by model.local.collectAsStateWithLifecycle()
    val sync by model.island.status.collectAsStateWithLifecycle()
    val progress by model.island.progress.collectAsStateWithLifecycle()
    val stage by model.island.stage.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val currentLocal by rememberUpdatedState(local)
    var day by remember { mutableStateOf(local.today()) }
    LaunchedEffect(lifecycle, local.loaded, local.tasks?.optionalString("timeZone")) {
        if (!local.loaded) return@LaunchedEffect
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (isActive) {
                val now = currentLocal.now()
                day = now.toLocalDate().toString()
                if (currentLocal.desktop != null) model.refreshIfIdle()
                val midnight = now.toLocalDate().plusDays(1).atStartOfDay(now.zone)
                delay((midnight.toInstant().toEpochMilli() - System.currentTimeMillis()).coerceIn(1L, 60_000L))
            }
        }
    }
    val rows = remember(local.taskRows, day) {
        local.taskRows.map { row -> if (row.completed) row else row.copy(group = row.activeGroup(day)) }
    }
    val noLink = stringResource(R.string.task_no_link)
    val conflicts = remember(local.taskConflicts, noLink) {
        local.taskConflicts.mapValues { (_, conflict) -> taskConflictLabel(conflict, noLink) }
    }
    val options = remember(local.growth, day) { TaskOptions.from(local.growth, day) }
    val earlier = local.drafts.firstOrNull { it.date != day && it.dirty && !it.pending }

    IslandScreen(
        state = IslandUiState(
            today = day,
            loaded = local.loaded,
            desktopAddress = local.desktop?.address,
            tasksLoaded = local.tasks != null,
            taskOptions = options,
            taskRows = rows,
            taskConflicts = conflicts,
            pendingTaskDeletes = local.pendingTaskDeletes,
            diary = local.drafts.firstOrNull { it.date == day },
            earlierDraft = earlier?.date,
            earlierConflict = earlier?.remote != null,
            lastSyncedAt = local.lastSyncedAt,
            pendingCount = local.pendingCount,
            progress = progress,
            stage = stage,
            sync = sync,
            pairing = model.pairing,
            themeMode = themeMode,
            themeId = themeId,
            operationFailed = model.failure
        ),
        actions = IslandActions(
            setThemeMode = onThemeModeChange,
            setThemeId = onThemeChange,
            sync = model::sync,
            pair = { model.pair(it) },
            clearPairing = model::clearPairing,
            updateAddress = { address -> model.change { updateAddress(address); model.sync() } },
            addTask = { input -> model.change { addTask(input); model.sync() } },
            editTask = { task, input -> model.change { editTask(task, input); model.sync() } },
            changeTask = { task, action -> model.change { changeTask(task, action); model.sync() } },
            acknowledgeTaskConflict = { id -> model.change { clearTaskConflict(id); model.sync() } },
            submitEarlierDraft = { date, append -> model.change { submitEarlierDraft(date, append); model.sync() } },
            persistDiary = { draft, editing -> model.change { persist(draft, editing); if (!editing) model.sync() } },
            resolveDiary = { draft, action -> model.change { resolve(draft, action); model.sync() } },
            dismissFailure = model::clearFailure
        ),
        scanner = { onInvitation ->
            val scan = rememberLauncherForActivityResult(ScanContract()) { result ->
                result.contents?.let(onInvitation)
            }
            val launch: () -> Unit = {
                scan.launch(ScanOptions().setDesiredBarcodeFormats(ScanOptions.QR_CODE)
                    .setPrompt(context.getString(R.string.scan_hint)).setBeepEnabled(false))
            }
            launch
        },
        photoPicker = { onPhoto ->
            val deliverPhoto by rememberUpdatedState(onPhoto)
            val scope = rememberCoroutineScope()
            val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
                if (uri != null) scope.launch {
                    val photo = try {
                        model.island.importPhoto(uri)
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (_: Exception) {
                        model.reportFailure()
                        return@launch
                    }
                    deliverPhoto(photo)
                }
            }
            val launch: () -> Unit = {
                picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
            }
            launch
        },
        photo = { id, modifier -> Photo(id, model.island.store, retryAt = local.cacheRevision, modifier = modifier) },
        growth = { GrowthScreen(local, model.island.store) },
        peer = local.desktop?.token
    )
}

@Composable
internal fun Photo(
    id: String, store: PrivateStore, description: String = stringResource(R.string.photo), retryAt: String? = null,
    modifier: Modifier = Modifier
) {
    var photo by remember(id) { mutableStateOf<android.graphics.Bitmap?>(null) }
    var missing by remember(id) { mutableStateOf(false) }
    LaunchedEffect(id, retryAt) {
        if (photo != null) return@LaunchedEffect
        photo = withContext(Dispatchers.IO) {
            runCatching {
                val bytes = store.readPhoto(id)
                val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
                options.inSampleSize = (maxOf(options.outWidth, options.outHeight) / 720).coerceAtLeast(1)
                options.inJustDecodeBounds = false
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
            }.getOrNull()
        }
        missing = photo == null
    }
    val bitmap = photo
    when {
        bitmap != null -> Image(bitmap.asImageBitmap(), description, modifier.fillMaxWidth().heightIn(max = 260.dp))
        missing -> Text(stringResource(R.string.image_unavailable))
        else -> LinearProgressIndicator(Modifier.fillMaxWidth())
    }
}
