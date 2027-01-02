package com.island.companion

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun SettingsScreen(
    state: IslandUiState,
    actions: IslandActions,
    invitation: String,
    onInvitationChange: (String) -> Unit,
    scan: () -> Unit,
    changelogOpen: Boolean,
    onChangelogChange: (Boolean) -> Unit
) {
    val desktopAddress = state.desktopAddress
    var address by remember(desktopAddress) { mutableStateOf(desktopAddress.orEmpty()) }
    var editing by rememberSaveable(desktopAddress) { mutableStateOf(false) }
    var showPairing by rememberSaveable { mutableStateOf(false) }
    val colors = MaterialTheme.colorScheme
    val focus = LocalFocusManager.current
    val pairing = state.pairing == PairingStatus.WORKING
    val section = Modifier.fillMaxWidth().padding(horizontal = 16.dp)
    val list = rememberLazyListState()

    if (changelogOpen) {
        ChangelogScreen { onChangelogChange(false) }
        return
    }
    IslandHeader(stringResource(R.string.settings)) {
        val label = stringResource(R.string.changelog_title)
        val compact = LocalConfiguration.current.screenWidthDp < 280 * LocalDensity.current.fontScale
        TextButton(enabled = !pairing, onClick = {
            focus.clearFocus()
            onChangelogChange(true)
        }) {
            Icon(IslandIcons.History, contentDescription = if (compact) label else null, modifier = Modifier.size(18.dp))
            if (!compact) {
                Spacer(Modifier.width(6.dp))
                Text(label)
            }
        }
    }
    LazyColumn(
        Modifier.fillMaxSize(),
        state = list,
        contentPadding = PaddingValues(bottom = 24.dp)
    ) {
        if (desktopAddress != null) item(key = "connection") {
            IslandSectionHeading(stringResource(R.string.connection), modifier = section)
            IslandPaper(section) {
                Column(Modifier.animateContentSize(islandMovement()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    SyncSummary(state, actions)
                    if (editing) {
                        IslandField(
                            value = address,
                            onValueChange = { address = it },
                            modifier = Modifier.fillMaxWidth(),
                            enabled = !pairing,
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Ascii),
                            label = stringResource(R.string.desktop_address)
                        )
                    }
                    FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        TextButton(enabled = !pairing, onClick = {
                            focus.clearFocus()
                            address = desktopAddress
                            editing = !editing
                        }) {
                            Text(if (editing) stringResource(android.R.string.cancel)
                                else stringResource(R.string.change_address, desktopAddress))
                        }
                        if (editing) {
                            TextButton(
                                enabled = !pairing && address.isNotBlank() && address.trim() != desktopAddress,
                                onClick = {
                                    focus.clearFocus()
                                    actions.updateAddress(address.trim())
                                }
                            ) { Text(stringResource(R.string.save)) }
                        }
                        if (!state.needsPairing) SyncNowButton(state, actions.sync)
                    }
                    Text(stringResource(R.string.sync_help), style = MaterialTheme.typography.bodySmall,
                        color = colors.onSurfaceVariant)
                }
            }
        }
        val pairingInProgress = state.pairing != PairingStatus.IDLE && state.pairing != PairingStatus.COMPLETE
        if (state.needsPairing || showPairing || pairingInProgress || invitation.isNotBlank()) item(key = "pair") {
            IslandSectionHeading(stringResource(R.string.pair_pc), modifier = section)
            IslandPaper(section) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (desktopAddress == null) SyncSummary(state, actions)
                    Text(stringResource(R.string.pair_help), style = MaterialTheme.typography.bodyMedium,
                        color = colors.onSurfaceVariant)
                    IslandButton(modifier = Modifier.fillMaxWidth(), onClick = {
                        focus.clearFocus()
                        scan()
                    }, enabled = !pairing) {
                        Icon(IslandIcons.ScanLine, contentDescription = null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(8.dp))
                        Text(stringResource(R.string.scan))
                    }
                    IslandField(
                        value = invitation,
                        onValueChange = onInvitationChange,
                        modifier = Modifier.fillMaxWidth(),
                        enabled = !pairing,
                        maxLines = 3,
                        label = stringResource(R.string.invitation)
                    )
                    state.pairing.message?.takeIf { state.pairing != PairingStatus.COMPLETE }?.let { message ->
                        val color = if (pairing) {
                            colors.onSurfaceVariant
                        } else {
                            colors.error
                        }
                        Text(stringResource(message), color = color)
                    }
                    FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                        if (!state.needsPairing) TextButton(onClick = {
                            showPairing = false
                            onInvitationChange("")
                        }, enabled = !pairing) { Text(stringResource(android.R.string.cancel)) }
                        TextButton(
                            onClick = {
                                focus.clearFocus()
                                actions.pair(invitation)
                            },
                            enabled = !pairing && invitation.isNotBlank()
                        ) { Text(stringResource(R.string.pair)) }
                    }
                }
            }
        } else item(key = "pair-again") {
            FlowRow(section, horizontalArrangement = Arrangement.End) {
                if (state.pairing == PairingStatus.COMPLETE) {
                    Text(stringResource(R.string.pair_complete), Modifier.align(Alignment.CenterVertically),
                        style = MaterialTheme.typography.bodyMedium, color = colors.primary)
                }
                TextButton(onClick = { showPairing = true }) { Text(stringResource(R.string.pair_again)) }
            }
        }
        item(key = "appearance") {
            IslandSectionHeading(stringResource(R.string.appearance), modifier = section)
            IslandFilterRow(
                listOf(ThemeMode.LIGHT, ThemeMode.SYSTEM, ThemeMode.DARK),
                state.themeMode, stringResource(R.string.color_mode), { stringResource(it.label) }, actions.setThemeMode
            )
            ThemeGrid(
                selected = state.themeId,
                dark = state.themeMode.isDark(isSystemInDarkTheme()),
                onSelect = actions.setThemeId,
                modifier = section.padding(top = 8.dp)
            )
        }
    }
}

@Composable
private fun ThemeGrid(selected: String, dark: Boolean, onSelect: (String) -> Unit, modifier: Modifier) {
    val label = stringResource(R.string.theme_mode)
    val chinese = LocalConfiguration.current.locales[0].language == "zh"
    val gap = Arrangement.spacedBy(8.dp)
    val minWidth = 128.dp * LocalDensity.current.fontScale.coerceAtLeast(1f)
    BoxWithConstraints(modifier.selectableGroup().semantics { contentDescription = label }) {
        val columns = when {
            maxWidth >= minWidth * 4 + 24.dp -> 4
            maxWidth >= minWidth * 2 + 8.dp -> 2
            else -> 1
        }
        Column(verticalArrangement = gap) {
            islandThemes.chunked(columns).forEach { group ->
                Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = gap) {
                    for (theme in group) {
                        ThemeSwatch(
                            theme = theme, sample = if (dark) theme.dark else theme.light,
                            label = if (chinese) theme.name else theme.nameEn, active = theme.id == selected,
                            onSelect = { onSelect(theme.id) }, modifier = Modifier.weight(1f).fillMaxHeight()
                        )
                    }
                    repeat(columns - group.size) { Spacer(Modifier.weight(1f)) }
                }
            }
        }
    }
}

@Composable
private fun ThemeSwatch(
    theme: IslandPalette, sample: IslandColors, label: String, active: Boolean,
    onSelect: () -> Unit, modifier: Modifier
) {
    val shape = MaterialTheme.shapes.small
    val edge by animateColorAsState(if (active) sample.primaryText else sample.strong,
        islandFeedback(), label = "theme selection")
    Row(
        modifier.heightIn(min = 48.dp).clip(shape).background(sample.surface).border(1.dp, edge, shape)
            .selectable(active, role = Role.RadioButton, onClick = onSelect)
            .padding(horizontal = 8.dp, vertical = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically
    ) {
        // Keep the desktop lens split visible even when the selected mark is drawn.
        Box(Modifier.size(32.dp)) {
            val sheen = remember(theme) {
                Brush.linearGradient(listOf(
                    theme.light.elevated.copy(alpha = .35f),
                    theme.light.elevated.copy(alpha = .02f),
                    theme.dark.base.copy(alpha = .22f)
                ))
            }
            Box(Modifier.matchParentSize().background(sample.base, CircleShape)
                .border(1.dp, sample.strong, CircleShape).padding(3.dp).clip(CircleShape).background(theme.accent)) {
                Spacer(Modifier.align(Alignment.CenterEnd).fillMaxHeight().fillMaxWidth(.25f).background(theme.accent2))
                Spacer(Modifier.matchParentSize().background(sheen))
            }
            Icon(
                IslandIcons.Check, contentDescription = null, tint = sample.surface,
                modifier = Modifier.align(Alignment.BottomEnd).size(16.dp).islandCheck(active)
                    .background(sample.primaryText, CircleShape)
                    .border(1.dp, sample.surface, CircleShape).padding(2.dp)
            )
        }
        Text(label, style = MaterialTheme.typography.labelLarge, color = if (active) sample.primaryText else sample.primary)
    }
}
