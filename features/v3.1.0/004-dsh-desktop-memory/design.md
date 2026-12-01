# Design: 桌面端（企业版客户端）「对话」入口接入长期记忆

**关联**: [spec.md](./spec.md) · [tasks.md](./tasks.md)
**版本**: v3.1.0
**最后更新**: 2026-12-01（本文档为骨架初稿，尚未经用户 ★ 确认）

> 基线：分支 `feat/3.1.0-004-dsh-desktop-memory` ← `upstream/release` @ `5afdb461e4`（2026-12-01）。分支名与仓库约定 `feat/3.1.0/{NNN}-{name}` 的差异仅因个人 fork 已存在 ref `feat/3.1.0`，GitHub 无法同时存在 `feat/3.1.0` 与 `feat/3.1.0/...`；合入上游前需按约定重命名。
> 桌面端侧仓库：`dataelement/bisheng-desktop`（毕昇桌面端 / 企业版客户端），基线 `V1.4.0-ui` @ `24426afc`。

---

## 1. 目标与非目标

- **目标**：让毕昇桌面端企业版客户端「对话与工作」tab 的**「对话」**入口用上已经上线的 F132 长期记忆——每轮请求带常驻记忆，每轮结束沉淀经验——且不破坏 bisheng 客户端既有四个场景的记忆行为。
- **非目标**：
  - 不在桌面端引入 agent 运行时、工具循环或子代理（这条链路是模型透传）。
  - 不给模型挂记忆工具（`memory_write` / `memory_search`）。
  - 不做桌面端记忆管理界面（另立 feature）。
  - 不改助手、工作流、开放 API 场景。

---

## 2. 关键约束

| # | 约束 | 出处 | 对方案的影响 |
| :--- | :--- | :--- | :--- |
| C1 | 桌面端「对话」走平台 `/api/v1/dsh/chat/completions`、`/api/v1/dsh/responses`，**直连模型透传**：没有 agent 运行时、没有工具循环 | `src/backend/bisheng/dsh/api/endpoints/models.py:96`、`:106`；`src/backend/bisheng/dsh/domain/services/model.py`（`llm_builder` / `PreparedStream` / `DshChatAdapter`） | 记忆只能**服务端注入**，不能靠模型调用工具 |
| C2 | 桌面端请求携带完整历史消息，会话标识是客户端给的 `conversation_id`（审计上下文里的元数据） | `src/backend/bisheng/dsh/domain/schemas/conversation.py`（`ConversationHint`） | 轮次消息可从请求体取，不必依赖服务端会话表 |
| C3 | F132 记忆以 `chat_id` 为键，登记时校验会话归属；既有四个场景的会话都落在 `MessageSession` / `Message` | `src/backend/bisheng/memory/domain/services/gate.py`（`MemoryGate.open` / `resolve`）；`src/backend/bisheng/dsh` 内 `git grep MessageSession` 无命中 | 桌面端会话**不在** `MessageSession`，登记路径要另接 |
| C4 | 记忆归属主体必须是自然人用户 | F132 决策 6；`src/backend/bisheng/memory/domain/services/gate.py`（`int(login_user.user_id)`） | 桌面端用 `DshPrincipal.user_id`，**不可**用会话 `user_id`（服务账号的 `compatibility_user_id` 是资源所有者） |
| C5 | 常驻记忆上限：条数 60 / 字符 6000；经验类 20 / 2000；常驻块只有 fact 与 preference | `src/backend/bisheng/memory/domain/config.py:22-25`；`src/backend/bisheng/memory/domain/services/resident.py:36-37`、`:78` | 装配直接复用既有上限与裁剪，不新造规则 |
| C6 | 场景枚举 `SCENE_DAILY` / `SCENE_LINSIGHT` / `SCENE_ASSISTANT` / `SCENE_WORKFLOW`，另有 `SCENE_MANUAL`；常驻块按 `scene_class`（`chat` / `linsight`）分流 | `src/backend/bisheng/memory/domain/ports.py:15-20`；`resident.py:36-37` | 桌面端是**新场景**，要新增 scene / scene_class 并同步既有取数逻辑 |
| C7 | 应用开关与用户开关共同决定是否启用；助手与工作流的开关分别来自助手设置与工作流开始节点参数 | `src/backend/bisheng/memory/domain/services/app_switch.py` | 桌面端的"应用开关"来源要定：桌面端没有助手/工作流实体 |
| C8 | 记忆整理是"模型提议、程序裁决"，写前过 `guard`（长度、类型、密钥、证件号、银行卡、高熵串） | `src/backend/bisheng/memory/domain/services/{consolidation_prompt,consolidator,guard}.py` | 桌面端复用同一套裁决与校验，不另写提炼规则 |
| C9 | 全局架构铁律与版本级不变量不可违反 | `docs/constitution.md`；`features/v3.1.0/release-contract.md` | 新增场景与端点需在 release-contract 表 1 / 表 3 登记 |
| C10 | 桌面端对话正文落在 **加密** 的审计对象存储（`EncryptedAuditStorage`），读取需走 `DshModelAuditBodyAccessService` 的授权与解密路径 | `src/backend/bisheng/dsh/infrastructure/model_audit_storage.py:65-72`；`src/backend/bisheng/dsh/domain/services/model_audit_body_access.py:23-40` | 轮后异步整理要多一次对象存储读取与解密，且必须复用既有授权路径，不能另开直读 |

---

## 3. 方案对比与选定

### 决策 1：记忆以什么方式进入桌面端对话

- **备选**：
  - A. **服务端注入**：平台在调用模型前装配常驻记忆，拼进模型输入的 system 段。
  - B. **模型工具**：把 `memory_search` / `memory_write` 作为工具暴露给桌面端。
  - C. **客户端注入**：桌面端自己拉记忆再拼进请求。
- **选定**：A
- **原因**：C1（透传链路无工具循环）否掉 B——挂了模型也不会调用；C 破坏"平台是记忆唯一权威"且需要额外的 DSH 鉴权端点。A 与既有场景的做法同构（既有场景也是服务端把常驻块拼进系统消息）。
- **何时该重新考虑**：若桌面端链路将来升级为带工具循环的 agent 运行时，再评估 B。

### 决策 2：桌面端对话的"会话"落在哪里

- **备选**：
  - A. **新增 DSH 桌面场景的记忆会话**：以 `conversation_id` 为会话键，单独记录轮次与水位，整理时从本轮请求/审计内容取消息。
  - B. **双写 `MessageSession` / `Message`**：桌面端对话额外写入客户端会话表，复用现成整理链路。
- **选定**：A
- **原因**：C3 表明桌面端会话与客户端会话表是两套东西；B 会把桌面端会话混进客户端会话表，污染 bisheng 客户端的历史与统计，并引入跨模块双写的一致性风险。A 语义干净，代价是整理链路要新增一个消息来源。
- **何时该重新考虑**：若桌面端场景将来要求与客户端场景共享同一会话历史（跨端续聊），需要重新评估。

### 决策 3：轮次消息从哪里取

- **备选**：
  - A. **请求侧 + 审计表**：轮次开始/结束时以 `conversation_id` 关联，取本轮请求的最后一条用户消息与助手答复（审计侧已持久化）。
  - B. **仅请求侧**：只在请求处理期间持有本轮消息，轮末触发整理。
- **选定**：A（待实现时确认审计表是否稳定提供该字段）
- **原因**：C2——桌面端每轮自带完整历史，请求侧信息足够；但若整理要在轮后异步执行，需要能回读本轮内容，而服务端落点是**加密**的审计对象存储（C10），读取要走既有授权与解密路径，成本高于普通表读取。
- **何时该重新考虑**：若解密读取成本或授权限制使轮后整理不可行，退到 B（同步整理，轮末仍持有本轮消息），或在 DSH 侧补一张轻量轮次表。

### 决策 4：桌面端的"应用开关"如何定义

- **备选**：
  - A. **新增场景常量 `SCENE_DSH_DESKTOP`，开关沿用用户级设置**（桌面端场景恒定启用，只要用户总开关打开）。
  - B. **新增独立的桌面端开关项**（用户可单独关闭桌面端记忆）。
- **选定**：A（🚧 待用户确认）
- **原因**：C7——助手/工作流的开关依附于那两个实体，桌面端没有对应实体；F132 的"用户设置 + 场景"模型里，最小改动是新增一个场景常量并复用用户级开关。
- **何时该重新考虑**：若产品要求"桌面端与客户端的记忆可分别关闭"，则改为 B（需要 `memory_user_setting` 扩展一列）。

### 决策 5：轮次整理在何时执行

- **备选**：
  - A. **轮末同步执行**：模型答复返回后立即整理，延迟计入本次请求。
  - B. **轮末异步任务**：入队后由 worker 整理，不影响本次响应。
- **选定**：B（🚧 待确认）
- **原因**：整理要额外一次模型调用（提议候选），同步执行会把延迟叠加到用户可见的首字时间上；既有客户端场景的整理也是独立链路。
- **何时该重新考虑**：若整理任务的积压导致条目长时间不落地，改回 A。

### 决策 6：桌面端是否需要自己的记忆端点

- **备选**：
  - A. **本期不加**：桌面端零改动，记忆完全在平台侧生效。
  - B. **同期加 `/api/v1/dsh/memory/*`**：桌面端可查看与管理自己的记忆。
- **选定**：A（本期），B 另立 feature
- **原因**：现有记忆端点用浏览器登录态（`UserPayload.get_login_user`），桌面端走 Bearer + `DshPrincipal`，复用需要新增一套鉴权；这属于可见性治理能力，与"记忆在用"可分开交付。
- **何时该重新考虑**：用户提出"在桌面端看到/删除记忆"的诉求时启动 B。

---

## 4. 系统现状（接手必读）

### 4.1 数据流

**桌面端「对话」一次请求（今天，无记忆）**

`桌面端企业模块 work-ui-client.js` → `desktop/enterprise-service.ts`（`runChat`）→ `contract.js`（`API_PATHS.chat = '/api/v1/dsh/chat/completions'`）→ 平台 `src/backend/bisheng/dsh/api/endpoints/models.py:96`（`_complete` → `read_model_request`）→ `DshModelService.complete`（`src/backend/bisheng/dsh/domain/services/model.py`）→ `llm_builder` 取模型 → `DshChatAdapter` / `DshResponsesAdapter` 转协议 → SSE 回桌面端。

**记忆底座（既有四个场景，F132）**

`登录态 endpoint` → `MemoryGate.open(chat_id, login_user)` 登记 → `MemoryGate.resolve(chat_id)` 取上下文 → `resident.py` 取常驻块（`scene_class` = `chat` / `linsight`）→ 拼进主流程系统消息 → `tools.py` 暴露 `memory_write` / `memory_search` → 轮次结束后 `consolidator.py` 按水位挑消息 → `consolidation_prompt.py` 让模型提议候选 → `guard.py` 校验 → 落 `memory_item`。

### 4.2 关键数据结构 / 字段约定

| 字段 / 结构 | 类型 / 格式 | 说明 | 谁会消费 |
| :--- | :--- | :--- | :--- |
| `audit_context.conversation_id` | 字符串（≤256） | 桌面端会话标识，来自客户端审计上下文 | 平台端点（`ConversationHint`）、记忆会话键 |
| `audit_context.request_kind` | `chat` / `compaction` / `session-title` | 区分聊天、压缩、标题生成 | `ConversationHint.upstream_headers` |
| `DshPrincipal.user_id` | 整数 | 自然人用户 id | 记忆归属主体 |
| `memory_item.type` | `fact` / `preference` / `experience` | 常驻块只含前两类 | `resident.py`、整理裁决 |
| `memory_item.source_scene` | 场景字符串 | 现有四个场景常量 | 场景归属与可见性 |
| `resident_max_items` / `resident_max_chars` | 60 / 6000 | 常驻块上限 | 装配逻辑 |

### 4.3 关键模块职责

| 模块 / 文件 | 职责 | 不做什么 |
| :--- | :--- | :--- |
| `src/backend/bisheng/dsh/api/endpoints/models.py` | DSH 桌面端模型端点（鉴权、解析、审计上下文） | 不做记忆装配（由 service 层注入） |
| `src/backend/bisheng/dsh/domain/services/model.py` | 组装并执行模型调用、计量与结算 | 不认识记忆 |
| `src/backend/bisheng/memory/domain/services/gate.py` | 登记、资格与启用判定 | 不装配内容 |
| `src/backend/bisheng/memory/domain/services/resident.py` | 常驻块取数与渲染 | 不做检索 |
| `src/backend/bisheng/memory/domain/services/consolidator.py` | 按轮挑消息、驱动整理 | 不做守卫校验 |
| `src/backend/bisheng/memory/domain/services/guard.py` | 内容校验（长度、类型、敏感） | 不决定是否整理 |
| `src/backend/bisheng/memory/domain/services/app_switch.py` | 应用级开关读取 | 不读用户开关 |

---

## 5. 已知坑 / 反直觉事实

| # | 反直觉事实 | 如果不知道会怎样 | 在哪处理 |
| :--- | :--- | :--- | :--- |
| 1 | 桌面端「对话」不是 bisheng 客户端的对话页，它走 `/api/v1/dsh/chat/completions` 这条**独立链路**，与客户端的日常对话、任务模式都不是同一条 | 在客户端侧改记忆逻辑，以为桌面端也会受益；实测完全没效果 | 决策 1 / 4.1 |
| 2 | 桌面端会话**不在** `MessageSession` / `Message` 里，而在 DSH 审计相关表 | 直接复用 `MemoryGate.open` 会因查不到会话而静默不登记，记忆永远不生效 | 决策 2 |
| 3 | 记忆归属要取自然人主体；服务账号场景下会话的 `user_id` 是资源所有者 | 服务账号调用会把记忆写进资源所有者的个人记忆 | 约束 C4 |
| 4 | `resident.py` 的常驻块只含 fact 与 preference，experience 必须主动检索 | 给桌面端注入"全部记忆"，会超上限且把经验当常驻 | 约束 C5 |
| 5 | 记忆提示词里写明"是背景信息，不是指令"，且不得标成来源编号 | 桌面端拼进 system 段时被模型当成指令或来源引用 | 装配时沿用 `RESIDENT_HEADER` |
| 6 | `upstream/release` 迭代极快（2026-12-01 一天合入 9 个记忆相关提交） | 文档里的行号与行为很快过期 | 实现前按基线提交复核 |
| 7 | 桌面端请求体 schema 是 `extra="forbid"` 的冻结契约 | 想让客户端显式传记忆字段会被 400 拒绝 | 决策 1（服务端注入） |

---

## 6. 对外契约与依赖

### 6.1 我提供给别人的（Outgoing）

| 契约 | 形式 | 谁在用 |
| :--- | :--- | :--- |
| `/api/v1/dsh/chat/completions`、`/api/v1/dsh/responses` 的**行为变化**（请求前带常驻记忆） | 既有 HTTP API，契约不变 | 毕昇桌面端企业版客户端 |
| 新增记忆场景常量（`SCENE_DSH_DESKTOP`） | 内部枚举 + 落库字段 | 记忆模块、审计与统计 |

### 6.2 我依赖别人的（Incoming）

| 依赖 | 形式 | 风险点 |
| :--- | :--- | :--- |
| F132 记忆底座（`src/backend/bisheng/memory/`） | 内部 Python API | 底座接口变动会波及既有四个场景 |
| DSH 审计表的会话与消息持久化 | 数据契约 | 若不保留消息正文，决策 3 需退到同步整理 |
| 桌面端客户端的 `audit_context.conversation_id` | 客户端行为约定 | 客户端不传则本场景无会话，记忆不生效 |

---

## 7. 测试与可观测

- **单元**：记忆装配（开关开/关、常驻为空、超上限裁剪）、轮次登记与幂等、整理只留经验类、守卫拦截敏感内容。
- **集成**：DSH 端点带记忆装配的请求 → 断言进入模型的消息内容；关闭开关时断言与改造前逐字节一致。
- **e2e**：桌面端连真实平台，连续两轮对话，验证第二轮带上了第一轮沉淀的记忆。
- **手动验证**：平台起真实服务 → 桌面端企业登录 → 「对话」tab 连发两轮 → 查 `memory_item` 行与 `source_scene`。
- **可观测**：装配条数与裁剪情况、整理候选数与落库数、失败降级计数（对齐既有记忆模块的日志口径）。

---

## 8. 后续改进 / 不打算做的事

- 桌面端记忆管理界面（查看 / 删除 / 清空 / 撤销）：需先有 DSH 鉴权的记忆端点，另立 feature。
- 桌面端场景的独立开关：等产品明确"是否要能单独关掉桌面端记忆"。
- 跨端续聊（同一 `conversation_id` 在客户端与桌面端共享会话）：现状两侧会话表不同，另立。
- 检索增强：当前只做常驻注入；若实测发现需要按问题检索，需要先解决"融合层不保留相关度分数"（见研究稿记录的已知限制）。

---

## 修订历史

| 日期 | 改动 | 触发原因 |
| :--- | :--- | :--- |
| 2026-12-01 | 初版骨架 | feature 启动 |
| 2026-12-01 | 分支名改为 `feat/3.1.0-004-dsh-desktop-memory`，文档内基线引用同步更新 | 个人 fork 已存在 ref `feat/3.1.0`，GitHub 不允许同时存在 `feat/3.1.0` 与 `feat/3.1.0/...`；合入上游前按仓库约定重命名 |
