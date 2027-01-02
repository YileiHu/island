package com.island.companion

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import org.json.JSONObject

internal enum class IslandPage(val title: Int, val icon: ImageVector) {
    TASKS(R.string.tasks, IslandIcons.ListTodo),
    DIARY(R.string.diary, IslandIcons.NotebookPen),
    GROWTH(R.string.title_growth, IslandIcons.Sprout),
    SETTINGS(R.string.settings, IslandIcons.Settings)
}

internal data class IslandUiState(
    val today: String,
    val loaded: Boolean = true,
    val desktopAddress: String? = null,
    val tasksLoaded: Boolean = false,
    val taskOptions: TaskOptions = TaskOptions(),
    val taskRows: List<TaskRow> = emptyList(),
    val growth: JSONObject? = null,
    val taskConflicts: Map<String, String> = emptyMap(),
    val pendingTaskDeletes: Int = 0,
    val diary: Draft? = null,
    val earlierDraft: String? = null,
    val earlierConflict: Boolean = false,
    val lastSyncedAt: Long? = null,
    val pendingCount: Int = 0,
    val progress: Pair<Int, Int>? = null,
    val stage: SyncStage = SyncStage.CONNECT,
    val sync: SyncStatus = SyncStatus.IDLE,
    val pairing: PairingStatus = PairingStatus.IDLE,
    val themeMode: ThemeMode = ThemeMode.SYSTEM,
    val themeId: String = DEFAULT_THEME_ID,
    val operationFailed: Boolean = false
)

internal data class IslandActions(
    val setThemeMode: (ThemeMode) -> Unit = {},
    val setThemeId: (String) -> Unit = {},
    val sync: () -> Unit = {},
    val pair: (String) -> Unit = {},
    val clearPairing: () -> Unit = {},
    val updateAddress: (String) -> Unit = {},
    val addTask: (TaskInput) -> Unit = {},
    val editTask: (TaskRow, TaskInput) -> Unit = { _, _ -> },
    val changeTask: (TaskRow, TaskAction) -> Unit = { _, _ -> },
    val acknowledgeTaskConflict: (String) -> Unit = {},
    val submitEarlierDraft: (String, Boolean) -> Unit = { _, _ -> },
    val persistDiary: (Draft, Boolean) -> Unit = { _, _ -> },
    val resolveDiary: (Draft, Resolution) -> Unit = { _, _ -> },
    val dismissFailure: () -> Unit = {}
)

@Composable
internal fun IslandScreen(
    state: IslandUiState,
    actions: IslandActions = IslandActions(),
    initialPage: IslandPage = IslandPage.TASKS,
    scanner: @Composable ((String) -> Unit) -> (() -> Unit) = { {} },
    photoPicker: @Composable ((DiaryBlock) -> Unit) -> (() -> Unit) = { {} },
    photo: @Composable (String, Modifier) -> Unit = { _, _ -> },
    growthPhoto: GrowthPhoto,
    peer: String? = null
) {
    var page by rememberSaveable { mutableStateOf(initialPage) }
    var changelogOpen by rememberSaveable { mutableStateOf(false) }
    val pageState = key(peer) { rememberSaveableStateHolder() }
    var diaryPath by rememberSaveable(peer, stateSaver = visitSaver) { mutableStateOf(emptyList<Visit>()) }
    fun navigate(target: IslandPage) {
        if (diaryPath.isNotEmpty() && target != IslandPage.GROWTH) {
            pageState.removeState("diary-reference")
            diaryPath = emptyList()
        }
        page = target
    }
    // Pairing and sync shortcuts always lead to the connection controls.
    val openSettings = {
        changelogOpen = false
        navigate(IslandPage.SETTINGS)
    }
    val syncAction: @Composable () -> Unit = {
        SyncAction(state, actions, openSettings)
    }
    var invitation by remember { mutableStateOf("") }
    val scan = scanner { payload ->
        invitation = payload
        openSettings()
        actions.pair(payload)
    }
    LaunchedEffect(state.pairing) {
        if (state.pairing == PairingStatus.COMPLETE) invitation = ""
    }

    val colors = MaterialTheme.colorScheme
    val showingLog = page == IslandPage.SETTINGS && changelogOpen
    val writing = (page == IslandPage.DIARY || page == IslandPage.SETTINGS) &&
        WindowInsets.ime.getBottom(LocalDensity.current) > 0
    Scaffold(
        modifier = Modifier.fillMaxSize().background(colors.surfaceContainerLowest).imePadding(),
        containerColor = colors.background,
        bottomBar = {
            if (!writing) IslandNavigation(page, enabled = state.pairing != PairingStatus.WORKING) { navigate(it) }
        }
    ) { padding ->
        Column(Modifier.fillMaxSize().padding(padding).consumeWindowInsets(padding)
            .wrapContentWidth(Alignment.CenterHorizontally).widthIn(max = 800.dp).fillMaxWidth()
            .islandPageChange(page to showingLog, depth = if (showingLog) 1 else 0)) {
            if (!state.loaded) {
                IslandHeader(stringResource(page.title))
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(Modifier.size(26.dp), strokeWidth = 2.dp)
                }
            } else {
                val catalog = if (page == IslandPage.DIARY || page == IslandPage.GROWTH) {
                    key(peer) { rememberGrowthCatalog(state) }
                } else null
                val pageKey = if (page == IslandPage.GROWTH && diaryPath.isNotEmpty()) "diary-reference" else page.name
                pageState.SaveableStateProvider(pageKey) {
                    when (page) {
                        IslandPage.TASKS -> TaskScreen(state, actions, syncAction)
                        IslandPage.DIARY -> MarkdownTargets(catalog, { record ->
                            diaryPath = listOf(Visit(record.section, record.id))
                            navigate(IslandPage.GROWTH)
                        }) { DiaryScreen(state, actions, photoPicker, photo, syncAction) }
                        IslandPage.GROWTH -> GrowthScreen(state, catalog, syncAction, growthPhoto, diaryPath) {
                            navigate(IslandPage.DIARY)
                        }
                        IslandPage.SETTINGS -> SettingsScreen(
                            state = state,
                            actions = actions,
                            invitation = invitation,
                            onInvitationChange = {
                                invitation = it
                                actions.clearPairing()
                            },
                            scan = scan,
                            changelogOpen = changelogOpen,
                            onChangelogChange = { changelogOpen = it }
                        )
                    }
                }
            }
        }
    }
    if (state.operationFailed) {
        IslandDialog(
            onDismissRequest = actions.dismissFailure,
            text = { Text(stringResource(R.string.operation_failed)) },
            confirmButton = {
                TextButton(onClick = actions.dismissFailure) { Text(stringResource(android.R.string.ok)) }
            }
        )
    }
}
