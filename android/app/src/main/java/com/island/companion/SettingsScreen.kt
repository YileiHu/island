package com.island.companion

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp

@Composable
internal fun SettingsScreen(
    state: IslandUiState,
    actions: IslandActions,
    invitation: String,
    onInvitationChange: (String) -> Unit,
    scan: () -> Unit
) {
    val desktopAddress = state.desktopAddress
    var address by remember(desktopAddress) { mutableStateOf(desktopAddress.orEmpty()) }
    val colors = MaterialTheme.colorScheme
    val cardColors = CardDefaults.cardColors(containerColor = colors.surface)
    val focus = LocalFocusManager.current
    val pairing = state.pairing == PairingStatus.WORKING
    val syncing = state.sync == SyncStatus.WORKING
    val status = if (desktopAddress == null) R.string.not_paired else when (state.sync) {
        SyncStatus.IDLE -> R.string.ready
        SyncStatus.WORKING -> R.string.syncing
        SyncStatus.DONE -> if (state.datesWaitingForDesktopUpdate) R.string.task_schedule_update_pc else R.string.synced
        SyncStatus.WAITING -> R.string.waiting
        SyncStatus.LOCKED -> R.string.locked
        SyncStatus.CONFLICT -> R.string.conflict
        SyncStatus.TASK_CONFLICT -> R.string.task_conflict
        SyncStatus.UNPAIRED -> R.string.revoked
        SyncStatus.FAILED -> R.string.sync_error
    }

    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = PaddingValues(20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(stringResource(R.string.appearance), style = MaterialTheme.typography.titleMedium)
                ThemeModeSelector(state.themeMode, actions.setThemeMode)
            }
        }
        item {
            Card(Modifier.fillMaxWidth(), colors = cardColors) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(stringResource(R.string.connection), style = MaterialTheme.typography.titleMedium)
                    Text(stringResource(status), color = colors.onSurfaceVariant)
                    if (desktopAddress != null) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            OutlinedTextField(
                                value = address,
                                onValueChange = { address = it },
                                modifier = Modifier.weight(1f),
                                enabled = !pairing,
                                singleLine = true,
                                label = { Text(stringResource(R.string.desktop_address)) }
                            )
                            TextButton(
                                enabled = !pairing && address.isNotBlank() && address.trim() != desktopAddress,
                                onClick = {
                                    focus.clearFocus()
                                    actions.updateAddress(address.trim())
                                }
                            ) { Text(stringResource(R.string.save)) }
                        }
                        FilledTonalButton(onClick = actions.sync, enabled = !pairing && !syncing) {
                            Text(stringResource(R.string.sync_now))
                        }
                    }
                }
            }
        }
        item {
            Card(Modifier.fillMaxWidth(), colors = cardColors) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(stringResource(R.string.pair_pc), style = MaterialTheme.typography.titleMedium)
                    Text(stringResource(R.string.pair_help), color = colors.onSurfaceVariant)
                    FilledTonalButton(onClick = {
                        focus.clearFocus()
                        scan()
                    }, enabled = !pairing) {
                        Text(stringResource(R.string.scan))
                    }
                    OutlinedTextField(
                        value = invitation,
                        onValueChange = onInvitationChange,
                        modifier = Modifier.fillMaxWidth(),
                        enabled = !pairing,
                        maxLines = 3,
                        label = { Text(stringResource(R.string.invitation)) }
                    )
                    state.pairing.message?.let { message ->
                        val color = if (pairing || state.pairing == PairingStatus.COMPLETE) {
                            colors.onSurfaceVariant
                        } else {
                            colors.error
                        }
                        Text(stringResource(message), color = color)
                    }
                    Button(
                        onClick = {
                            focus.clearFocus()
                            actions.pair(invitation)
                        },
                        enabled = !pairing && invitation.isNotBlank(),
                        modifier = Modifier.align(Alignment.End)
                    ) { Text(stringResource(R.string.pair)) }
                }
            }
        }
    }
}

@Composable
private fun ThemeModeSelector(selected: ThemeMode, onSelect: (ThemeMode) -> Unit) {
    val themeLabel = stringResource(R.string.theme_mode)
    val palette = MaterialTheme.colorScheme
    val colors = SegmentedButtonDefaults.colors(
        activeContainerColor = palette.primaryContainer,
        activeContentColor = palette.onPrimaryContainer,
        activeBorderColor = palette.primary,
        inactiveContainerColor = palette.surface,
        inactiveContentColor = palette.onSurfaceVariant,
        inactiveBorderColor = palette.outlineVariant
    )
    SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth().semantics { contentDescription = themeLabel }) {
        ThemeMode.entries.forEachIndexed { index, mode ->
            SegmentedButton(
                selected = mode == selected,
                onClick = { onSelect(mode) },
                shape = SegmentedButtonDefaults.itemShape(index, ThemeMode.entries.size),
                colors = colors,
                icon = {},
                label = { Text(stringResource(mode.label), textAlign = TextAlign.Center) }
            )
        }
    }
}
