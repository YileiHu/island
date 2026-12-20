# 主题作者模型

> 目标：加一套主题（包括"金 + 黑 + 水蓝"这类非单色系、只做深色的主题）只需要在
> `src/shared/themes.ts` 里写一条数据，不碰组件、不碰 CSS、不改默认值；主题选择在重启、
> 首帧、原生窗口边缘三处都一致。

## 1. 为什么数据在 `shared/`

主题以前只活在渲染层（`src/theme/themes.ts`），主进程只能用两个写死的灰（`DARK_BG`/`LIGHT_BG`）
画窗口底色。于是任何偏黑的主题都会在启动一帧、窗口边缘上露出别人的颜色。

现在数据与解析都在 `src/shared/themes.ts`（纯数据 + 纯算术，无 DOM），渲染层与主进程调用同一个
`resolveAppearance()`，颜色只有一个来源。

## 2. 模型

```ts
interface ThemeDef {
  id: string;
  name: string;        // 中文名（数据字段，不进 i18n）
  nameEn: string;
  accent: string;      // 主色 hex
  accent2?: string;    // 装饰副色（可选，见 §6）
  duotone: boolean;    // 生成字段：设置页色板是否画成 accent/accent2 各半
  primaryButtonText?: string; // 主按钮文字色（可选；缺省 = 当前模式的 primaryText）
  primaryButtonHoverText?: string; // 主按钮 hover/press 文字色（缺省 = primaryButtonText）
  modes: ColorModeName[]; // 生成字段：这个主题真正带了哪些模式
  dark?: ThemeVariant; // 只声明支持的模式才有
  light?: ThemeVariant;
}
```

`ThemeVariant` 是一套完整 token：`primaryHover/Muted/Text/Border` + 13 个 surface + 一份 `chrome` surface
（`base/surface/elevated/hover/tint/overlay`、`primary/secondary/tertiary/muted/faint`、`line/strong`）。

**省略即不支持**：`mode: "dark"` 的主题没有 `light`，不是一个缺数据的浅色主题。

## 3. 作者 API：`theme(seed)`

```ts
theme({
  mode: "dark",              // 必填：dark | light | both
  id: "genesis",
  name: "GENESIS",
  nameEn: "GENESIS",
  accent: "#d4a53a",         // 必填；推导出的中性色相也来自它
  emphasis: "#f0c75e",       // 可选：选中行/图表参考线重点色；缺省 = accent
  accent2: "#35c9d6",        // 可选：装饰副色（不参与状态语义）
  duotone: true,             // 可选：设置页色板画成 accent + accent2 各半；默认关
  primaryButtonHoverText: "#84d6df", // 可选：主按钮 hover/press 文字色（GENESIS 静止金色，悬停/按下青色）
  neutral: { hue: 28, chroma: 0.004 }, // 近黑、微暖；chroma≈0 就是纯中性
  ramp: "ink",               // soft（默认） | normal | punchy | ink
  radius: { chip: 0, control: 0, card: 0, pill: 0, segment: 0 }, // 可选：整主题方角
  fx: { pattern: { kind: "graphite" } }, // 可选装饰层，见 §7
  dark: { /* 只覆盖个别 token */ },
});
```

推导规则（`neutral` / `ramp` / `radius` 缺省时）：

| 产出 | 规则 |
|---|---|
| 深色 surface 阶梯 | 默认 `soft`，沿用雾岛的 OKLCH 明度间隔。可用 `darkBase`（0.075–0.22）整体平移底色、表面、悬停和边线。中性色相默认取 accent 色相，彩度默认 0.010。base、surface、elevated、hover 保留彩度的 72%、78%、82%、86%。 |
| 浅色 surface 阶梯 | `soft` 的 base / surface / elevated 明度分别为 0.962、0.982、0.993，保留中性彩度的 48%、28%、14%。越接近白色，纸面越淡。 |
| accent 变体 | `hover` = 明度 −0.05/−0.06，`text` 落在 0.72–0.88（深）/ 0.30–0.55（浅），`muted`/`border` = accent 的 alpha |
| 文字阶梯 | 深色 0.92/0.85/0.70/0.60/0.43；浅色 0.23/0.38/0.47/0.535/0.73（OKLCH 明度） |
| 圆角 | `chip 4 / control 8 / card 12 / pill 9999 / segment 5`（px）；`radius` 可只覆盖其中几项，0 = 方角 |
| 重点色 | `emphasis` 用于日记标记与图表参考线/不确定带；缺省等于 accent，建议选一个与主色区分的颜色 |

OKLCH 换算、sRGB 色域裁剪、WCAG 对比度在 `src/shared/themeColor.ts`，无第三方依赖。

覆盖是逐 token 的：传 `dark: { surfaces: { base: "…" } }` 只改那一个，其余仍走推导。
外壳 `chrome` 继承主区最终色板。需要局部调整时，在 `dark.chrome` 或 `light.chrome` 只写差异项。通过 `--c-chrome-*` 注入的颜色只作用在 `.app-header` / `.chrome-bg` / `.toolbar-band` 内。当前标签与工具栏同色。深色模式侧栏顶部和工具栏相接，浅色模式标签底板比主区略深，侧栏顶部介于标签底板和工具栏之间。

## 4. 单模式主题与锁定

`resolveAppearance(themeId, modeSetting, systemDark)` 是唯一的解析入口（渲染层、主进程共用）：

双模式主题使用 `color_mode` 的偏好值，选 `system` 时跟随系统。单模式主题始终令 `pinned = true`，即使偏好恰好匹配也锁定控件。切换主题不改写原偏好。

`useTheme()` 暴露 `resolvedMode`（真正生效的模式）与 `pinned`。锁定后：

- 设置页 `Select` 显示生效模式并禁用，说明行换成"当前主题仅支持深色/浅色"；
- 顶栏 `ThemeQuickMenu` 禁用三个模式项，在标题行用 `Badge` 提示限制，切换主题时色板位置保持不变。
- 两处主题列表用月亮和太阳分别标记仅深色和仅浅色。选中项显示勾号，悬停提示与无障碍名称保留模式说明。

## 5. 持久化与首帧

- theme 和 color_mode 从 SQLite 读取，缺省时使用注册默认值。主进程通过 resolveAppearance 解析原生窗口和首屏使用的配色，主窗口取 base。
- preload 通过 desktop.startupAppearance 提供窗口创建时的配色。Vite 内联 src/appearanceBoot.js，先应用颜色和明暗模式，ThemeProvider 在第一次渲染时继承同一主题和模式。仅在同一窗口刷新时使用 sessionStorage 的最近配色。
- `settings:set` 收到 `theme` 或 `color_mode` 时重算，锁定模式下 `nativeTheme.themeSource` 也跟随生效模式。
- 默认 id 只有 `DEFAULT_THEME_ID` 一处；设置重置写入默认设置后调用 `setTheme(DEFAULT_THEME_ID)`。

## 6. CSS 变量契约

`applyAppearance()` 写：`--accent`、`--accent-hover`、`--accent-muted`、`--accent-text`、
`--accent-border`、`--accent-rgb`、`--accent-2`、`--accent-2-rgb`、`--emphasis` / `--emphasis-line`、
`--c-*`（13 个）、`--radius-chip` / `--radius-control` / `--radius-card` / `--radius-pill` /
`--radius-segment` 与 `--fx-*`，再设 `data-theme` / `data-mode` / `data-fx` / `data-fx-blur` /
`data-theme-hover` / `data-focus-fx`。

`--accent-2` 在没有副色的主题里等于主色，所以消费点不需要分支。它只用于**装饰**（纹理、焦点方阵），
选中/激活/焦点仍然只认 `--accent`，不参与状态语义。

### 笔记正文/标题/加粗配色（`mdPalette`）

编辑器和阅读态的正文、H1–H3 与加粗默认跟着主题走：`applyAppearance()` 额外写 `--theme-md-body` /
`--theme-md-h1` / `--theme-md-h2` / `--theme-md-h3` / `--theme-md-bold`，取
`theme.mdPalette[mode] ?? .dark`。

数据在 `src/shared/mdPalettes.ts`（与 `themes.ts` 分开，后者已经很长），结构：

```ts
interface MdPalette { h1: string; h2: string; h3: string; bold: string; body?: string }
interface ThemeMdPalette { dark: MdPalette; light?: MdPalette }
export const MD_PALETTES: Record<string, ThemeMdPalette>
```

`theme(seed)` 工厂里按 `seed.id` 取 `MD_PALETTES[seed.id]` 写进 `ThemeDef.mdPalette`；没登记的主题
（含未来新增）自动回落到 `:root` / `[data-mode="light"]` 里的固定配色，不会出现空值。

墨白的笔记标题与加粗仅靠明度和字重区分。彩色主题遵循以下配色规则。

- 莫兰迪区间：明度靠近中段、饱和偏低，避免纯正红绿蓝。
- H1 / H2 / H3 三者**色相分离**，且都要避开 `bold` 的色相——`bold` 用的是主题自己的颜色，标题撞上去
  就没有层级感（冰川灰的加粗是天蓝，所以它的 H3 用琥珀，不用蓝）。
- 同时不能和**正文**靠近：正文是近中性色，明度跟任何标题都差一大截（深色模式正文 ≈ 15:1 对比度，
  标题 5–8:1），所以即使正文带色偏（香槟的米黄），层级也还在。
- 可以跨色系，不需要同一色系渐进。落地后建议跑一次对比度/ΔE 自检：标题与加粗、正文两两 ΔE ≥ 20，
  深色模式对比度 ≥ 4.2、浅色模式 ≥ 4.5。
- `bold` 优先用主题色/副色；主题色本身在正文底色上不显眼时（如中性灰主题），改用该主题的「特殊色」。
- `body` 可选：不写就是 `--c-primary`（「默认就是当前颜色」），要色偏才写（香槟米黄、鼠尾草绿）。
- 浅色模式单独给一套：同色相压暗、提饱和，保证在浅底上够读。

用户可在设置「笔记文字颜色」卡片顶部用 `md_colors_fixed` 开关切回手工固定配色（默认关）。
开关为 `false` 时 `SettingsProvider` 给 `<html>` 加 `data-md-theme-colors`，`index.css` 里这块把
`--md-body` / `--md-h1..h6` / `--md-bold` 重指向 `--theme-md-*`；H4–H6 用 `color-mix` 从 H1–H3
**混向正文色**派生（正文带色偏时 H4–H6 跟着偏），不单独配。开关为 `true` 时属性被移除，别名回落到
设置页手选的颜色（含「正文」那一行）。

## 7. 装饰层（`fx`）

主题可以带一个 `fx` 块，全部可选。默认全部关闭，不影响布局与对比度；内置主题只使用图案，不配置柔光。下文用已移除的 GENESIS 举例说明可选的交互效果。

```ts
theme({
  // …
  fx: {
    // 大面是否吃主色：默认 accent；neutral 时侧栏/工具栏只用中性灰阶
    chrome: "neutral",
    // 页面柔光：可选（radial 光源 / linear 渐变，数组靠前的图层在上）
    bloom: [{ kind: "linear", color: "#d4a53a", opacity: 0.1, angle: 180, fade: 0.5 }],
    pattern: { kind: "matrix", scale: 4, opacity: 0.06, color: "#35c9d6" },
    // 按钮 hover 的矩阵纹理：整齐方格 + 径向渐隐
    hover: { color: "#35c9d6", opacity: 0.6, scale: 4, weight: 2 },
    // 已选中项 hover 的矩阵纹理（保留自己的选中底色）
    selectedHover: { color: "#e0b24c", opacity: 0.35, scale: 3, weight: 1 },
    // 字段聚焦：1px 描边 + 方阵纹理
    focus: { color: "#35c9d6", textureOpacity: 0.08 },
    blur: 18,      // px，浮动面板的玻璃模糊
  },
});
```

**图案 kinds**（页面底纹，生成器在 `src/shared/themeEffects.ts` 和 `src/shared/themeEngravings.ts`，全部确定、无随机）：

| kind | 形状 | 默认 `scale` | 平铺 |
|---|---|---|---|
| `grid` | 双向细网格（绘图纸） | 8 | repeat |
| `pixels` | 2×2 棋盘像素纹（屏幕像素） | 4 | repeat |
| `scanlines` | 单方向横线（CRT 扫描线） | 4 | repeat |
| `matrix` | 细密小方格阵列（96px 瓦片内约 23 个青色格子点亮） | 4 | repeat |
| `waves` | 正弦波线（声波纹） | 96 | repeat |
| `contours` | 不规则等高线环（三组中心） | 320 | cover，不重复 |
| `mist` | 雾中群岛，松岛与倒影位于右下方，远岛渐隐至底色 | — | 右下对齐，宽 min(60vw, 108vh)，等比不重复 |
| `silk` | 流金绸缎，按模式选用本地图片，左侧及上方渐隐至底色 | — | 右下对齐，宽 min(65vw, 115vh)，等比不重复 |
| `foliage` | 林间叶影，按模式选用本地图片，左侧及上方渐隐至底色 | — | 右下对齐，宽 min(60vw, 108vh)，等比不重复 |
| `graphite` | 极夜冰湖，按模式选用本地图片，雪山与倒影向左渐隐 | — | 右下对齐，宽 min(60vw, 108vh)，等比不重复 |
| `clouds` | 雾中薰衣草，按模式选用本地图片，底色渐变柔化花丛边缘 | — | 右下对齐，宽 min(60vw, 108vh)，等比不重复 |
| `rose` | 绯霞，云隙透光集中在右下方，层叠云海向左上渐隐 | — | 右下对齐，宽 min(60vw, 108vh)，等比不重复 |
| `dunes` | 墨白，右下方的沙脊和细纹向左上渐隐 | — | 右下对齐，宽 min(60vw, 108vh)，等比不重复 |
| `arcLight` | 弧光，深浅模式共用同心圆，朱红反光沿主环渐隐 | — | 右下对齐，宽 min(60vw, 108vh)，等比不重复 |

等高线使用 `drawingLayer` 的 1200 × 800 画幅和不随缩放变粗的描边，`taper` 让外半圈逐渐减弱至 15%。

右下角图案统一通过 `data-fx-pattern="photo"` 对齐。`photoPatterns` 中的 `opacity` 指底色遮罩的不透明度，数值越大，图片越淡。弧光用透明 SVG 直接叠在底色上，无需遮罩。

公共参数：`opacity`（0–0.4，上限保护正文可读性）、`color`（默认主色）、`weight`（线宽 0.5–3px）。
`matrix` 额外用 `color` 画稀疏亮格（每瓦片约 4% 的格子、透明度 0.2–0.55），底下的方格阵列固定是
白色 `opacity`；瓦片 24×24 格，换主题不会闪光或抖动。

**柔光（`bloom`）**：一个 `BloomSpec` 或数组（数组靠前的图层在上），两种形态：
`kind: "radial"`（`x`/`y` 中心、`size` 半径百分比、`aspect` 纵向比例）和 `kind: "linear"`
（`angle` 角度）。共同参数 `opacity`（0–0.85）、`color`（默认主色）、`fade`（颜色消失位置，0.15–0.95）。
`bloom` 画在页面底纹下面，是页面唯一的大面柔光层。

**大面中性（`chrome`）**：默认 `"accent"`，深色侧栏底部与工具栏分别混入 6% 和 3% 主色，浅色分别混入 3% 和 1.5% 主色；设为 `"neutral"` 时
`--chrome-tint` 换成主题的 `muted` 文字灰，于是侧栏、工具栏、页面都只剩中性灰阶，金色只出现在
交互与高亮上。

**共享 hover 纹理（`hover`）**：可选的 `HighlightSpec`（颜色 / 透明度 / 栅格 / 方格），
渲染成 `--fx-hover-image` / `--fx-hover-size` / `--fx-hover-opacity` / `--fx-hover-border`。
任何可交互元素加 `.theme-hover` 即可复用：`Button`（非 active / 非 danger）、`SelectButton` 触发器、未激活的顶栏 tab、`DropdownMenuItem` / `ContextMenu` 的非危险项。`SegmentedToggle` 和 `ChipTabs` 用浅色块表示悬停。
`::before` 在 hover 时铺纹理、`::after` 画 1.5px 边框（GENESIS 再压暗 30%）；GENESIS 的 `fx.hover` 用青色方格 + 青色边，
并给悬停项 5% 青色底；纹理透明度 0.26。`danger` / 危险菜单项和已激活项不套用。
没写 `hover` 的主题：纹理 `none`、边框透明，元素保持原来的 hover 样式。
danger 是动作而不是可持续选中态，**不参与 active**；`.theme-hover-danger` 只负责 hover 的红色点阵（仅 `[data-theme-hover]`/GENESIS 下发）和红色边框，普通主题保留普通 danger hover。
`selectedHover` 是同一套 `HighlightSpec`，只给“已选中元素”的 hover 用：消费方加 `.theme-hover-accent`，
它把 hover 层换成 `--fx-selected-hover-*`，并保留元素自己的选中底色。已接入：激活 tab、`Button active`（顶栏养成/仓库/设置图标）、`DropdownMenuItem active`（被选中的笔记库）。GENESIS 的当前 tab 用金色方格；它的 1.5px 边框和青色版一样与背景混 30% 压暗，亮度对齐。没有 `hover` / `selectedHover` 的普通主题：hover 不出现纹理，也不出现额外边框，只保留控件原来的 hover 填充。

**字段 focus（`focus`）**：可选 `{ color, textureOpacity }`，渲染成 `--focus-border-color` / `--focus-texture-opacity`。GENESIS 使用 2px 视觉青色边框 + active 按钮同款的 3px/1px 青色方阵纹理（8%）；不画四角、不叠金色内环。其他主题没有 `focus` 时保留视觉 2px 强调色边框，不加 ring。

侧栏行的 hover / 选中底由 `SidebarNavigation` 里的行自己用 `accent` 和主题圆角绘制玻璃，不再消费 `fx`：
未选中行悬停用更淡的玻璃面，选中行（`aria-current="page"`）用满强度渐变与左侧强调条，高亮画在按钮盒子内，切换时整层淡入淡出。

数值全部在 `normalizeThemeFx()` 里夹取，未知 kind / 非 hex 颜色在模块加载时直接报错。

**渲染管线**：`renderThemeFx(fx, accent, mode)` 产出 CSS 变量（SVG 走 ASCII base64 data URI，等高线
约 17 KB，只在切主题时算一次），`ThemeProvider` 先清空 `FX_VAR_KEYS` 再写入，所以切回普通主题
不会残留图案。`data-fx="pattern"` 才让 `body` / `.app-main` 挂上图案（固定定位、与窗口对齐，
只出现在页面画布与留白，面板自身不透明），`data-fx-blur` 才开 `backdrop-filter`，避免没用
fx 的主题为合成层付费。首帧只有 `base` 纯色，图案在 React 挂载后生效——不把十几 KB 的 data URI
塞进 localStorage 快照。

**消费点**（共享层，只有这些）：

| 位置 | 令牌 | 默认表现 |
|---|---|---|
| `body` / `.app-main` 背景 | `--fx-image` / `--fx-size` / `--fx-repeat` | `none`，纯色底；三个列表一一对应（图案各层 + 柔光各层） |
| `.chrome-bg` / `.toolbar-band` 的大面 tint | `--chrome-tint`（默认 `var(--accent)`，`chrome: "neutral"` 时为 `rgb(var(--c-muted))`） | 主色淡洗 |
| `.field-inset:focus` 的外框/方阵纹理 | `--focus-border-color` / `--focus-texture-opacity`（`data-focus-fx`） | 无外框/纹理，保留原 focus 环 |
| chrome 顶缘高光 | 已移除（header / 侧栏 / 工具栏都不再画） | — |
| `.theme-hover` / `.theme-hover-accent` 的 `::before` / `::after`（Button / 顶栏 tab / 菜单项） | `--fx-hover-image` / `--fx-hover-size` / `--fx-hover-opacity` / `--fx-hover-border`（`data-theme-hover` 控制 hover 底色） | 无纹理、透明边，元素走原 hover |
| `.panel-floating` 毛玻璃 | `--fx-blur` | 无 backdrop-filter |

**扩展规则**：新效果 = 在 `themeEffects.ts` 加一个生成器 + 一张 kinds 表项 + 必要时给共享类加
一个消费点；**不要**让主题传任意 CSS（`fx` 是类型化白名单），也不要新增 `themeId ===` 分支。
菜单/弹窗暂时不做玻璃：它们各自背景层不同，等真有主题需要时再按同一套路加 `data-fx` 钩子。
`fx` 目前是整主题一份；若以后需要分模式（浅色主题用更淡的图案），把它扩成 `{ dark, light }`，
解析在 `resolveAppearance` 里完成，消费点不变。

### 内置主题的装饰与配色

内置主题均支持深色、浅色与跟随系统。默认主题和失效 ID 的回退值都是石墨冰。

| 主题 | 页面装饰 |
| --- | --- |
| 香槟金 | 流金绸缎，深色为黑金，浅色为象牙白与香槟金 |
| 弧光 | 暖炭黑与瓷白底上的同心玻璃环，朱红反光沿弧线逐渐减弱。保留原脉冲的 `vermilion` ID |
| 绯霞 | 云海间透出玫瑰色霞光，深色为酒红暮霞，浅色为瓷白底上的淡粉晨霞 |
| 薰衣草 | 雾中花穗，深色为烟紫夜雾，浅色为淡紫晨雾 |
| 鼠尾草 | 林间叶影，深色为松绿月影，浅色为午后柔光 |
| 雾岛 | 雾中群岛，深色为青蓝暮霭，浅色为银蓝晨雾 |
| 石墨冰 | 极夜冰湖，深色为月下雪山与冰面倒影，浅色为晨雾中的冰湖 |
| 墨白 | 风雕沙丘，深色为黑沙上的银白轮廓光，浅色为白沙上的柔灰投影 |

正文颜色走 `mdPalettes.ts`，用户固定色优先。

## 8. 尚未做

1. `docs:check` 的主题校验（id 唯一、缺键、WCAG 对比度）与生成的主题参考页。
2. 普通主题的 canvas / chrome 分层的逐套视觉验收（主区近中性，侧栏保留 accent）。
3. 菜单/弹窗的玻璃变体（当前只有 `.panel-floating`）。

## 9. 手测清单

- 切换主题：深浅两套都立即生效，重启保留。
- 设置页与快捷菜单均显示全部内置主题，切换后检查窗口边缘、托盘菜单和重启首帧。
- 检查各主题背景在宽窄窗口下的裁切和中央留白，切换时无上个主题的纹理残留，内置主题无背景光晕。
- 编辑器标题/加粗、弹窗、菜单、PDF 封面在主题下仍可读（图案不降低正文对比度）。
- 笔记配色：换主题后 H1–H3 与加粗跟着变（深浅两模式各看一次）；打开 `md_colors_fixed` 后立刻
  回落到设置页手选的四色、色板可编辑；关掉开关又变回主题配色。
