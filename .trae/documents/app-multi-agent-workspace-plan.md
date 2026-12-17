# #/app 多 Agent 工作台改造计划

## Context

用户要把应用本体 `#/app` 改造成 IDE 风格的多 Agent 编排工作台：左侧任务列表 + 中间对话流 + 右侧上下文面板，输入框发送消息时由**主控 Router 自动分发**给项目已有的 3 个 Agent（简历Agent / 面试官Agent 林悦 / 复盘教练Agent），并直观展示当前 Agent 与协作工作流状态。

已确认的三项决策（必须遵守）：
1. **直接改造 `#/app`**（不新增路由）。
2. **内联 + 转交混合执行**：轻量任务在对话流内联执行；深度流程（完整简历问卷、模拟面试）转交现有完整 UI，结果回流为卡片。
3. **纯大模型路由**：每条消息走 LLM 分类，**不写任何本地关键词兜底路由**；未配置/失败时渲染错误卡 + 重试 + @手动指定 Agent。

现状：3 个 Agent 已存在但靠手动点按钮/走流程切换，无自动路由、无统一工作台。本计划复用现有引擎与 AI 层，不重写面试状态机，不引入新依赖。

## 架构裁决：view 切换（解决「改造 #/app」与「转交现有 UI」的矛盾）

- `Root.jsx` 零改动，`#/app` 仍渲染同一个 `App`。
- `App.jsx` 新增 `const [view, setView] = useState('workspace')`：`workspace` 渲染新 `Workspace`；`classic` 渲染现有 Header + stage 网格 + Sidebar + footer（原 L216-368 整体保留为 classic 分支）。
- **`useInterview()` 保持在 App 顶层调用**（L176-189 不动），两 view 共享同一份状态；`ResumeAgent`/`SettingsModal`/`PracticeHistory`/`ConfirmDialog`/`HireCelebration` 全部留在 App 层（L370-393 不动），modal 覆盖在 workspace 之上。
- 交接 = 切 view / 开 modal（状态机不重建）；回流 = App 层事件写入 workspace 消息流。刷新后默认回 workspace，classic 进度由 `session.js` 恢复，workspace 任务由新 taskStore 恢复，互不干扰。

## 1. 数据结构

### 1.1 Agent 注册表 `web/src/lib/agents/registry.js`（纯数据，无 React 导入，Node 可测）

```js
export const AGENTS = [
  { id:'resume', name:'简历Agent', icon:'FileText', accent:'accent',
    skills:[
      { id:'resume.generate', label:'生成完整简历', mode:'handoff', target:'resume-modal', initialPhase:'chat' },
      { id:'resume.modify',   label:'AI 修改简历', mode:'inline',  exec:'resumeModify' },
      { id:'resume.export',   label:'导出 Word/PDF', mode:'handoff', target:'resume-modal', initialPhase:'history' },
      { id:'resume.history',  label:'历史简历库', mode:'handoff', target:'resume-modal', initialPhase:'history' },
    ]},
  { id:'interviewer', name:'面试官Agent 林悦', icon:'Briefcase', accent:'danger',
    skills:[
      { id:'interview.quick', label:'快速提问/追问练习', mode:'inline', exec:'interviewerQuickQuestion' },
      { id:'interview.hint',  label:'作答思路提示', mode:'inline', exec:'interviewerHint' },
      { id:'interview.full',  label:'完整模拟面试', mode:'handoff', target:'classic-configure', args:['company','role','difficulty'] },
    ]},
  { id:'coach', name:'复盘教练Agent', icon:'Sparkles', accent:'coach',
    skills:[
      { id:'coach.review', label:'复盘最近练习', mode:'inline', exec:'coachReview', args:['entryId'] },
      { id:'coach.advice', label:'针对性建议问答', mode:'inline', exec:'coachAdvice' },
      { id:'coach.report', label:'查看完整报告', mode:'handoff', target:'classic-report' },
    ]},
]
export function getAgent(id) {}
export function getSkill(agentId, skillId) {}   // 校验归属，非法返回 null
export function defaultSkillFor(agentId) {}     // resume→modify, interviewer→quick, coach→review
export function registryPromptFragment() {}     // 供 router system prompt 的紧凑技能清单
export const HANDOFF_TARGETS = ['resume-modal','classic-upload','classic-configure','classic-interview','classic-report','history-report']
```

命名遵守项目记忆（面试官agent 林悦 / 复盘教练agent）。icon 存字符串，UI 层用 lucide 映射表渲染。系统提示词来源：resume→`agentChatLocal.js` runAgentChat 内联 prompt；interviewer→`ai.js#interviewerSystemPrompt`；coach→`ai.js#coachSystemPrompt`。

### 1.2 路由器 `web/src/lib/agents/router.js`

```js
// routeMessage({ message, recentMessages, context, aiSettings, signal })
// context: { hasResume, resumeFileName, interviewStage, practiceCount, lastPracticeTitle }
// 成功: { ok:true, agentId, skillId, mode, reason, args }  mode 一律取自 registry（不信任 LLM）；args 按 skill.args 白名单过滤
// 失败: { ok:false, reason:'not-configured'|'network'|'invalid-output', detail }
```

- LLM 输出契约：`{"agentId":"resume|interviewer|coach","skillId":"<注册表id>","reason":"≤40字中文","args":{}}`，禁止 markdown。
- system prompt：声明「只做分类不执行」+ `registryPromptFragment()` + 当前上下文 + 分发规则（生成/导出/模板/历史简历→resume handoff；改字段/润色→resume.modify；完整模拟面试→interview.full；快速出题/追问→interview.quick；作答思路→interview.hint；复盘/建议→coach.review/advice；完整报告→coach.report；无简历请求面试仍选 interview.full 由执行层引导）+「只输出严格 JSON」。
- 复用 `chatRemote`（ai.js L153），temperature 0、timeout 8000。`isRemoteReady` 为 false → 直接 `not-configured`（**不发请求、不做本地分类**）。剥代码围栏（复用 `agentChatLocal.parseChanges` 同款正则）→ `JSON.parse` → `getSkill` 校验归属 → 失败把原始输出 + 纠正指令**重试一次** → 仍失败 `invalid-output`；网络错误（含 429/超时）重试一次后 `network`。
- `chatRemote` 本身不计面试熔断（计数在 remoteQuestion 等高层包装），router 直接用不污染面试熔断。
- UI 渲染 `router-error` 卡片：错误文案 + 「重试」（重发同一条用户消息）+ 「用 @ 手动指定 Agent」提示。

### 1.3 任务/消息/工作流 `web/src/lib/agents/taskStore.js`（镜像 practiceHistory.js 的 envelope+cap+normalize）

```js
// Task { id, title(≤60字,首条用户消息slice(0,30)), createdAt, updatedAt,
//        context:{ resumeFileName, resumeInfo(仅8可编辑字段), interviewSettings, forcedAgent },
//        messages:[Message](≤200) }
// Message { id, role:'user'|'assistant'|'system',
//   kind:'text'|'document'|'file-change'|'handoff'|'coach-summary'|'question'|'router-error'|'context',
//   agentId?, text?, payload?, createdAt, status?:'pending'|'done'|'error' }
// payload:
//  document     { fileName, fileType:'docx'|'pdf'|'text', name, intent, resumeId?, templateId?, info?, origin }
//  file-change  { changedFields:[{field,label}], reply, info }
//  handoff      { target, agentId, skillId, label, description, args?, status:'pending'|'launched'|'returned' }
//  coach-summary{ id:'coach-summary-current', scores?, overview?, highlights[], improvements[], suggestions[], star?, settings? }
//  question     { question, source:'remote'|'local', tier? }
//  router-error { reason, detail, userMessageId }
//  context      { text }
// Workflow { messageId, steps:[{key:'router',label:'路由',status}, {key:agentId,label:agentName,status}], startedAt, finishedAt }
//   status: 'pending'|'running'|'done'|'error'|'skipped'
```

持久化：key `offer-catcher:workspace-tasks:v1`；envelope `{version:1, activeTaskId, tasks:[]}`；`WORKSPACE_TASK_LIMIT=20`、`MAX_SERIALIZED_LENGTH=1_000_000`、单条 text≤4000、resumeInfo 每字段≤16000。API（均接受可选 `storage` 便于 Node 测试）：`readWorkspaceTasks / upsertWorkspaceTask(按updatedAt降序,quota时剪最旧非活跃) / deleteWorkspaceTask / setActiveTaskId / normalizeTask(导出供测试)`。版本不符→清空；损坏 JSON→空；存储不可用→`{reason:'unavailable'}` 内存态仍可用。与 `offer-catcher-session`、`offer-catcher:practice-history:v1` 三键并存互不写入。

## 2. 新文件清单

```
web/src/lib/agents/registry.js / router.js / taskStore.js
web/src/lib/agents/resumeAdapter.js / interviewerAdapter.js / coachAdapter.js
web/src/components/workspace/Workspace.jsx      容器：任务状态机+路由调度+forwardRef{appendReturn,startHandoff}
web/src/components/workspace/TaskSidebar.jsx    新建任务+任务列表+折叠
web/src/components/workspace/ChatFlow.jsx       按 kind 分发渲染
web/src/components/workspace/MessageCards.jsx   Text/Document/FileChange/Handoff/CoachSummary/Question/RouterError/Context（单文件多导出）
web/src/components/workspace/InputBar.jsx       附件/@picker/模型下拉/语音/发送 + useWorkspaceVoice
web/src/components/workspace/ContextPanel.jsx   右栏四区块
web/src/components/workspace/WorkflowStrip.jsx  Router→Agent 管线状态条
web/tests/agentRegistry.test.mjs / agentRouter.test.mjs / workspaceTaskStore.test.mjs / agentAdapters.test.mjs
```

适配器统一调用上下文与返回：
```js
exec({ message, task, aiSettings:iv.effectiveSettings, summary:iv.summary, stage:iv.stage,
       lockedSettings:iv.lockedSettings, report:iv.report, rounds:iv.roundsRef.current, history:iv.history })
// → { messages:[Message...], contextPatch?:{resumeInfo?,interviewSettings?} }
```

## 3. App.jsx 改造与交接/回流

### 3.1 结构（约 +90 行）
`useInterview()` 整体对象 `iv` 保持顶层挂载；新增 `view` state + `workspaceRef`。渲染：
```jsx
{view==='workspace'
  ? <Workspace ref={workspaceRef} iv={iv} onClassic={()=>setView('classic')}
      onOpenSettings={()=>iv.setSettingsOpen(true)} onOpenHistory={()=>setHistoryOpen(true)}
      onHome={()=>{window.location.hash='#/'}} onHandoff={launchHandoff} />
  : <>{/* 原 Header+main 网格+Sidebar+footer 逐字保留 */}</>}
{/* 原 L370-393 五个 modal/celebration 不动，两 view 共享 */}
```

### 3.2 `launchHandoff(target,args)`（唯一交接入口）
- `resume-modal`：`setPendingSuggestion(null)`；args.initialInfo→ResumeAgent 新 prop；`setAgentPhase(args.initialPhase||'chat')`；**view 保持 workspace**（modal 覆盖）。
- `classic-upload`：`setView('classic')`。
- `classic-configure`：`!iv.summary`→改走 classic-upload 并追加引导卡片；否则 args 预填 `iv.setMode/setCompany/setRole/setDifficulty`，`setView('classic')`。
- `classic-interview`：`iv.lockedSettings && iv.stage==='interview'`→setView('classic')；否则降级 configure。
- `classic-report`：`iv.stage==='report'`→setView('classic')；args.entryId→`setHistoryId(entryId);setView('classic')`（archived 分支原样工作）。
- `history-report`：`setHistoryId(id);setView('classic')`。

### 3.3 回流（结果→workspace 卡片）
- **简历回流**：修改 `onComplete`（L389-392）：`closeAgent(); iv.handleAgentResume(text,name,origin)`（原逻辑 stage→configure）+ `workspaceRef.current?.appendReturn({kind:'document',payload:{fileName:name,fileType:'docx',name:origin?.info?.name,intent:origin?.info?.intent,resumeId:origin?.resumeId,templateId:origin?.templateId,info:origin?.info,origin:'agent'}})`。`appendReturn` 追加卡片 + 把对应 handoff 消息 status 置 `'returned'` + 写 `task.context.resumeInfo`。**不自动切 view**，卡片提供「去面试设置」按钮。
- **面试/复盘回流**：App 新增 effect（`useInterview` 返回面**无 practiceId**，用固定 id upsert 去重）：`iv.stage==='report' && iv.report && !iv.report.insufficient` 时，`appendReturn` 对 `id:'coach-summary-current'` 执行**替换式 upsert**，payload 取 `iv.report` 的 scores/overview/highlights/improvements/suggestions/star + `settings:iv.lockedSettings`；`reportEnhancing` 变化再触发即更新同一卡片。用户结束面试仍在 classic report 页（不打断），classic Header 新增**「返回工作台」**按钮（`view==='classic'` 时显示，`onBackToWorkspace={()=>setView('workspace')}`）。
- **archived 历史**：`PracticeHistory.onOpen` 回调追加 `setView('classic')`；其余 archived 逻辑不动。
- **会话恢复提示**：Workspace 挂载时若 `iv.stage==='interview' && iv.lockedSettings`，追加 system context 卡片「检测到进行中的面试（第 N 轮）」+「继续面试」按钮（→classic-interview），不自动切 view。

## 4. Inline 适配器

### 4.1 resumeAdapter.resumeModify（复用 `agentChat` from lib/api.js）
`agentChat(info,message,history,settings)`→`runAgentChat`→`{reply,info,changedFields,fallback}`（已核实 localApi.js L65）。
fullInfo 获取优先级：① `task.context.resumeInfo` ② `iv.resumeOrigin?.info` ③ `readResumeDraft().draft?.info`（resumeDraft.js）④ `listResumes()[0]`→`getResumeMeta(id).sourceInfo` ⑤ `prefillConfirmedResume(iv.summary)`（confirmedResume.js L14）。全空→引导 text + resume.generate handoff，不调模型。
editHistory = 本任务 agentId==='resume' 最近 12 条 text 映射 `{role,content}`（与 ResumeAgent.submitEdit slice(-12) 一致）。结果：
- `changedFields.length>0`→assistant text(reply) + **file-change 卡片**「简历已更新 · N 个字段更改」，chips 用导出的 `FIELD_LABELS[field]`，按钮「继续修改」「在简历Agent中打开」（→handoff resume-modal `{initialInfo:result.info,initialPhase:'edit'}`）「导出」；`contextPatch.resumeInfo=result.info`。
- `fallback && 无变更`→仅 text + 「配置远程模型」按钮。隐私沿用：只发 8 可编辑字段。

### 4.2 interviewerAdapter
- `interviewerQuickQuestion`：无 summary→引导卡片（上传/简历Agent handoff），**不出题**。有 summary：settings=`task.context.interviewSettings||iv.lockedSettings||{companyMode:'general',difficulty:'auto'}`；tier 由 difficulty 推导（auto 用 `autoTierRange(summary).start`）；先 `remoteQuestion(...)`（ai.js L316）→null 则**本地 `firstQuestion(summary,settings,tier)`**（engine.js，属 Agent 自身本地引擎，非路由兜底）。输出 question 卡片（远程/本地来源 chip）+「开始完整面试」handoff 按钮。
- `interviewerHint`：取本任务最近 question 卡片或 iv.messages 最后一问；`remoteHint(...)`（ai.js L424）→null 则 text 错误提示（与现有「提示失败不计熔断不回退」一致）。

### 4.3 coachAdapter
- `coachReview`：`readPracticeHistory()` 取最新（或 args.entryId）；无记录→引导 text + interview.full handoff。有记录→**coach-summary 卡片**：highlights/improvements/suggestions/star 取 `entry.report`；五维 scores 用 `scoreSession(entry.rounds,entry.settings,entry.report.overview.finalTier,iv.summary,null)` 现算（practiceHistory 持久化不存 scores）；可选增强 `chatRemote`+`coachSystemPrompt()`+转录+本地报告→严格 JSON `{comment,suggestions}`，解析失败重试一次后仅展示本地卡片（执行层允许降级，路由层不允许）。按钮「完整报告」→handoff。
- `coachAdvice`：自由问答，`chatRemote`+`coachSystemPrompt()`+最近练习转录（照抄 remoteCoachNarrative L492 格式）+用户问题→纯文本。无远程→text 提示配置模型（开放式问答无本地引擎，不做规则兜底）。

## 5. InputBar / ContextPanel / WorkflowStrip

**InputBar**（左→右：附件、@picker、模型下拉、语音、发送）：
- 附件：隐藏 `<input type=file accept=.pdf>`→`iv.handleFile(file)`（仅 PDF，解析后台推 classic stage→configure）→追加 context 卡片「已加载简历 {name}」+`task.context.resumeFileName`；失败读 `iv.error`。
- @picker：popover 两组——「指定 Agent」（3 项，选中后输入栏上方出现可关闭 forcedAgent chip，发送跳过 router，workflow router='skipped'）；「添加上下文」（当前简历/最近练习/面试设置，拼入 router context 与适配器入参）。
- 模型下拉：读 `iv.effectiveSettings`，显示 `engineLabel(...)`（ai.js L540）；菜单 本地规则引擎/共享远程模型（cloudActive 才可选）/自定义·{model}/「模型设置…」→onOpenSettings；快捷切换调 `iv.handleSaveSettings(normalizeAISettings({provider:...}))`。**不新增模型预设**（与 SettingsModal 一致）。
- 语音：`useWorkspaceVoice`——`asrSupported` 门禁；`createRecognizer({onResult,onEnd,onError,shouldContinue,onActivity})`（speech.js L29），settle 用 `mergeSpeechDraft`、错误用 `speechErrorMessage`（照抄 useInterview L721-762 settle 结构，但**完全独立实例**，不触碰面试 interaction/recording）。录音中发送禁用；卸载 `abort()`；`iv.recording` 为 true 时禁用。
- 发送：busy 禁用；Enter 发送 / Shift+Enter 换行；发送后清空 draft/interim。

**ContextPanel**（IDE 条目适配，浏览器/终端无映射→替换为面试数据）：
| IDE 原条目 | 工作台条目 | 内容 |
|---|---|---|
| 任务摘要 | 任务摘要 | 活跃任务标题/消息数/最近 Agent/上下文 chips |
| 文件 | 文件 | 当前简历 `iv.fileName` + `listResumes()` 前 5（复用 ResumeAgent 历史卡 L1147 紧凑样式）+ 本任务 document 汇总 |
| 代码变更 | Agent工作流 | 3 Agent 行（icon/name/idle·running·done + 最近技能）；当前消息 WorkflowStrip「路由→Agent」两段 chip 管线 |
| 终端 | 面试数据/历史 | classic stage 徽章/answerCount/满意度/最新 report 五维迷你条/历史条数 +「查看历史」+「经典全屏视图」 |

**布局**：`lg:grid-cols-[240px_minmax(0,1fr)_300px]`；左栏 <lg 抽屉（top bar PanelLeft 按钮），右栏 <xl 抽屉；中栏 `flex flex-col h-screen`，ChatFlow `flex-1 overflow-y-auto chat-scroll`（index.css L179），InputBar 底部固定。气泡复用 ResumeAgent 模式（Agent 侧 bg-paper rounded-[14px] rounded-tl-[4px] + Bot 头像按 accent 着色；用户侧 bg-ink text-white rounded-tr-[4px]）。卡片统一 `.oc-card/.oc-inset/.oc-chip/.oc-btn`，字号 text-chat/2xs，圆角 token。WorkflowStrip 状态色 running=accent/done=coach/error=danger/skipped=muted，framer-motion + `useReducedMotion`。

## 6. 对现有文件的增量改动（全部向后兼容）

1. `App.jsx`：§3 重构。
2. `agentChatLocal.js`：`const FIELD_LABELS`→`export const FIELD_LABELS`（一行，file-change 卡片需要）。
3. `ResumeAgent.jsx`：新增可选 prop `initialInfo`；open effect（L447-457）加 `!pendingSuggestion && initialInfo` 分支→`setInfo(initialInfo);setPhase('edit')`（跳过问卷直达 AI 修改）。不传时行为逐字不变。
4. `index.css`：如需抽屉动画追加少量 class（复用现有 token，不改已有规则）。

## 7. 有序实施步骤

1. `registry.js` + `agentRegistry.test.mjs`（纯数据先立契约）。
2. `router.js` + `agentRouter.test.mjs`（fetch mock，验证重试/无兜底）。
3. `taskStore.js` + `workspaceTaskStore.test.mjs`（照抄 practiceHistory 骨架）。
4. `agentChatLocal.js` 导出 FIELD_LABELS；跑现有 agentChat 测试确认无回归。
5. 三个 adapter + `agentAdapters.test.mjs`。
6. `ResumeAgent.jsx` 加 `initialInfo` 可选 prop。
7. workspace 组件自底向上：MessageCards→WorkflowStrip→TaskSidebar→ChatFlow→InputBar(含 useWorkspaceVoice)→ContextPanel→Workspace(forwardRef appendReturn)。
8. `App.jsx` view 切换 + launchHandoff + onComplete/report 回流 effect + classic Header「返回工作台」+ PracticeHistory.onOpen 切 view。
9. `npm test`（188+新增全绿）、`npm run build`。
10. 5174 dev 手动走查 §8 清单；8081 共享代理路径验证。

## 8. 测试与验证

**单元测试**（node --test，镜像 `web/tests/agentChat.test.mjs` 的 `useFetch(t,impl)` 与 `practiceHistory.test.mjs` 的 `memoryStorage({limit})`）：
- registry：id 唯一；skill mode∈{inline,handoff}；handoff 必有合法 target；inline 必有 exec；getSkill 跨 agent 拒绝；registryPromptFragment 含全部 skillId；defaultSkillFor 三 agent 有效。
- router：未配置→not-configured 且 fetch 零调用；围栏 JSON 解析；非法 agentId/skillId 归属/mode 以 registry 为准；首次坏输出→重试一次成功（断言 fetch 2 次 + 纠正消息）；两次坏→invalid-output；网络错误重试一次→network；args 白名单过滤。
- taskStore：缺失/损坏/版本 99→空且不覆盖原值；normalize 截断（title/text/messages 上限、未知 kind 丢弃、resumeInfo 仅 8 字段）；upsert 按 updatedAt 排序、createdAt 保留；quota 剪最旧非活跃；delete 幂等；activeTaskId 读写；SecurityError→unavailable。
- adapters：resumeModify 五级 fullInfo 优先级（mock localStorage+fetch）；changedFields→file-change 形状；无简历→引导不调模型；interviewerQuickQuestion 远程失败→本地 firstQuestion；无 summary 不出题；coachReview 无历史→引导/有历史→含现算 scores。

**回归**：`cd web && npm test` 现有 **188 全绿** + 新增；`npm run build` 通过且 chunk 警告不新增。

**手动验证**（`npm run dev` 5174）：纯 LLM 路由三 agent 分发；断网/未配置错误卡 + 重试 + @强制；简历 handoff→问卷→回流文档卡；inline 改字段→file-change 卡；面试 handoff→classic→结束→回流教练卡；返回工作台；archived 历史；刷新双恢复；移动端抽屉；reduced-motion。8081 后端按项目记忆需 `OFFER_CATCHER_SERVE_WEB=1`+`ADMIN_PASSWORD`+`OFFER_CATCHER_RENDER_RESUME=1` 启动后验证共享代理路由（/api/ai/chat）。

## 9. 风险与对策

| 风险 | 对策 |
|---|---|
| useInterview 跨 view 常驻，session 保存 effect 在 workspace 下仍运行 | 期望行为（classic 进度不丢）；workspace 严禁调用 submitAnswer/toggleMic/startInterview 等面试副作用，面试交互只发生在 classic |
| workspace 语音与面试语音抢麦克风 | 独立 recognizer 实例；打开 classic 面试时 workspace 卸载自动 abort；iv.recording 为 true 时禁用 |
| 纯 LLM 路由离线 | 错误卡 + 重试 + @picker 强制（跳过 router）；**不写关键词兜底**；inline 执行层本地引擎属 Agent 自身能力，与路由无关 |
| remoteQuestion/remoteHint 共享熔断器 | classic startInterview 已调 resetRemoteBreaker()（L347），交接即重置 |
| ResumeAgent modal 覆盖 workspace | z-50 fixed 已验证；body minWidth 修正 effect 自带恢复；关闭 flushDraft 不影响 workspace 任务 |
| inline 修改与 ResumeAgent 草稿双源 | workspace 改 task.context.resumeInfo，不写 resume-draft 键；「在简历Agent中打开」经新 initialInfo prop 显式传递 |
| report 回流重复卡片 | 固定 id 'coach-summary-current' 替换式 upsert；reportEnhancing 期间只更新不新增 |
| 移动端 / reduced-motion / 无新依赖 | 左右栏抽屉化、输入栏折行、模型下拉缩 icon；动画全走 useReducedMotion + 现有 framer-motion；图标仅 lucide 现有导出 |

## 关键文件
- `web/src/App.jsx`（view 切换、交接/回流唯一枢纽）
- `web/src/hooks/useInterview.js`（返回面 L968-983、confirmEnd/generateReport/handleAgentResume 回流源）
- `web/src/lib/ai.js`（chatRemote/isRemoteReady/coachSystemPrompt/interviewerSystemPrompt/remoteQuestion/remoteHint/engineLabel 复用层）
- `web/src/lib/agentChatLocal.js`（runAgentChat 执行路径 + FIELD_LABELS 导出）
- `web/src/lib/localApi.js`（agentChat L65 签名）
- `web/src/lib/practiceHistory.js`（taskStore 的 envelope/cap/normalize/quota 模板）
- `web/src/lib/confirmedResume.js`（prefillConfirmedResume L14 / interviewResumeOrigin L79）
- `web/src/lib/speech.js`（asrSupported/createRecognizer/mergeSpeechDraft/speechErrorMessage）
