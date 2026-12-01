---
name: ui-settings-i18n
description: >-
  Prism UI preferences and language — use when adding a setting, settings
  section, i18n string, keyboard shortcut, theme, or shared UI control.
whenToUse: >-
  "add a setting", "settings page", "add translation", "new shortcut",
  "new theme", "use semantic colors"
user-invocable: true
---

# UI、设置与 i18n

不适用：数据层 / IPC / 编辑器 / 白板内部。

先查 `docs/reference/ui-inventory.md`、`docs/guides/ui-kit.md` 的相关节，再 `grep` 现有调用点；步骤细节见 `docs/guides/recipes.md`。

## A. 新增设置项

1. `src/shared/settings.ts`：`AppSettings` 字段、`DEFAULT_SETTINGS`、`SETTING_META`（kind / 范围 / 选项）；JSON 值加 `JSON_NORMALIZERS` + `normalizeXxx`。
2. 消费方用 `useSettings().values.xxx`，写用 `set("xxx", value)`。例外：`growth_diary_vault` 必须走 `diary:set-vault`，不要直接 `set`。
3. UI 放 `components/settings/<Section>.tsx`：行 `SettingRow`、块 `SettingBlock`、分区标题 `SectionHeader`。
4. 文案 `i18n/zh.ts` + `en.ts` 双份。
5. `npm run docs` 更新 `docs/reference/settings.md`。

## B. 新增设置分区

1. `src/lib/settingsNavigation.ts`：`SettingsCategory`、`SETTINGS_CATEGORIES`、`prism:open-settings` helper。
2. `src/components/Settings.tsx`：导航项 + 渲染分支；其他模块用 `openSettingsCategory()` 跳转。
3. 新建 `components/settings/<Name>Section.tsx`；设置项按 A 注册。
4. 手测分类切换、`localStorage` 记忆、重置。

## C. 新增文案

1. `i18n/zh.ts` 加 key（类型源）；`i18n/en.ts` 加同 key（`en: Translation` 由 lint 检查）。
2. 组件用 `const { t } = useT()` + `t["key"]`；参数 `.replace("{count}", …)`。
3. 不硬编码中英文，不在组件里拼句子。

## D. 新增快捷键

1. `src/shared/shortcuts.ts`：`ShortcutAction`、`SHORTCUT_ACTIONS`、`DEFAULT_SHORTCUTS`。
2. `src/lib/useShortcuts.ts` 分发；`ShortcutsSection.tsx` 加一行 + i18n。
3. `npm run docs:check` 检查每个动作有 UI 行；手测录制 / 冲突 / 保留键 / 重置。

## E. 新增主题

1. `src/shared/themes.ts` 用 `theme({...})`：`mode`（dark / light / both）、`id`、`name`、`nameEn`、`accent` 必填；`neutral` / `ramp` 决定中性色，`dark` / `light` 只覆盖个别 token。
2. 单模式主题省略另一套：应用锁定模式，设置页与快捷菜单禁用模式控件并提示；模型见 `docs/design/theme-authoring.md`。
3. 组件不写主题特例；颜色走 CSS 变量（`--accent*` / `--c-*`；副色 `--accent-2` 只给装饰位）。
4. 装饰效果走 `fx`（`bloom` / `pattern` / `gloss` / `glow` / `blur`），生成器在 `src/shared/themeEffects.ts`，不要让主题传任意 CSS。
5. 手测深浅色、锁定提示、首帧不闪、窗口边缘、装饰、编辑器标题 / 加粗、弹窗、菜单、PDF 背景。

## F. 选控件

先查 `ui-inventory` 与 `ui-kit`，下表只是最常用入口。

| 需要 | 用 |
|---|---|
| 按钮 | `Button`（variant / size） |
| 输入 | `Input`、`Textarea`、`SearchInput`、`TagInput`、`NumericInput`、`NumberInput` |
| 选择 | `SelectButton`、`SegmentedToggle` |
| 弹窗 | 三档：`sm/md`（确认 / 单输入 / 短表单）、`lg`（多短字段表单）、`Modal layout="document"`（阅读详情 / 长文写作） |
| 菜单 | `DropdownMenu`、`ContextMenu` + `useContextMenu` |
| 结构 | `ItemRow`、`NavItem`、`SectionCard`、`Sidebar`、`EmptyState` / `Skeleton` |
| 多选 | `useMultiSelect` + `SelectModeButton` + `SelectionCheck` + `BatchActionBar` |

## G. 新增共享控件 / 工具函数 / 效果类

1. 新增 Button / 共享控件的 variant 或 size 前先请求确认。
2. 搜 `ui-inventory` + `grep` 现有实现；判定阶梯：直接复用 → 加可选 prop/variant → 共享层新建。
3. 放置：逻辑 / hook → `src/lib/`；跨模块视觉件 → `src/components/` 根目录；设置行 / 块 → `components/settings/controls.tsx`；模块私有件留在模块目录。
4. 样式只用语义 token 和已有共用类；新增效果类前确认第二处会用到。
5. `ui-kit.md` 补一行 → `npm run docs` → `npm run verify`。

## 独有坑

- 浮层用现成组件并 portal 到 `document.body`。
- 可撤销操作使用 toast `action`（约 5 秒）。
- 文档型弹窗宽度：最大 1400、正文列 800（公告 960）；分栏用 `useElementSize` 按容器宽度，不按 viewport。
- 不要用 `lg` + `max-h-[62vh]` 硬撑详情 / 长文；`ScrollFade` 只挂整个 modal 正文区。
- 异步列表首载 skeleton、已加载空态 EmptyState、刷新保留旧数据。

## 验证与收尾

- `npm run lint`；契约变化 `npm run docs` + `docs:check`；收尾 `npm run verify`。
- 手测：新设置重启保留 / 重置回默认 / 非法值 clamp；深浅色；窄窗口；快捷键录制冲突；中英切换；文档型弹窗在 900 / 1200 / 1920 与分屏下的头尾固定与正文滚动。
- 收尾说明复用了什么、新增了什么共享件、需要用户手测什么；不跑 UI 自动化。
