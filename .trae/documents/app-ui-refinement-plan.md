# 应用本体 `#/app` 界面精修计划

## Context

用户要求对 `http://localhost:5174/#/app`（上传 / 配置 / 面试 / 复盘全流程）做详细美化。已确认方向：**精修现有风格**——保持纸白 + 靛蓝 accent + 教练绿，不换主色、不做深色模式、不引入首页 `#/` 的营销光效；范围覆盖面试页、上传+配置页、复盘页、外壳与弹窗；同时一并修上一轮审查发现的体验问题。

现状问题（已实测/已读代码确认）：
- **设计系统缺口**：`tailwind.config.js` 只有 6 个颜色 + 2 个阴影，没有圆角/字号/间距 token；圆角（11/12/14/16/18/20/22/24px）与字号（10–42px 任意值混用）全靠硬编码；散落硬编码 hex（`#5157d9`×18、`#fafafb`×14、`#80848d`×9、`#e2e3f7`×8 等）。
- **层级与状态表达弱**：配置页 h1(16px) < h2(18px) 层级倒置；面试页左面板 8 组元素无分组；状态胶囊 4 态仅靠底色区分；复盘页 8–10 张同款卡仅靠间距区分；进度表达重复 4 套（header 步骤条 / 移动端条 / 侧栏「练习流程」/ `STEP 01` 文本）。
- **体验问题**：聊天区固定 `h-[420px]`；多处触控目标 <44px（32/28/36/40px）；低对比文字 `#8a8e97`(≈3.29:1)、`#80848d`(≈3.46:1)；动效使用布局属性（行走 `left`、满意度条 `width`）与每帧 `filter`（`.avatar-rgb-ring` 的 blur+hue-rotate）；面试官头像 10 张 1920² JPG（224–316KB）显示仅 200px；三个弹窗缺 Escape/初始聚焦/焦点陷阱。

目标产出：统一 token 与组件类、四页层级重做、状态与空态表达清晰、体验问题修掉，视觉与现有品牌一致。

## 阶段 A：设计系统收敛

**`web/tailwind.config.js`**（全部放 `theme.extend`，不覆盖 Tailwind 默认 `text-sm/xs` 阶梯）：
- `colors` 语义补充：`surface-2:#fafafb`、`track:#eceef2`、`line-2:#d5d7de`、`ink-2:#303239`、`ink-disabled:#d9dbe0`、`text-subtle:#5f636e`、`accent-soft:#f6f6fd`、`accent-line:#e2e3f7`、`coach-soft:#eef7f0`、`coach-line:#dcebe3`、`coach-ink:#1d5e47`、`danger:#a74e4e`、`danger-strong:#842f2b`、`danger-soft:#f9eeee`、`danger-line:#e8cfcf`、`warn:#72491b`、`warn-soft:#fffcf6`、`warn-line:#ead8bc`
- `borderRadius`：`panel:24px` / `card:20px` / `inset:16px` / `control:12px`
- `fontSize`：`3xs:10px/1.4`、`2xs:11px/1.5`、`chat:13px/1.75`
- `spacing`：`11:44px`（触控下限）、`13:52px`
- `boxShadow`：新增 `accent: 0 8px 24px rgba(81,87,217,.22)`
- `container`：`app:1440px`

**`web/src/index.css`** 新增 `@layer components` 组件类：`.oc-panel`（`rounded-panel border border-line bg-white shadow-card`）、`.oc-card`、`.oc-inset`、`.oc-btn` / `.oc-btn-primary` / `.oc-btn-ghost`、`.oc-chip`、`.oc-field`、`.oc-section-title`、`.oc-dialog`。

**hex → token 映射**（改写时按此替换，不再新增裸 hex）：
`#fafafb`→`surface-2`；`#f8f8fd/#f6f6fd/#f0f0ff`→`accent-soft`；`#e2e3f7/#e3e5f4/#e5e6f5`→`accent-line`；`#80848d/#8a8e97/#8d9099/#b1b3ba`→`text-subtle`；`#d5d7de/#cfd1d8`→`line-2`；`#d9dbe0`→`ink-disabled`；`#eceef2/#f0f1f3`→`track`；`#f9eeee/#fffafa`→`danger-soft`；`#d5aaaa/#a3504c`→`danger-line`；`#a74e4e/#c0504d/#b34848/#d06666/#c25b5b`→`danger`；`#eef7f0/#e7f3ed/#eef8f2/#f3f9f6`→`coach-soft`；`#dcebe3`→`coach-line`；`#1d5e47/#426854`→`coach-ink`；`#fffcf6/#ead8bc/#72491b`→`warn-*`；`#303239`→`ink-2`；`#111319`→`bg-ink/35`（遮罩）。

涉及文件：`App.jsx`、`components/{UploadStage,ConfigureStage,InterviewStage,ReportStage,ConfirmDialog,SettingsModal,PracticeHistory,VoiceControls}.jsx`（`ReportStage.jsx` 顶部已有 `panel/primary/secondary` 常量，改成引用组件类即可整页收敛）。

## 阶段 B：外壳与进度表达

`web/src/App.jsx`：
- 进度只保留 **header 步骤条**一处；删除 `main` 内 `lg:hidden` 移动条（L243–246）与侧栏「练习流程」卡（L164–182），改为 header 内 `xl:hidden` 的紧凑胶囊（同一 `steps` 数据两种密度）。
- 侧栏 `<1280px` 消失 → 侧栏内容改为「本次练习摘要」（简历/语境/难度/轮数，已在 L150–161），保留 `hidden xl:block`。
- header 图标按钮 `h-9`→`min-h-11`；logo `rounded-[11px]`→`rounded-control`；footer `text-[#80848d]`→`text-subtle`；`max-w-[1440px]`→`container` 工具类。

## 阶段 C：上传页 + 配置页

`UploadStage.jsx`：单卡→`.oc-panel`；hero 与下半统一 `px-6 py-8 sm:px-10 sm:py-10`；删除 `STEP 01` 文本改「步骤 1 / 2」chip；拖拽区 `rounded-[18px] border-[#d5d7de] bg-[#fafafb]`→`rounded-inset border-line-2 bg-surface-2`，并加拖拽悬停态；示例条→`rounded-control`；CTA 阴影→`shadow-accent`；错误行 `role="alert"` + `danger` token；粘贴提交/历史简历/示例条按钮 `min-h-11`。

`ConfigureStage.jsx`：修层级倒置——页首补真正 `h1`「面试准备」，原 h1/h2 统一 `text-lg font-bold`；4 卡→`.oc-panel p-6 sm:p-8`；语境选项卡选中态由 `ring-1` 改为 `border-accent + bg-accent-soft + 勾选图标`（不只靠颜色）；难度 5 项移动端 `grid-cols-2`；`VoiceControls` 的 `details`（`rounded-xl bg-[#fafafb]`）统一为 `.oc-inset`；提取/移除/使用建议原文等按钮 `min-h-11`。

## 阶段 D：面试页（核心）

`InterviewStage.jsx`：
- 左面板 8 组元素合并为 3 组，组间 `border-t border-line pt-4` + `text-2xs uppercase tracking` 小标题：①身份（头像 + 性别切换 + 姓名 + 难度 chip）②状态（满意度条 + 状态胶囊 + 本场已答）③语音设置。
- 状态胶囊 4 态除底色外补图标与描边（`recording` 用 `danger-soft + border-danger-line`），不再只靠颜色。
- 头像 ring 色→`ring-danger` / `ring-line`；性别切换 `min-h-[32px]`→`min-h-11`。
- 右卡四段（头部 / 聊天 / 威威条带 / 输入底带）统一 `px-5 sm:px-7`；气泡圆角统一 `rounded-inset` + 单角 4px；`重播题目`、`停止朗读`、提示按钮 `h-[40px]`→`min-h-11`。
- 聊天区自适应：右卡改 `flex flex-col lg:h-[clamp(520px,calc(100dvh-8.5rem),860px)]`，聊天区去掉 `h-[420px]` 改 `min-h-[300px] min-h-0 flex-1 overflow-y-auto`，威威条带与输入底带加 `shrink-0`。**`ref={chatRef}` 必须仍指向该 overflow 容器**（`useInterview.js` L210 依赖 `scrollTo({ top: scrollHeight, behavior: 'smooth' })`），`min-h-0` 不可省。
- 保留 L220 的 `<p className="sr-only" role="status">` 播报区（位置仍在聊天容器前）。

## 阶段 E：复盘页 + 弹窗

`ReportStage.jsx`：三档层级——①绿色结论横幅（保留）②主体卡 `.oc-panel`（评分画像 / 优先练习 / 逐轮问答）③次级内容（岗位覆盖 / 简历素材 / 教练提示）改为无阴影 `border-line` 卡或 `border-t` 分组；加载 / 错误 / 未评估统一为轻量「状态条」而非同权重卡。雷达 SVG 硬编码 `#e4e6ee/#5157d9/#6b7280` 改 `currentColor`/CSS 变量，标签 `fontSize 11` 小屏会缩到 <11px → 给 svg `min-w-[200px]`。岗位覆盖 3 态由纯文字改 chip + 图标（`coach-soft`/`warn-soft`/`surface-2`）；`#846632`→`warn`。按钮 `min-h-10`→`min-h-11`。

弹窗：`ConfirmDialog.jsx` / `SettingsModal.jsx` / `PracticeHistory.jsx` 统一 `.oc-dialog`、按钮 `min-h-11`；前两者补 Escape + 初始聚焦 + Tab 循环，**复用 `ResumeAgent.jsx` L878–894 已有实现**（抽到 `web/src/lib/dialogFocus.js`）；`PracticeHistory` 用原生 `<dialog>`（已含 Escape 与焦点陷阱），只补初始聚焦。

## 阶段 F：体验修复与资产

- **低对比**：`#80848d/#8a8e97/#8d9099/#b1b3ba`（textarea placeholder、footer、分隔标签、侧栏 Flow）统一 `text-subtle #5f636e`（≈5.9:1）。
- **动效**（`index.css`，全部保留/补 `prefers-reduced-motion` 分支）：
  - `.avatar-rgb-ring`：关键帧删除 `hue-rotate`，只留 `transform: rotate`，`filter: blur(7px)` 保持静态（模糊只栅格化一次）。
  - `.rgb-bar`：渐变移到伪元素，用 `transform: translateX` 承载流光，外层 `overflow-hidden`。
  - 行走：`animate={{ left: [...] }}` → `x`，用 ResizeObserver 测条带容器宽减按钮宽得到像素行程（`x` 百分比基准是自身宽度，不能直接沿用 `82%`）；测不到宽度时不行走。
  - 满意度条 `width` 过渡：低风险、收益小，**保留现状**（复盘页 5 条横条同理）。
- **头像压缩**：新增一次性脚本（临时文件，不入库）用 sharp（已在 devDependencies）把 `web/public/avatars/interviewer-*.jpg`（10 张 1920²）输出 640×640 WebP q80，预计单张 30–60KB；`InterviewStage.jsx` L90 的 `.jpg`→`.webp`；旧 JPG 移到 `web/assets-src/avatars/` 保留备份。`server/staticWeb.mjs` 的 `TYPES` 已含 `.webp`、`ASSET_DIRS` 已含 `avatars`，**无需改服务端**（全仓仅此一处引用头像）。

## 风险

1. 自动滚动：`chatRef` 必须仍是 overflow 容器且带 `min-h-0`，否则新消息不再滚到底。
2. 无障碍播报区与 reduced-motion 降级不可删。
3. 不覆盖 Tailwind 默认字号阶梯（否则全站 `text-sm/xs` 变化）。
4. `npm test` 188/188 为逻辑/服务端测试、不覆盖 JSX 类名，改样式本身零风险；但不要动 `server/` 与 `public` 根文件白名单。
5. 聊天区高度改动会影响威威条带在小屏的堆叠，需在 375px 实测。

## 验证

- `npm test` 仍 188/188；`npm run build` 成功且 chunk 警告不新增，`dist/avatars` 体积明显下降。
- 5174（dev）逐页目视 token 生效；8081（`node scripts/serve-local.mjs`，需 `OFFER_CATCHER_SERVE_WEB=1`）确认头像 200 + `Content-Type: image/webp`。
- 检查点：header 进度仅一处；1440/1280/1024/375 四档布局；配置页标题层级；左面板 3 分组 + 状态胶囊图标描边；复盘三档层级且雷达标签 ≥11px；所有可点元素实测 ≥44px；聊天区在 1280/375 下自适应且新消息仍自动滚到底；`prefers-reduced-motion` 开启时流光/光环/行走/抖动全静止；三个弹窗 Escape/初始聚焦/Tab 循环；`rg '#[0-9a-f]{6}' web/src --glob '!showcase/**'` 只剩 SVG 必要处。
