# 面试官模式人格化 + 流式输出 + 男声 实施计划

## Context
用户要求：①优化五档面试官模式人格——地狱档毒舌，回答不满意就说「对不起，下一位」；**用户已确认：说完淘汰话术后继续追问，不结束面试**（再给一次机会）；其余各档也要有区分度。②面试官回复适合流式输出。③TTS 换正常男声。

现状（已读代码确认）：
- 远程出题已有 SSE 流式：[ai.js](file:///c:/Users/admin/Desktop/Offer%20Catcher/web/src/lib/ai.js) `chatRemoteStream` + `partialQuestion`；[useInterview.js](file:///c:/Users/admin/Desktop/Offer%20Catcher/web/src/hooks/useInterview.js) `remoteQuestion(... onStream)` → `streamingText`；[InterviewStage.jsx](file:///c:/Users/admin/Desktop/Offer%20Catcher/web/src/components/InterviewStage.jsx#L148-L172) thinking 态流式气泡。**本地兜底路径（followUp/firstQuestion）瞬间整段出现，无流式**。
- 人格仅体现在远程 prompt 一句 style 与本地问句措辞；**没有逐轮点评话术**；地狱档 prompt 现写「绝不讽刺」，需反转。
- [speech.js](file:///c:/Users/admin/Desktop/Offer%20Catcher/web/src/lib/speech.js) `pickChineseVoice` 取第一个 zh 声音（Windows 默认女声 Huihui/Xiaoxiao）。
- 后端 server/index.mjs 只做简历 Agent，面试调用浏览器直连远程 API，**无需改后端**。

## 改动

### 1. engine.js — 人格话术与反应点评
- `DIFFICULTIES` desc 人格化：novice「鼓励型导师 · 温和引导 · 建立信心」；medium「专业稳重 · 标准节奏 · 适度追问」；senior「严肃犀利 · 深挖原理 · 连续施压」；hell「毒舌高压 · 不满意就『对不起，下一位』· 极限追问」。auto 不变。
- 新增导出 `HELL_PASS_LINE = 70` 与 `interviewerReaction(tier, quality, roundIndex)` → 返回短点评字符串（单气泡前缀）：
  - 分档：good = score≥70 且非 evasive/stuffing；bad = evasive || stuffing || score<50；mid = 其余。
  - tier1：鼓励（好「不错，就是这个状态！」/中「没关系，慢慢来」/差「别灰心，换个你熟悉的角度」），永不淘汰话术。
  - tier2：专业克制（好「嗯，清楚，继续。」/中「明白了，但细节还不够。」/差「这个回答有点空泛。」）。
  - tier3：严肃犀利（好「勉强过关，别得意。」/中「就这？我要听原理和取舍。」/差「你这是在浪费我们双方的时间。」）。
  - tier4：good→毒舌肯定（「哼，还算有点东西，别高兴太早。」）；mid/bad→毒舌+「对不起，下一位。」+「再给你一次机会，」引导（**继续追问，不结束**）。
  - 每档每带 2–3 条池，按 roundIndex 轮换避免连续重复。
- `firstQuestion` 开场人格化：tier4 开场毒舌声明（「先说好，我说话难听，答得不好我会直接说『对不起，下一位』。」）；tier3 更严肃；tier1/2 保持。

### 2. ai.js — 远程 prompt 人格化
- `interviewerSystemPrompt` style map 四档改写：1 鼓励导师；2 专业稳重；3 严肃犀利；4 毒舌刻薄、允许讽刺施压但不得 vulgar 人身侮辱，不满意时先毒舌点评（含「对不起，下一位」）再给一次机会。删除「绝不讽刺」。
- `remoteQuestion`：tier4 且上一轮本地质量不满意时，user 消息追加「刚才回答不满意：再给一次机会，追问更具体、更基础一点」。

### 3. useInterview.js — 反应前缀 + 本地流式
- `submitAnswer` 评估后（effectiveQuality 已含远程分）：`reaction = interviewerReaction(roundTier, effectiveQuality, roundsRef.current.length)`。
- 最终 AI 消息 `text = reaction + 下一问`（单气泡；reaction 以。/，结尾拼接自然）。`currentQRef`/`asked` 仍只存问题本身（去重、追问不受影响）；`speak` 读合并全文；`replayQuestion` 自然兼容。
- **本地兜底流式**：followUp 得到问题后，拼 reaction，用 `wait(16)` 逐字 typewriter 写入 `streamingText`（每步校验 session id），再落消息。远程路径保持现有 onStream 流式问题，reaction 随气泡落定出现。
- 不新增结束/淘汰逻辑；demo、会话持久化、自动调档、满意度流程均不变。

### 4. speech.js — 男声优先
- `pickChineseVoice(role)`：interviewer 优先 `MALE_RE = /(kangkang|yunxi|yunyang|yunjian|yunfeng|yunye|male|男)/i` 且排除 `FEMALE_RE = /(huihui|xiaoxiao|yaoyao|xiaoyi|yunxia|female|女)/i`；回退非女声 zh → 任意 zh。coach 保持原逻辑。
- 导出 `getInterviewerVoice()` 供验收读取当前选声。

### 5. 测试
- [engine.test.mjs](file:///c:/Users/admin/Desktop/Offer%20Catcher/web/tests/engine.test.mjs) 增：各档反应分档区分；hell mid/bad 含「对不起，下一位」、good 不含；novice 永不淘汰话术；轮换不连续重复。
- [ai.test.mjs](file:///c:/Users/admin/Desktop/Offer%20Catcher/web/tests/ai.test.mjs) 增：tier4 prompt 含「毒舌」且不含「绝不讽刺」。
- 复用现有 `wait/uid`（utils.js）、`partialQuestion/chatRemoteStream`（ai.js）、streamingText UI（InterviewStage）。

## 验证
1. `cd web && npm test`（现有 110 例 + 新增全过）、`npm run build`。
2. 浏览器验收（dev 5180 已在后台运行；浏览器工具只能经 Exec `await tools.browser_*` 调用，截图用 Read 读 screenshot_uri）：
   - 页面动态 `import('/src/lib/pdf.js')` 取 `SAMPLE_RESUME_TEXT/parseResume` + `import('/src/lib/session.js')` `saveSession` 注入 configure 会话，选地狱档开始（本地引擎路径，无密钥）。
   - 发送敷衍答「不知道」→ 气泡含「对不起，下一位」且面试继续（waiting + 下一问）；观察 streamingText 逐字增长（本地 typewriter）。
   - 发送高质量答 → 毒舌肯定前缀。
   - `import('/src/lib/speech.js')` `getInterviewerVoice()` 名称为男声（Yunxi/Kangkang 等）。
   - 自动演示回归：满意度满 100 庆祝正常。
