---
version: alpha
name: "PDLP · Night Garden"
description: "一个持久数字主体的夜生花园：暖白阅读面、真实记忆生态与三表面自适应工作台。"
colors:
  primary: "#7de2d1"
  on-primary: "#102c25"
  secondary: "#e8b85d"
  error: "#d4776a"
  success: "#79c69a"
  hairline: "rgba(32,39,35,.18)"
  shell: "#0d1714"
  rail: "#101c18"
  surface: "#f2efe6"
  ink: "#202723"
  muted: "#58655e"
  muted-soft: "#626e67"
  shell-ink: "#e8eee9"
  shell-muted: "#9fb0a8"
  shell-muted-soft: "#7f958a"
  bubble: "#fffdf8"
  user-bubble: "#e7e3d9"
typography:
  headline:
    fontFamily: '"HarmonyOS Sans SC","PingFang SC","Noto Sans SC","Source Han Sans SC","Microsoft YaHei UI","Microsoft YaHei",system-ui,sans-serif'
    fontSize: "22px"
    fontWeight: 650
    lineHeight: 1.25
    letterSpacing: "0px"
  title:
    fontFamily: '"HarmonyOS Sans SC","PingFang SC","Noto Sans SC","Source Han Sans SC","Microsoft YaHei UI","Microsoft YaHei",system-ui,sans-serif'
    fontSize: "20px"
    fontWeight: 650
    lineHeight: 1.3
    letterSpacing: "-0.01em"
  body:
    fontFamily: '"HarmonyOS Sans SC","PingFang SC","Noto Sans SC","Source Han Sans SC","Microsoft YaHei UI","Microsoft YaHei",system-ui,sans-serif'
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.75
    letterSpacing: "0px"
  label:
    fontFamily: '"HarmonyOS Sans SC","PingFang SC","Noto Sans SC","Source Han Sans SC","Microsoft YaHei UI","Microsoft YaHei",system-ui,sans-serif'
    fontSize: "11px"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "0.04em"
  data:
    fontFamily: 'ui-monospace,"Cascadia Mono",Consolas,monospace'
    fontSize: "10px"
    fontWeight: 400
    lineHeight: 1.55
    letterSpacing: "0px"
  caption:
    fontFamily: '"HarmonyOS Sans SC","PingFang SC","Noto Sans SC","Source Han Sans SC","Microsoft YaHei UI","Microsoft YaHei",system-ui,sans-serif'
    fontSize: "10.5px"
    fontWeight: 400
    lineHeight: 1.6
    letterSpacing: "0px"
rounded:
  none: "0px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  pill: "999px"
spacing:
  xxs: "2px"
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  xxl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.sm}"
    padding: "10px 16px"
    typography: "{typography.label}"
  button-primary-hover:
    backgroundColor: "#9aebdd"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.sm}"
    padding: "10px 16px"
    typography: "{typography.label}"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.shell-muted}"
    rounded: "{rounded.pill}"
    padding: "7px 11px"
    typography: "{typography.label}"
  button-secondary-hover:
    backgroundColor: "rgba(125,226,209,.10)"
    textColor: "{colors.shell-ink}"
    rounded: "{rounded.pill}"
    padding: "7px 11px"
    typography: "{typography.label}"
  option-button:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "8px 14px"
    typography: "{typography.label}"
  option-button-selected:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.pill}"
    padding: "8px 14px"
    typography: "{typography.label}"
  surface-tab-active:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.sm}"
    padding: "9px 15px"
    typography: "{typography.label}"
  surface-tab-inactive:
    backgroundColor: "transparent"
    textColor: "{colors.shell-muted}"
    rounded: "{rounded.sm}"
    padding: "9px 15px"
    typography: "{typography.label}"
  mode-chip:
    backgroundColor: "{colors.secondary}"
    textColor: "#241d0d"
    rounded: "{rounded.pill}"
    padding: "5px 9px"
    typography: "{typography.data}"
  card-message:
    backgroundColor: "{colors.bubble}"
    textColor: "{colors.ink}"
    rounded: "14px"
    padding: "13px 16px"
    typography: "{typography.body}"
  card-message-user:
    backgroundColor: "{colors.user-bubble}"
    textColor: "{colors.ink}"
    rounded: "14px"
    padding: "13px 16px"
    typography: "{typography.body}"
  input-composer:
    backgroundColor: "{colors.bubble}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "10px 12px 10px 16px"
    typography: "{typography.body}"
  nav-item:
    backgroundColor: "transparent"
    textColor: "{colors.shell-muted}"
    rounded: "{rounded.sm}"
    padding: "8px 10px"
    typography: "{typography.body}"
  nav-item-active:
    backgroundColor: "rgba(125,226,209,.10)"
    textColor: "{colors.shell-ink}"
    rounded: "{rounded.sm}"
    padding: "8px 10px"
    typography: "{typography.body}"
  work-column:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "14px"
    typography: "{typography.body}"
---

# Design System: PDLP · Night Garden

## Overview

**Creative North Star: "Night Garden · 夜生花园"**

PDLP 的外壳是一座夜间温室：外壳安静、深色、低反射，阅读面温暖而明亮。记忆不是计数器装饰，而是会活跃、淡出、休眠并留下契约锚点的生态；界面必须让这些真实状态可读，而不是把产品伪装成普通聊天工具。

三种表面共享同一身份：聊天承载时间线与回答，工作展开计划、过程和产物，陪伴让人物场景成为主视觉并把管理收进抽屉。视觉表现服务于桌面主人的长时间、间断使用；密度可以变化，物种与光线语义不变。

**Key Characteristics:**

- 暖白阅读面浮在炭黑外壳里，环境安静但内容清晰。
- 青色只表达她的声音、当前表面与活跃状态；琥珀色只表达工作、注意和待确认。
- 左栏记忆生态由真实汇总、七日新增趋势和时间线沉默间隔驱动。
- 发丝级分隔、轻软阴影和克制圆角，不用装饰性玻璃或假材质。
- 三个硬表面明确切换，观察窗与导航按需展开。

## Colors

外壳与阅读面各有一套对比层级，不能把深壳上的浅色文字直接搬到暖白面上。

### Primary

- **Bioluminescent Cyan / On Primary**（`{colors.primary}` / `{colors.on-primary}`）：她的回答强调、流式状态、当前表面、生态活跃柱与关键焦点；主行动永远使用这组前景 / 背景配对。

### Secondary

- **Pollen Amber** (`{colors.secondary}`)：工作策略、注意卡片、待确认与需要采取行动的状态。

### Tertiary

- **Error Rose / Success Green**（`{colors.error}` / `{colors.success}`）：错误、冲突与需要修复的状态；成功用于明确的正向结果。两者都不用于普通强调。

### Neutral

- **Matte Charcoal / Deep Rail**（`{colors.shell}` / `{colors.rail}`）：页面外壳、顶栏、左栏与抽屉。
- **Warm Bone / Message White / User Paper**（`{colors.surface}` / `{colors.bubble}` / `{colors.user-bubble}`）：阅读面、她的消息与用户消息。
- **Reading Ink / Muted / Muted Soft / Hairline**（`{colors.ink}` / `{colors.muted}` / `{colors.muted-soft}` / `{colors.hairline}`）：暖白面的正文、次级说明、元数据与 1px 分隔线；文字层级全部满足小字号对比度。
- **Shell Ink / Shell Muted / Shell Muted Soft**（`{colors.shell-ink}` / `{colors.shell-muted}` / `{colors.shell-muted-soft}`）：深壳上的标题、导航与生态读数。

### Named Rules

**The Reserved Light Rule.** 青色属于她的声音与活跃状态，琥珀属于工作与注意，玫瑰属于错误；颜色不是可随意撒布的装饰。

**The Two Grounds Rule.** 深壳使用浅色文字层级，暖白阅读面使用深色文字层级；同一语义 token 在不同地面上必须分别满足对比度。

## Typography

**UI / Body Font:** 本地系统中文字体栈（`{typography.body.fontFamily}`），不请求外部字体。

**Data / Mono Font:** 本地等宽字体栈（`{typography.data.fontFamily}`）。

**Character:** 界面以清楚、中性的无衬线为主；等宽只出现在时间、计数、费用与测量数据，不用来制造“技术感”。

### Hierarchy

- **Headline**（650，22px / 1.25）：工作表面标题。
- **Title**（650，20px / 1.3）：聊天“今天”与主要页面标题。
- **Body**（400，14px / 1.75）：回答、计划、过程、产物与表单正文。
- **Label**（600，11px / 1.4）：表面切换、分组标题、按钮与短标签。
- **Data**（400，10px / 1.55）：生态读数、时间戳、计数与状态数字。
- **Caption**（400，10.5px / 1.6）：记忆摘要、过程说明与紧凑辅助文案。

### Named Rules

**The Quiet Type Rule.** 标题靠字重和尺度建立层级，不加大写 kicker、渐变文字或夸张展示字；正文优先可读，不被身份装饰打断。

## Layout

桌面首屏采用 220px 左栏、64px 顶栏与暖白主阅读面；300px 观察窗是上下文抽屉，默认收起。聊天正文最大宽度受阅读列约束，工作表面使用计划 / 过程 / 产物三列，陪伴表面移除常驻管理栏。

1180px 以下左栏收成 72px 图标计数栏，工作栅格变两列；900px 以下顶栏隐藏非核心读数，工作变单列；680px 以下左栏改为 86vw 以内的离屏抽屉，观察窗改为右侧抽屉，陪伴控件重新排布且输入与气泡保持间距。窄屏规则只改可达性与布局，不把产品改造成移动端产品。

**The Density Follows the Surface Rule.** 聊天保持阅读节奏，工作可以密，陪伴必须让出场景；改变密度，不改变导航语义与颜色职责。

## Elevation & Depth

系统默认扁平，用发丝线、色块和边框分区。唯一常规阴影是柔和的环境阴影：`0 12px 30px rgba(2,10,7,.16)`，同时带偏移与模糊；抽屉使用更深、更长的阴影表达临时层。陪伴气泡的透明与模糊只用于保证人物背景上的文字可读，不作为装饰。

### Named Rules

**The Flat By Default Rule.** 内容卡面静止时不堆叠阴影；阴影只表达输入区、临时抽屉与悬浮层，不使用硬边零模糊块影。

## Shapes

圆角按组件尺度使用 8px、12px、16px，模式与筛选状态使用 pill。消息、输入与工作列保持轻微圆角，边框为 1px 发丝线。图标统一使用内联 SVG，1.7–1.8px 圆头线宽；关闭、发送、导航与历史切换不使用 Unicode 符号。

**The Quiet Edge Rule.** 圆角用于容纳内容与表达可点击，不给每个数据点加独立卡盒；分隔优先用线与留白。

## Components

### Buttons

主行动使用青色底与深墨文字，次行动使用透明底、深壳次级文字与 pill 描边。设置页选项按钮使用暖白面、深墨文字与发丝描边；选中时切换青色底并加下划线，不能只靠颜色表达。悬停提高底色或边框对比，键盘焦点使用 2px 可见轮廓，禁用态降低不透明度。图标按钮保持 40px 左右的触达面积。

### Surface Tabs

聊天 / 工作 / 陪伴是 `tablist` 中的三个硬表面，支持左右方向键、Home 与 End；未选中项退出 Tab 顺序。选中态用青色明确当前表面，自动 / 聊天 / 工作策略 badge 独立存在，不伪装成第四个表面。

### Cards / Containers

她的消息使用暖白消息面与 14px 圆角，用户消息使用略深的纸色且无阴影。工作三列使用 12px 圆角与轻边框，列内不嵌套同尺寸卡盒。长表格在 Night Garden 下固定布局并允许长词换行，避免文字压到相邻单元格。

### Inputs / Fields

底部 composer 是 16px 圆角的暖白输入容器，焦点时边框变深；发送按钮使用青色与 SVG 上箭头。输入必须有程序化标签，错误文案说明问题与恢复，不能只靠颜色表达。陪伴输入与气泡分开，长回复在滚动窗口内阅读，任何宽度下都不能把输入或气泡顶出视口。

### Navigation

左栏按“她 / 记录 / 工作 / 管理”分组。记忆生态展示七日新增柱、活跃 / 淡出 / 休眠 / 契约计数和真实沉默间隔；柱高只表示每日新增，不冒充历史权重曲线。桌面常驻，1180px 以下压缩，680px 以下离屏并可Esc 收回。

### Inspector Drawer

“观察窗”默认关闭，`aria-expanded` 与可见状态一致；打开后选择上下文签，关闭或 Esc 归还焦点。工作过程已经在工作表面中，进入工作时不自动复制到观察窗。

### Companion Scene

人物与场景是主视觉，顶部只保留场景控制，左侧导航与右侧观察窗都是临时抽屉。字幕 / 历史 / 输入分区保留明确间距；声音配置未就绪时保持安静，不偷偷启用本地兜底。

## Do's and Don'ts

### Do:

- **Do** 用真实接口数据驱动记忆生态、记忆摘要、注意力与工作产物。
- **Do** 保持聊天 / 工作 / 陪伴三个明确表面，并用 ARIA tab 语义与键盘操作支持切换。
- **Do** 让观察窗和导航默认收起，关闭时同步 `aria-expanded` 并归还焦点。
- **Do** 在 1440、1280、1024 与窄屏检查真实长内容、表格、气泡和输入边界。
- **Do** 使用一致的内联 SVG 图标、可见焦点、主题化选择 / 光标 / 滚动条与 reduced-motion 规则。
- **Do** 保持离线自包含，不引入外部字体、CDN 或图床。

### Don't:

- **Don't** 把青色当通用装饰色，或把琥珀色撒到非工作、非注意内容上。
- **Don't** 把当前衰减值画成逐日历史，或用空数据伪造生态柱。
- **Don't** 用 Unicode 符号、emoji 或外链图标包替代统一图标系统。
- **Don't** 用装饰性玻璃、渐变文字、硬边块影或假材质制造“高级感”。
- **Don't** 让工作过程同时出现在工作列与默认观察窗里。
- **Don't** 在陪伴表面让导航常驻，或让气泡与输入失去间距、超出视口。
