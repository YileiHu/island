package com.island.companion

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp

private data class DiarySegment(val from: Int, val until: Int, val text: String = "", val media: DiaryBlock? = null)

private fun diarySegments(blocks: List<DiaryBlock>): List<DiarySegment> = buildList {
    var start = 0
    blocks.forEachIndexed { index, block ->
        if (block.kind == "markdown") return@forEachIndexed
        add(DiarySegment(start, index, blocks.subList(start, index).joinToString("\n\n") { it.text }))
        add(DiarySegment(index, index + 1, media = block))
        start = index + 1
    }
    add(DiarySegment(start, blocks.size, blocks.subList(start, blocks.size).joinToString("\n\n") { it.text }))
}

/** Read-only counterpart of the desktop journal ribbon. */
@Composable
private fun DiaryBookmark() {
    val colors = MaterialTheme.colorScheme
    Box(
        Modifier.size(width = 26.dp, height = 36.dp).drawWithCache {
            val ribbon = Path().apply {
                moveTo(0f, 0f)
                lineTo(size.width, 0f)
                lineTo(size.width, size.height)
                lineTo(size.width / 2, size.height - 6.dp.toPx())
                lineTo(0f, size.height)
                close()
            }
            onDrawBehind { drawPath(ribbon, colors.primary) }
        },
        contentAlignment = Alignment.TopCenter
    ) {
        Icon(IslandIcons.Star, stringResource(R.string.starred_diary),
            Modifier.padding(top = 7.dp).size(16.dp), tint = colors.onPrimary)
    }
}

@Composable
private fun DiaryDateBar(date: String, starred: Boolean, readingMode: @Composable () -> Unit) {
    val compact = LocalConfiguration.current.screenWidthDp < 360 || LocalDensity.current.fontScale >= 1.3f
    Row(Modifier.fillMaxWidth().islandPaper().padding(horizontal = 16.dp)) {
        Row(
            Modifier.weight(1f).heightIn(min = 48.dp).padding(vertical = 8.dp).semantics(mergeDescendants = true) { heading() },
            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Icon(IslandIcons.CalendarDays, null, Modifier.size(18.dp), tint = LocalInk.current.accent2Text)
            Text(
                if (compact) date else date.replace("-", " · "),
                style = if (compact) MaterialTheme.typography.titleMedium else MaterialTheme.typography.titleLarge,
                color = LocalInk.current.primary
            )
        }
        readingMode()
        if (starred) DiaryBookmark()
    }
}

@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun DiaryPhoto(
    id: String, photo: @Composable (String, Modifier) -> Unit, replace: (() -> Unit)? = null, remove: (() -> Unit)? = null
) {
    var expanded by remember(id) { mutableStateOf(false) }
    var preview by remember(id) { mutableStateOf(false) }
    var confirming by remember(id) { mutableStateOf(false) }
    val view = stringResource(R.string.view_photo)
    Box(Modifier.fillMaxWidth()) {
        val gesture = if (replace != null && remove != null) Modifier.combinedClickable(
            onClickLabel = view, onClick = { preview = true },
            onLongClickLabel = stringResource(R.string.photo_actions), onLongClick = { expanded = true }
        ) else Modifier.clickable(onClickLabel = view) { preview = true }
        Box(
            Modifier.fillMaxWidth().heightIn(min = 48.dp).clip(MaterialTheme.shapes.medium).then(gesture),
            contentAlignment = Alignment.Center
        ) { photo(id, Modifier.heightIn(max = 260.dp)) }
        if (replace != null && remove != null) IslandMenu(expanded, { expanded = false }) {
            IslandMenuItem(view, IslandIcons.Image) {
                expanded = false
                preview = true
            }
            IslandMenuItem(stringResource(R.string.replace_photo), IslandIcons.ImagePlus) {
                expanded = false
                replace()
            }
            IslandMenuItem(stringResource(R.string.remove_photo), IslandIcons.Trash2, danger = true) {
                expanded = false
                confirming = true
            }
        }
    }
    if (confirming && remove != null) IslandDialog(
        onDismissRequest = { confirming = false },
        text = { Text(stringResource(R.string.remove_photo_confirm)) },
        confirmButton = { TextButton(onClick = {
            confirming = false
            remove()
        }) { Text(stringResource(R.string.remove_photo), color = LocalInk.current.danger) } },
        dismissButton = { TextButton(onClick = { confirming = false }) { Text(stringResource(android.R.string.cancel)) } }
    )
    if (preview) IslandPhotoPreview(onDismiss = { preview = false }) { modifier -> photo(id, modifier) }
}

@Composable
private fun rememberDiaryReading(draft: Draft) = rememberReading(draft.blocks to draft.photos) {
    draft.blocks.flatMap { block ->
        block.photo?.let { listOf(MarkdownPhoto(it)) } ?: parseMarkdown(block.text, draft.photos)
    }
}

// A small rendering of IslandHorizon on the blank leaf. It never participates
// in layout or hit testing, and disappears as soon as the user starts writing.
private object DiaryInk {
    val hills = islandPath("M0 80 L55 67 83 51 105 57 149 35 171 44 206 64 218 61 260 72 301 48 313 52 346 37 400 71 V88 H0Z")
    val coast = islandPath("M0 75 L37 69 60 73 94 82 131 88 H0Z M262 88 L280 82 300 80 333 70 358 78 400 74 V88Z")
    val island = islandPath("M66 92 L93 86 103 79 127 76 153 62 168 60 176 57 193 64 207 76 220 78 229 85 260 92Z")
    val tower = islandPath("M169 61 L171 40 H178 L180 61Z M169 38 H180 V40 H169Z M170 32 L174.5 27 179 32Z M171 33 H173 V38 H171Z M176 33 H178 V38 H176Z")
    val ripples = islandPath("M42 96h55 m15 0h92 m60 0h92 M76 103h62 m22 0h25 m100 0h32 M124 111h36 M221 96h37 m-30 6h25 m-31 6h19 m-10 6h14")
}

private fun Modifier.diaryHorizon(ink: Color, sun: Color) = drawWithCache {
    val width = minOf(size.width * .76f, 320.dp.toPx())
    val factor = width / 400f
    val left = (size.width - width) / 2
    val top = size.height - 128f * factor - 32.dp.toPx()
    onDrawBehind {
        if (top < 96.dp.toPx()) return@onDrawBehind
        withTransform({
            translate(left, top)
            scale(factor, factor, pivot = Offset.Zero)
        }) {
            drawCircle(sun, radius = 24f, center = Offset(239f, 53f), alpha = .14f)
            drawPath(DiaryInk.hills, sun, alpha = .06f)
            drawPath(DiaryInk.coast, ink, alpha = .09f)
            drawPath(DiaryInk.island, ink, alpha = .14f)
            drawPath(DiaryInk.tower, ink, alpha = .25f)
            drawPath(DiaryInk.ripples, ink, alpha = .12f, style = Stroke(1.5f))
        }
    }
}

@Composable
internal fun ColumnScope.DiaryScreen(
    state: IslandUiState,
    actions: IslandActions,
    photoPicker: @Composable ((DiaryBlock) -> Unit) -> (() -> Unit),
    photo: @Composable (String, Modifier) -> Unit,
    syncAction: @Composable () -> Unit
) {
    val colors = MaterialTheme.colorScheme
    val date = state.today
    val saved = state.diary?.takeIf { it.date == date } ?: Draft.empty(date)
    var draft by remember(date) { mutableStateOf(saved) }
    var editMode by rememberSaveable(date) { mutableStateOf<Boolean?>(null) }
    val editing = editMode ?: (draft.blocks.isEmpty() || draft.edited && !draft.pending)
    val segments = remember(draft.blocks) { diarySegments(draft.blocks) }
    val focus = LocalFocusManager.current
    var selectedSection by rememberSaveable(date) { mutableIntStateOf(-1) }
    var selectedOffset by rememberSaveable(date) { mutableIntStateOf(0) }
    // Keep active IME composition in memory only. Save just the cursor, never a diary in the Bundle.
    var input by remember(date) { mutableStateOf(TextFieldValue()) }
    var focusTarget by remember(date) { mutableIntStateOf(-1) }
    var insertionSection by rememberSaveable(date) { mutableIntStateOf(-1) }
    var insertionOffset by rememberSaveable(date) { mutableIntStateOf(0) }
    var pickingDate by rememberSaveable { mutableStateOf<String?>(null) }
    var replacing by rememberSaveable(date) { mutableStateOf<String?>(null) }
    val activeDate by rememberUpdatedState(date)
    var pickingRevision by rememberSaveable { mutableStateOf<String?>(null) }
    var pickingVault by rememberSaveable { mutableStateOf<String?>(null) }
    var selectionChanged by remember { mutableStateOf(false) }
    // Ignore stale Room echoes while typing, including a response to a previous
    // submission. Reconcile the latest clean snapshot or an explicit conflict.
    LaunchedEffect(saved) {
        if (!draft.dirty || draft.pending && (!saved.dirty || saved.remote != null)) {
            draft = saved
            input = TextFieldValue()
        } else if (saved.remote != null && !draft.appendOnly) {
            draft = draft.copy(remote = saved.remote, pending = false)
        }
    }
    fun edit(blocks: List<DiaryBlock>) {
        draft = draft.copy(blocks = blocks, edited = true, pending = false)
        actions.persistDiary(draft, true)
    }
    fun editorValue(index: Int): TextFieldValue {
        val text = segments[index].text
        if (index != selectedSection) return TextFieldValue(text, TextRange(text.length))
        if (input.text == text) return input
        return TextFieldValue(text, TextRange(selectedOffset.coerceIn(0, text.length)))
    }
    fun changeText(index: Int, next: TextFieldValue) {
        val section = segments[index]
        input = next
        selectedSection = index
        selectedOffset = next.selection.end
        if (next.text == section.text) return
        val updated = draft.blocks.toMutableList()
        val source = updated.getOrNull(section.from)?.takeIf { section.from < section.until }?.source
        updated.subList(section.from, section.until).clear()
        updated.add(section.from, DiaryBlock("markdown", text = next.text, source = source))
        edit(updated)
    }
    val picker = photoPicker pick@{ picked ->
        // Browsing photos can cross midnight or a sync refresh.
        if (pickingDate != date || activeDate != date || pickingRevision != draft.revision || pickingVault != draft.vault) {
            selectionChanged = true
            return@pick
        }
        pickingDate = null
        val section = diarySegments(draft.blocks).getOrNull(insertionSection)
        val updated = draft.blocks.toMutableList()
        if (replacing != null) {
            if (section == null || section.media?.photo != replacing) {
                selectionChanged = true
                return@pick
            }
            updated[section.from] = picked
            replacing = null
        } else if (section == null || section.media != null) {
            updated.add(picked)
        } else {
            val offset = insertionOffset.coerceIn(0, section.text.length)
            val source = draft.blocks.getOrNull(section.from)?.takeIf { section.from < section.until }?.source
            val before = section.text.substring(0, offset)
            val after = section.text.substring(offset)
            updated.subList(section.from, section.until).clear()
            updated.addAll(section.from, buildList {
                if (before.isNotEmpty()) add(DiaryBlock("markdown", text = before, source = source))
                add(picked)
                if (after.isNotEmpty()) add(DiaryBlock("markdown", text = after, source = source.takeIf { before.isEmpty() }))
            })
            selectedSection = insertionSection + 2
            selectedOffset = 0
            input = TextFieldValue()
        }
        edit(updated)
    }
    fun choosePhoto(section: Int, replace: String? = null) {
        focus.clearFocus()
        pickingDate = date
        pickingRevision = draft.revision
        pickingVault = draft.vault
        replacing = replace
        insertionSection = section
        insertionOffset = selectedOffset
        picker()
    }
    if (selectionChanged) IslandDialog(
        onDismissRequest = { selectionChanged = false },
        text = { Text(stringResource(R.string.photo_target_changed)) },
        confirmButton = { TextButton(onClick = { selectionChanged = false }) {
            Text(stringResource(android.R.string.ok))
        } }
    )
    IslandHeader(stringResource(R.string.diary)) {
        syncAction()
        if (editing) IconButton(onClick = { choosePhoto(selectedSection) }) {
            Icon(IslandIcons.ImagePlus, stringResource(R.string.insert_photo), Modifier.size(20.dp))
        }
        IconButton(
            onClick = {
                focus.clearFocus()
                val captured = draft
                editMode = false
                draft = draft.copy(pending = true)
                actions.persistDiary(captured, false)
            },
            enabled = draft.edited && !draft.pending && draft.remote == null,
            colors = IconButtonDefaults.iconButtonColors(contentColor = colors.primary)
        ) {
            Icon(IslandIcons.Check, stringResource(R.string.diary_done), Modifier.size(20.dp))
        }
    }
    DiaryDateBar(date, starred = saved.starred) {
        TextButton(onClick = {
            focus.clearFocus()
            input = input.copy(composition = null)
            editMode = !editing
        }) { Text(stringResource(if (editing) R.string.md_preview else R.string.md_edit)) }
    }
    val remote = draft.remote
    val status = when {
        remote != null -> R.string.conflict
        draft.pending -> R.string.pending
        draft.edited -> R.string.diary_saved_locally
        else -> null
    }
    val list = key(date, editing) { rememberLazyListState() }
    val firstSection = 1 + (if (status != null) 1 else 0) + (if (remote != null) 1 else 0)
    LaunchedEffect(focusTarget, editing) {
        if (editing && focusTarget >= 0 && list.layoutInfo.visibleItemsInfo.none { it.index == firstSection + focusTarget }) {
            list.scrollToItem(firstSection + focusTarget)
        }
    }
    val blank = segments.size == 1 && segments.first().text.isEmpty() && status == null &&
        saved.name.isNullOrBlank() && WindowInsets.ime.getBottom(LocalDensity.current) == 0
    val reading = if (editing) emptyList() else rememberDiaryReading(draft)
    val desktop = if (remote == null) emptyList() else rememberDiaryReading(remote)
    // Restore the list only once its actual block count is known.
    if (reading == null || desktop == null) {
        Box(Modifier.weight(1f).fillMaxWidth().islandPaper(), contentAlignment = Alignment.Center) {
            CircularProgressIndicator()
        }
        return
    }
    LazyColumn(
        Modifier.weight(1f).fillMaxWidth().islandPaper()
            .then(if (blank) Modifier.diaryHorizon(colors.primary, colors.tertiary) else Modifier),
        state = list,
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 24.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        item {
            saved.name?.takeIf { it.isNotBlank() && it != date }?.let { title ->
                Text(title, Modifier.padding(bottom = 10.dp).semantics { heading() },
                    color = colors.onSurface, style = MaterialTheme.typography.headlineSmall)
            }
            IslandRule()
        }
        if (status != null) item {
            if (remote != null) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Icon(IslandIcons.TriangleAlert, null, Modifier.size(16.dp), tint = colors.error)
                    Text(stringResource(status), style = MaterialTheme.typography.labelLarge, color = colors.error)
                }
            } else {
                Text(stringResource(status), style = MaterialTheme.typography.labelMedium, color = colors.onSurfaceVariant)
            }
        }
        if (remote != null) {
            item {
                var confirm by remember { mutableStateOf(false) }
                Surface(
                    Modifier.fillMaxWidth(),
                    shape = MaterialTheme.shapes.medium, color = colors.surface,
                    border = BorderStroke(1.dp, colors.error.copy(alpha = .4f))
                ) {
                    Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(stringResource(R.string.conflict_help), style = MaterialTheme.typography.titleMedium)
                        IslandMarkdown(desktop) { DiaryPhoto(it, photo) }
                        TextButton(onClick = { confirm = true }) { Text(stringResource(R.string.use_desktop)) }
                        TextButton(onClick = {
                            focus.clearFocus()
                            actions.resolveDiary(draft, Resolution.MERGE)
                            draft = draft.appendTo(remote)
                            editMode = false
                        }) { Text(stringResource(R.string.append_local)) }
                    }
                }
                if (confirm) IslandDialog(onDismissRequest = { confirm = false },
                    text = { Text(stringResource(R.string.confirm_desktop)) },
                    confirmButton = { IslandButton(onClick = {
                        focus.clearFocus()
                        actions.resolveDiary(draft, Resolution.DESKTOP)
                        draft = remote
                        editMode = false
                        confirm = false
                    }) { Text(stringResource(R.string.use_desktop)) } },
                    dismissButton = { TextButton(onClick = { confirm = false }) {
                        Text(stringResource(android.R.string.cancel))
                    } })
            }
        }
        if (!editing) {
            if (reading.isEmpty()) {
                item { Text(stringResource(R.string.md_empty), color = colors.onSurfaceVariant) }
            }
            itemsIndexed(reading, key = { i, _ -> "$date-reading-$i" }) { _, block ->
                IslandMarkdown(listOf(block)) { DiaryPhoto(it, photo) }
            }
        } else items(segments.size, key = { index -> "$date-section-$index" }) { index ->
            val section = segments[index]
            val id = section.media?.photo
            if (id != null) {
                DiaryPhoto(id, photo, replace = { choosePhoto(index, id) }, remove = {
                    focus.clearFocus()
                    selectedSection = -1
                    selectedOffset = 0
                    input = TextFieldValue()
                    edit(draft.blocks.toMutableList().apply { removeAt(section.from) })
                })
            } else {
                val current = editorValue(index)
                val label = stringResource(R.string.text)
                val requester = remember { FocusRequester() }
                LaunchedEffect(focusTarget) {
                    if (focusTarget == index) {
                        requester.requestFocus()
                        focusTarget = -1
                    }
                }
                BasicTextField(
                    value = current, onValueChange = { next -> changeText(index, next) },
                    modifier = Modifier.fillMaxWidth().focusRequester(requester)
                        .onFocusChanged {
                            if (it.isFocused && selectedSection != index) {
                                input = current
                                selectedSection = index
                                selectedOffset = current.selection.end
                            }
                        }
                        .semantics { contentDescription = label },
                    minLines = if (segments.size == 1) 7 else 1,
                    textStyle = MaterialTheme.typography.bodyLarge.copy(color = colors.onSurface),
                    cursorBrush = SolidColor(colors.primary),
                    decorationBox = { inner ->
                        Box(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
                            if (current.text.isEmpty() && (segments.size == 1 || selectedSection == index)) Text(
                                stringResource(R.string.diary_placeholder), color = colors.onSurfaceVariant,
                                style = MaterialTheme.typography.bodyLarge
                            )
                            inner()
                        }
                    }
                )
            }
        }
    }
    if (editing) DiaryToolbar { apply ->
        val index = selectedSection.takeIf { it in segments.indices && segments[it].media == null } ?: segments.lastIndex
        changeText(index, apply(editorValue(index)))
        focusTarget = index
    }
}
