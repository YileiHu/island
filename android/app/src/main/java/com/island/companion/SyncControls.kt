package com.island.companion

import androidx.compose.animation.Crossfade
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp

private val IslandUiState.syncMessage: Int
    get() = if (desktopAddress == null) R.string.not_paired else when (sync) {
        SyncStatus.IDLE -> R.string.ready
        SyncStatus.WORKING -> when (stage) {
            SyncStage.CONNECT -> R.string.sync_connect
            SyncStage.UPLOAD -> R.string.sync_upload
            SyncStage.GROWTH -> R.string.sync_growth
            SyncStage.DIARY -> R.string.sync_diary
            SyncStage.IMAGES -> R.string.sync_images
        }
        SyncStatus.DONE -> when {
            earlierDraft != null -> R.string.diary_unsent
            pendingCount > 0 -> R.string.pending
            else -> R.string.synced
        }
        SyncStatus.WAITING -> R.string.waiting
        SyncStatus.LOCKED -> R.string.locked
        SyncStatus.CONFLICT -> R.string.conflict
        SyncStatus.TASK_CONFLICT -> R.string.task_conflict
        SyncStatus.UNPAIRED -> R.string.revoked
        SyncStatus.MEDIA_MISSING -> R.string.sync_media_missing
        SyncStatus.IDENTITY -> R.string.sync_identity
        SyncStatus.TOO_LARGE -> R.string.sync_too_large
        SyncStatus.DIARY_IMAGE -> R.string.diary_image_error
        SyncStatus.STORAGE -> R.string.sync_storage
        SyncStatus.FAILED -> R.string.sync_error
    }

internal val IslandUiState.needsPairing: Boolean
    get() = desktopAddress == null || sync == SyncStatus.UNPAIRED

private val IslandUiState.needsAttention: Boolean
    get() = sync != SyncStatus.WORKING && (earlierDraft != null || sync != SyncStatus.IDLE && sync != SyncStatus.DONE)

private val IslandUiState.syncIcon
    get() = when {
        sync == SyncStatus.LOCKED -> IslandIcons.Lock
        needsAttention -> IslandIcons.TriangleAlert
        desktopAddress == null -> IslandIcons.Info
        else -> IslandIcons.RefreshCw
    }

@Composable
internal fun SyncAction(state: IslandUiState, actions: IslandActions, settings: () -> Unit) {
    var show by remember { mutableStateOf(false) }
    val colors = MaterialTheme.colorScheme
    val label = stringResource(R.string.sync_status_description, stringResource(state.syncMessage))
    IconButton(onClick = { show = true }, modifier = Modifier.semantics { contentDescription = label }) {
        BadgedBox(badge = {
            if (state.pendingCount > 0) Badge(containerColor = colors.primary, contentColor = colors.onPrimary) {
                Text(if (state.pendingCount > 99) stringResource(R.string.pending_many) else state.pendingCount.toString())
            }
        }) {
            Crossfade(if (state.sync == SyncStatus.WORKING) null else state.syncIcon,
                animationSpec = islandFeedback(), label = "sync status") { icon ->
                if (icon == null) CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.dp)
                else Icon(icon, contentDescription = null, modifier = Modifier.size(20.dp),
                    tint = if (state.needsAttention) colors.error else colors.onSurfaceVariant)
            }
        }
    }
    if (show) {
        fun openSettings() {
            show = false
            settings()
        }
        IslandDialog(
            onDismissRequest = { show = false },
            title = { Text(stringResource(R.string.connection)) },
            text = { Column(Modifier.verticalScroll(rememberScrollState())) { SyncSummary(state, actions) } },
            confirmButton = {
                if (state.needsPairing) TextButton(onClick = ::openSettings) { Text(stringResource(R.string.pair_pc)) }
                else SyncNowButton(state, actions.sync)
            },
            dismissButton = {
                if (!state.needsPairing) TextButton(onClick = ::openSettings) { Text(stringResource(R.string.settings)) }
                else TextButton(onClick = { show = false }) { Text(stringResource(android.R.string.cancel)) }
            }
        )
    }
}

@Composable
internal fun SyncSummary(state: IslandUiState, actions: IslandActions) {
    val colors = MaterialTheme.colorScheme
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        val complete = state.desktopAddress != null && state.sync == SyncStatus.DONE &&
            state.pendingCount == 0 && state.earlierDraft == null
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Icon(if (complete) IslandIcons.Check else state.syncIcon, contentDescription = null,
                modifier = Modifier.size(20.dp), tint = if (state.needsAttention) colors.error else colors.primary)
            Text(stringResource(state.syncMessage), style = MaterialTheme.typography.labelLarge,
                color = if (state.needsAttention) colors.error else colors.onSurface)
        }
        if (state.sync == SyncStatus.WORKING) {
            val counts = state.progress?.takeIf { it.second > 0 }
            if (counts == null) {
                LinearProgressIndicator(Modifier.fillMaxWidth())
            } else {
                val progress = key(state.stage, counts.second) { islandProgress(counts.first.toFloat() / counts.second) }
                LinearProgressIndicator(progress = { progress.value }, modifier = Modifier.fillMaxWidth())
                Text(stringResource(R.string.sync_progress, counts.first, counts.second),
                    style = MaterialTheme.typography.labelMedium, color = colors.primary)
            }
        }
        if (state.desktopAddress != null) {
            val last = state.lastSyncedAt?.let { stringResource(R.string.last_synced, localTimestamp(it)) }
                ?: stringResource(R.string.never_synced)
            Text(last, style = MaterialTheme.typography.bodySmall, color = colors.onSurfaceVariant)
        }
        if (state.pendingCount > 0) IslandBadge(stringResource(R.string.pending_changes, state.pendingCount))
        state.earlierDraft?.let { date ->
            val conflict = state.earlierConflict
            var confirm by remember(date, conflict) { mutableStateOf(false) }
            val label = stringResource(if (conflict) R.string.append_local else R.string.submit_draft)
            val message = stringResource(if (conflict) R.string.earlier_conflict else R.string.earlier_draft, date)
            Text(message, style = MaterialTheme.typography.bodySmall, color = colors.onSurfaceVariant)
            if (!state.needsPairing) {
                TextButton(enabled = state.sync != SyncStatus.WORKING, onClick = { confirm = true }) { Text(label) }
                if (confirm) IslandDialog(
                    onDismissRequest = { confirm = false },
                    title = { Text(label) },
                    text = { Text(message) },
                    confirmButton = { IslandButton(onClick = {
                        confirm = false
                        actions.submitEarlierDraft(date, conflict)
                    }) { Text(label) } },
                    dismissButton = { TextButton(onClick = { confirm = false }) {
                        Text(stringResource(android.R.string.cancel))
                    } }
                )
            }
        }
    }
}

@Composable
internal fun SyncNowButton(state: IslandUiState, sync: () -> Unit) {
    IslandButton(onClick = sync, enabled = state.sync != SyncStatus.WORKING && state.pairing != PairingStatus.WORKING) {
        Text(stringResource(if (state.needsAttention) R.string.retry_sync else R.string.sync_now))
    }
}
