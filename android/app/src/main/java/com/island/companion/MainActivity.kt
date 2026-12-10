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
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import com.journeyapps.barcodescanner.ScanContract
import com.journeyapps.barcodescanner.ScanOptions
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.stateIn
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
        val savedMode = appearance.getString(themeModeKey, null)
        var themeMode by mutableStateOf(
            ThemeMode.entries.firstOrNull { it.name == savedMode } ?: ThemeMode.SYSTEM
        )
        enableEdgeToEdge()
        val systemNightMode = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
        applySystemBarTheme(themeMode.isDark(systemNightMode == Configuration.UI_MODE_NIGHT_YES))
        setContent {
            val dark = themeMode.isDark(isSystemInDarkTheme())
            LaunchedEffect(dark) { applySystemBarTheme(dark) }
            IslandTheme(dark) {
                IslandRoute(model, themeMode) { selected ->
                    themeMode = selected
                    appearance.edit().putString(themeModeKey, selected.name).apply()
                }
            }
        }
    }

    @Suppress("DEPRECATION")
    private fun applySystemBarTheme(dark: Boolean) {
        val navigationColor = islandColors(dark).surfaceContainerLowest.toArgb()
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

    override fun onStart() {
        super.onStart()
        model.sync()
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
        if (pairing != PairingStatus.WORKING) pairing = PairingStatus.IDLE
    }

    fun pair(invitation: String) {
        if (pairing == PairingStatus.WORKING) return
        pairing = PairingStatus.WORKING
        viewModelScope.launch {
            try {
                island.pair(invitation.trim())
                pairing = PairingStatus.COMPLETE
                sync()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (error: Exception) {
                pairing = when (error) {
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
}

enum class PairingStatus(@param:StringRes val message: Int? = null) {
    IDLE,
    WORKING(R.string.pair_working),
    COMPLETE(R.string.pair_complete),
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
private fun IslandRoute(model: CompanionModel, themeMode: ThemeMode, onThemeModeChange: (ThemeMode) -> Unit) {
    val local by model.local.collectAsStateWithLifecycle()
    val sync by model.island.status.collectAsStateWithLifecycle()
    val context = LocalContext.current

    IslandScreen(
        state = IslandUiState(
            today = local.today(),
            loaded = local.loaded,
            desktopAddress = local.desktop?.address,
            taskEditing = local.tasks?.optBoolean("taskEditing"),
            taskScheduling = local.tasks?.optBoolean("taskScheduling"),
            taskRows = local.taskRows,
            taskConflicts = local.taskConflicts.mapValues { (_, conflict) -> taskConflictLabel(conflict) },
            pendingTaskDeletes = local.pendingTaskDeletes,
            drafts = local.drafts,
            sync = sync,
            pairing = model.pairing,
            themeMode = themeMode,
            operationFailed = model.failure
        ),
        actions = IslandActions(
            setThemeMode = onThemeModeChange,
            sync = model::sync,
            pair = model::pair,
            clearPairing = model::clearPairing,
            updateAddress = { address -> model.change { updateAddress(address); model.sync() } },
            addTask = { title, scheduledDate -> model.change { addTask(title, scheduledDate); model.sync() } },
            changeTask = { task, action, title -> model.change { changeTask(task, action, title); model.sync() } },
            acknowledgeTaskConflict = { id -> model.change { clearTaskConflict(id) } },
            persistDiary = { draft, editing -> model.change { persist(draft, editing); if (!editing) model.sync() } },
            resolveDiary = { draft, action -> model.change { resolve(draft, action); if (action == Resolution.MERGE) model.sync() } },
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
                    onPhoto(photo)
                }
            }
            val launch: () -> Unit = {
                picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
            }
            launch
        },
        photo = { id -> Photo(id, model) }
    )
}

@Composable
private fun Photo(id: String, model: CompanionModel) {
    val photo by produceState<android.graphics.Bitmap?>(null, id) {
        value = withContext(Dispatchers.IO) {
            runCatching {
                val bytes = model.island.store.readPhoto(id)
                val options = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
                options.inSampleSize = (maxOf(options.outWidth, options.outHeight) / 720).coerceAtLeast(1)
                options.inJustDecodeBounds = false
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
            }.getOrNull()
        }
    }
    photo?.let { Image(it.asImageBitmap(), stringResource(R.string.photo), Modifier.fillMaxWidth().heightIn(max = 260.dp)) }
        ?: Text(stringResource(R.string.photo))
}
