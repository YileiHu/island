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
  duotone: boolean;    // 生成字段：设置页色板是否画成 主色 75% 与副色 25%
  primaryButtonText?: string; // 主按钮文字色（可选；缺省 = 当前模式的 primaryText）
  primaryButtonHoverText?: string; // 主按钮 hover/press 文字色（缺省 = primaryButtonText）
  modes: ColorModeName[]; // 生成字段：这个主题真正带了哪些模式
  dark?: ThemeVariant; // 只声明支持的模式才有
  light?: ThemeVariant;
  material: ThemeMaterial;
}
```

`ThemeVariant` 是一套完整 token：`onAccent`、`primaryHover/Muted/Text/Border` + 13 个 surface + 一份 `chrome` surface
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
  duotone: true,             // 可选：设置页色板画成 主色 75% 与副色 25%；默认关
  primaryButtonHoverText: "#84d6df", // 可选：主按钮 hover/press 文字色（GENESIS 静止金色，悬停/按下青色）
  neutral: { hue: 28, chroma: 0.004 }, // 近黑、微暖；chroma≈0 就是纯中性
  ramp: "ink",               // soft（默认） | normal | punchy | ink
  radius: { chip: 0, control: 0, card: 0, pill: 0, segment: 0 }, // 可选：整主题方角
  dark: { /* 只覆盖个别 token */ },
});
```

推导规则（`neutral` / `ramp` / `radius` 缺省时）：

| 产出 | 规则 |
|---|---|
| 深色 surface 阶梯 | 内置主题共用 `soft` 的 OKLCH 明度间隔。可用 `darkBase`（0.075–0.22）整体平移底色、表面、悬停和边线。中性色相默认取 accent 色相，彩度默认 0.010。base、surface、elevated、hover 保留彩度的 72%、78%、82%、86%。 |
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

- 顶栏弹窗和外观设置共用 `ThemeOptions`。取景窗按解析后的模式显示日景或夜景，拨档对应浅色、跟随系统、深色。锁定时显示生效模式并禁用拨档，用 `Badge` 提示限制。窄窗用 `SelectButton`，其余用 `SegmentedToggle`。
- 镜片用月亮和太阳分别标记仅深色和仅浅色。选中项显示勾号，悬停提示与无障碍名称保留模式说明。
- 镜片悬停或键盘聚焦时，取景窗按保存的模式偏好与系统明暗独立解析候选主题。点击、Enter 或空格才通过 `setTheme` 应用。模式切换直接生效。

## 5. 持久化与首帧

- theme、color_mode 和 background_decoration 从 SQLite 读取，缺省时使用注册默认值。主进程通过 resolveAppearance 解析原生窗口和首屏使用的配色，主窗口取 base。
- preload 通过 desktop.startupAppearance 提供窗口创建时的配色。Vite 内联 src/appearanceBoot.js，先应用颜色和明暗模式，ThemeProvider 在第一次渲染时继承同一主题和模式。仅在同一窗口刷新时使用 sessionStorage 的最近配色。
- `settings:set` 收到 `theme` 或 `color_mode` 时重算，锁定模式下 `nativeTheme.themeSource` 也跟随生效模式。
- 主窗口 `SettingsProvider` 从首屏快照初始化主题和模式，随后读取数据库。`ThemeProvider` 负责解析模式、过渡和应用颜色。重置只写一次默认设置，完成后重读，默认主题由 `DEFAULT_THEME_ID` 指定。
- 主题、模式和背景装饰分别记录写入版本。保存成功后通知 `settings-saved`，当前写入失败时回滚并显示提示，过期结果不能覆盖新选择。托盘和控件展示页仅在本窗口维护选择。

## 6. CSS 变量契约

`applyAppearance()` 写入 `--accent*`、`--on-accent`、`--emphasis`、`--c-*`、`--radius-*`、笔记配色与外壳材质，并设置 `data-theme`、`data-mode`。可选的 `material.blur` 通过 `data-fx-blur` 和 `--fx-blur` 控制浮动面板。装饰档位只更新 `data-decoration` 和启动快照。

主色负责选中、激活、焦点、链接与操作。副色负责结构和装饰，重点色 `emphasis` 保留给日记标记、定位和灯光。三者独立，允许共用色值。

- `--accent-2` 用于标题菱形、渐隐线、无序标记和文章分隔线。普通主题省略副色时回退到主色。段位与等级装饰线通过 `DiamondRule inheritColor` 继承本地颜色。
- `--accent-2-text` 用于有序编号、灯塔远山与水波、雷达目标虚线。按深浅模式调整 OKLCH 明度，在主区、外壳的 base、surface 和 elevated 上均需达到 4.5∶1。首帧与运行时共用该值。
- `--accent-2-muted` 用于雷达目标底色。空态图标沿用原色，不加底衬或点缀。`--accent-2-border` 用于阅读和编辑中的引用线，包括嵌套引用。
- `duotone` 控制滤光镜片与取景窗色条的主副色分配。`material.chrome: "duotone"` 在原有低浓度外壳染色中混入 25% 副色，与镜片开关独立。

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
  标题 5–8:1），所以即使正文带色偏（香槟金的暖灰），层级也还在。
- 可以跨色系，不需要同一色系渐进。落地后建议跑一次对比度/ΔE 自检：标题与加粗、正文两两 ΔE ≥ 20，
  深色模式对比度 ≥ 4.2、浅色模式 ≥ 4.5。
- `bold` 优先用主题色/副色；主题色本身在正文底色上不显眼时（如中性灰主题），改用该主题的「特殊色」。
- `body` 可选：不写就是 `--c-primary`（「默认就是当前颜色」），要色偏才写（香槟暖灰、鼠尾草绿）。
- 浅色模式单独给一套：同色相压暗、提饱和，保证在浅底上够读。

用户可在设置「笔记文字颜色」卡片顶部用 `md_colors_fixed` 开关切回手工固定配色（默认关）。
开关为 `false` 时 `SettingsProvider` 给 `<html>` 加 `data-md-theme-colors`，`index.css` 里这块把
`--md-body` / `--md-h1..h6` / `--md-bold` 重指向 `--theme-md-*`；H4–H6 用 `color-mix` 从 H1–H3
**混向正文色**派生（正文带色偏时 H4–H6 跟着偏），不单独配。开关为 `true` 时属性被移除，别名回落到
设置页手选的颜色（含「正文」那一行）。

## 7. 材质与装饰

`material.chrome` 决定外壳染色。浮层模糊由 `material.blur`、透明设置与系统偏好共同决定，见[透明材质](surface-materials.md)。八个内置主题保留各自 ID、配色与阅读色板，内置主题均支持深浅色和跟随系统。香槟金、绯霞、紫晶和石墨冰使用双色外壳。星河保留 `mist-isle`，脉冲保留 `vermilion`。默认及失效 ID 均回退到石墨冰。

在设置的外观页调整背景装饰。持久化键仍为 `background_decoration`，启动时直接传递档位。`Desk.module.css` 的 `materials` 提供局部材质和 `--grain`。标准、柔和、关闭分别对应 1、0.45、0。关闭时移除纹理、装订和光影，保留文字、状态色与导航功能。

- 全局底色和内容区使用纯色。每个页面只绘制自己的底面，外壳独立绘制图匣的布封、索引轨和路径签。主题切换无需加载壁纸或生成图案。
- `materials` 只提供变量。需要亚麻桌布和窗影的页面才使用 `desk`，纸张用 `stock`。四库中仅笔记使用书案，PDF 使用胡桃木，白板使用制图垫，媒体使用暗房底色。
- 交互状态使用现有焦点、悬停和选中样式。强制颜色模式保留系统轮廓。新增主题沿用这些规则，不按主题 ID 写组件分支。

## 8. 主题质量检查

实色主色底使用 `bg-accent text-on-accent`，淡色底仍用 `--accent-text`。`--on-accent` 存 RGB 通道，需经 `rgb()` 解析。工厂按白色、主题深墨色、黑色的顺序选取达到 4.5∶1 的前景，也允许按模式覆盖 `onAccent`。

`docs:check` 加载实际主题工厂，检查 ID、默认主题、声明模式、色值、装饰档位与阅读配色，并核对样式表引用的本地材质和字体。普通文字和实色主色前景至少达到 4.5∶1。强调文字对比度偏低、页面与表面接近、主色与状态色接近、缺少阅读配色会提示复核。照片、半透明叠层和自定义配色需要手测。

## 9. 手测清单

- 对比设置页和顶栏弹窗的双色镜片、标题装饰、一般空态与异常状态。检查阅读和编辑的多级编号、引用及分隔线一致，养成目标虚线与当前值实线可区分，段位装饰保留原色。
- 在石墨冰和脉冲切换背景三档，检查透明开关独立、关闭后重启无图案闪现，检查深浅色渐变有无色带。
- 快速交替切换主题与模式，检查保存反馈、重置和重启。模拟失败时核对提示与回滚，另一项选择应保留。
- 检查香槟金与墨白的日历日/月/年选中项、多选勾和键盘焦点。菜单和弹窗按[透明材质](surface-materials.md)验收。
- 切换主题：深浅两套都立即生效，重启保留。
- 设置页与顶栏弹窗均显示全部内置主题，切换后检查窗口边缘、托盘菜单和重启首帧。
- 在宽窄窗口检查四库底面，确认书架和制图垫没有桌布或窗影，切换库时没有上一页的纹理残留。
- 编辑器标题/加粗、弹窗、菜单、PDF 封面在主题下仍可读（图案不降低正文对比度）。
- 笔记配色：换主题后 H1–H3 与加粗跟着变（深浅两模式各看一次）；打开 `md_colors_fixed` 后立刻
  回落到设置页手选的配色、色板可编辑；关掉开关又变回主题配色。
