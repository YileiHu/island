# 主题作者模型

> 桌面端的八套「环岛手记」主题由 [themes.ts](../../src/shared/themes.ts) 定义，正文、标题和加粗用墨见 [mdPalettes.ts](../../src/shared/mdPalettes.ts)。改色时保留设置中的 ID。主进程和渲染层共用 `resolveAppearance()`，保证窗口底色、首帧和内容一致。

## 1. 内置主题

顶栏和设置共用 `ThemeOptions`。镜片按 `themes` 数组顺序排列，通常四列两行，宽窗八列，窄窗两列。默认主题和无效 ID 的回退均为潮汐测站。八套都支持日景、夜景与跟随系统。

| 设置 ID | 名称 | 识别特征 |
|---|---|---|
| `graphite` | 潮汐测站 · Tide Station | 海雾蓝布带、旧黄铜刻度 |
| `champagne` | 琥珀灯塔 · Amber Beacon | 赭金书脊、燕麦色纸、红铜扣 |
| `sage` | 蕨叶温室 · Fern House | 灰绿帆布、干花灰紫压边 |
| `vermilion` | 赤帆船坞 · Red Sails | 砖红织带、钢蓝扣件、冷灰底 |
| `rose` | 蔷薇邮局 · Rose Post | 干玫瑰色封蜡、暖粉信纸 |
| `violet` | 紫藤书屋 · Wisteria | 灰藤紫布面、冷银压边 |
| `mist-isle` | 远洋电台 · Coast Radio | 灰靛蓝面板、铜绿刻线 |
| `monochrome` | 银盐暗房 · Darkroom | 银灰纸、石墨布脊，保留语义色与内容原色 |

七套彩色主题以蕨叶温室的灰绿为彩度参照。先区分纸面明暗和冷暖，再调织带、金属和灯光。装饰关闭时，底面、文字和选中状态仍需清晰可辨。

## 2. 内置主题的写法

`pairedTheme` 在通用 `theme` 工厂上固定双模式和双色镜片。每套填写稳定 ID、中英文名、`accent`、`accent2`、`emphasis` 和 `paper`。中英文名直接取 `name` 和 `nameEn`。

- `paper` 按 `base`、`surface`、`elevated` 顺序给出三个日景十六进制颜色。浅色悬停、细线和强边界由底色分别混入 4%、8%、17.5% 的浅色阅读正文墨色，用户固定文字色不影响它们。缺少正文墨色时沿用通用阶梯。显式 `light.surfaces` 覆盖优先。
- 夜间用 `darkBase` 平移表面阶梯。彩色主题用 `soft`，银盐暗房用 `normal`。昼夜各自设置 `neutral` 和 `primaryText`，主副色与重点色两种模式共用。
- 日景主色描边同时用作主按钮的悬停底色，内置彩色主题用 30% 主色。银盐暗房单独覆盖两种模式的选中底和描边。
- `ThemeVariant` 包含交互色、前景色、主区 `surfaces` 和外壳 `chrome`。表面与文字用空格分隔的 RGB 通道，`rgbTriplet` 负责转换。名称、色值和材质只在共享层维护。

## 3. 作者 API：`theme(seed)`

通用主题填写 `id`、`name`、`nameEn`、`mode` 和 `accent`。模式可选 `dark`、`light` 或 `both`。默认从主色和 `ramp` 推导表面，`dark` / `light` 内只写差异项。`ramp` 支持 `soft`（默认）、`normal`、`punchy` 和 `ink`。

以下规则适用于未覆盖的字段。

| 产出 | 规则 |
|---|---|
| 深色 surface 阶梯 | `darkBase`（0.075–0.22）整体平移底色、表面、悬停和边线。中性色相默认取主色色相，彩度默认 0.010。base、surface、elevated、hover 保留彩度的 72%、78%、82%、86%。 |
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

按主题 ID 在 `MD_PALETTES` 登记支持模式的正文、H1–H3 和加粗色。彩色主题用不同色相区分标题与加粗，正文保持近中性。银盐暗房依靠明度和字重。蕨叶温室保留原有 `sage` 夜间底色和两套阅读墨色。

`ThemeProvider` 的 `applyAppearance()` 写入 `--theme-md-body`、`--theme-md-h1..h3` 和 `--theme-md-bold`。优先用当前模式，缺省时尝试深色。正文省略时取 `--c-primary`。

- 默认 `md_colors_fixed` 关闭，`SettingsProvider` 设置 `data-md-theme-colors`。阅读与编辑共用 [index.css](../../src/index.css) 的混色。H1–H3 分别保留 88%、75%、62% 源色，H4–H6 从前三档保留 46%、36%、30%，加粗保留 42%，余量混入正文。
- 开启固定颜色会移除该属性，恢复用户保存的两套文字颜色。切换主题不覆盖这些值。

## 7. 材质与装饰

`material.chrome` 可选主色、双色或中性染色。浮层模糊由 `material.blur`、透明设置与系统偏好共同决定，见[透明材质](surface-materials.md)。

[书案材质](../../src/components/Desk.module.css)用 58% 主色染布脊，43% 副色调金属。纸张以日间 `surface` 或夜间 `elevated` 为底。独立笔记页混入 4% 主色，手帐日记和侧栏折页混入 4% 副色。校色时应看最终纸面，避免在 `paper` 中重复染色。

在设置的外观页调整背景装饰。持久化键仍为 `background_decoration`，启动时直接传递档位。`Desk.module.css` 的 `materials` 提供局部材质和 `--grain`。标准、柔和、关闭分别对应 1、0.45、0。关闭时移除纹理、装订和光影，保留文字、状态色与导航功能。

- 全局底色和内容区使用纯色。每个页面只绘制自己的底面，外壳独立绘制图匣的布封、索引轨和路径签。主题切换无需加载壁纸或生成图案。
- `materials` 只提供变量。需要亚麻桌布和窗影的页面才使用 `desk`，纸张用 `stock`。四库中仅笔记使用书案，PDF 使用胡桃木，白板使用制图垫，媒体使用暗房底色。
- 交互状态使用现有焦点、悬停和选中样式。强制颜色模式保留系统轮廓。新增主题沿用这些规则，不按主题 ID 写组件分支。

## 8. 主题质量检查

实色主色底使用 `bg-accent text-on-accent`，淡色底仍用 `--accent-text`。`--on-accent` 存 RGB 通道，需经 `rgb()` 解析。工厂按白色、主题深墨色、黑色的顺序选取达到 4.5∶1 的前景，也允许按模式覆盖 `onAccent`。

`docs:check` 加载实际主题工厂，检查 ID、默认主题、声明模式、色值、装饰档位与阅读配色，并核对样式表引用的本地材质和字体。普通文字和实色主色前景至少达到 4.5∶1。强调文字对比度偏低、页面与表面接近、主色与状态色接近、缺少阅读配色会提示复核。照片、半透明叠层和自定义配色需要手测。

## 9. 手测清单

- 对照顶栏与设置页的八枚双色镜片。检查中英文换行、预览、键盘确认、重置、跟随系统、重启首帧和原生窗口边缘。快速交替切换主题与模式，保存失败时仅回滚失败项。
- 在蕨叶温室日景检查输入框、侧栏与镜片的焦点，确认浅纸上能区分选中、悬停和复选框。切到夜景，对照长笔记的阅读、编辑、加粗、编号和引用。开关固定文字颜色，确认保存的颜色不变。
- 在潮汐测站、琥珀灯塔与银盐暗房切换三档装饰，检查冷暖纸色、金属反光、无彩色层次、日历选中与目标虚线。透明效果独立，菜单和弹窗按[透明材质](surface-materials.md)验收。
- 在宽窄窗口切换四库，检查 PDF 封面、制图垫、媒体暗房与书案没有纹理残留。特别留意赤帆船坞的操作与危险项、远洋电台的操作与蓝色网格能否区分。
