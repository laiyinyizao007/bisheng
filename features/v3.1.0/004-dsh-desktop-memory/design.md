# Design: 桌面端（企业版客户端）「工作」模式接入长期记忆

**关联**: [spec.md](./spec.md) · [tasks.md](./tasks.md)
**版本**: v3.1.0
**最后更新**: 2026-12-01（尚未经用户 ★ 确认）

> 基线：分支 `feat/3.1.0-004-dsh-desktop-memory` ← `upstream/release` @ `359dc734b2`（2026-12-01 rebase）。分支名与约定 `feat/3.1.0/{NNN}-{name}` 不同，原因是个人 fork 已有 ref `feat/3.1.0`，GitHub 不允许同时存在 `feat/3.1.0` 与 `feat/3.1.0/...`；合入上游前需按约定重命名。
> 桌面端侧仓库：`dataelement/bisheng-desktop`，基线 `V1.4.0-ui` @ `24426afc`，本期零改动。

---

## 1. 目标与非目标

- **目标**：把 F132 已上线的长期记忆**原样复用**到桌面端「工作」模式。主会话每轮带常驻记忆与本轮相关记忆，每轮记下“问题 + 最终回答”，静默期后按 F132 既有口径整理。不改变 F132 既有四个场景的任何行为。
- **非目标**（本期只复用，不优化）：
  - 不让子代理拿到记忆。
  - 不提供记忆工具，也不做回答归因。
  - 不做桌面端记忆管理界面。
  - 不改 F132 底座的检索、整理与容错规则。
  - 不改「对话」tab，它就是毕昇 Web 客户端，已有 F132。

---

## 2. 关键约束

| # | 约束 | 出处 | 对方案的影响 |
| :--- | :--- | :--- | :--- |
| C1 | 「工作」是本地 Harness agent。企业包注册了“BiSheng Enterprise”模型供应商，每次模型调用都经本地凭据代理（`/v1/chat`）转发到平台 `/api/v1/dsh/chat/completions` 或 `/responses` | 桌面端 `packages/dsh-desktop-enterprise/index.js:1283-1330`、`openai.js:551`；`desktop/credential-broker.ts:122-131` → `enterprise-service.ts` `runChat` | 平台侧是唯一能统一接入的位置；工具在本地执行，平台不能挂工具 |
| C2 | 「对话」tab 嵌入毕昇 Web 客户端，不经过 `/api/v1/dsh/*` | 桌面端 `desktop/chat-view.ts`（导航 `/workspace/c|chat|linsight/...`） | `/dsh/*` 上的接入天然只影响「工作」 |
| C3 | 工具循环每一步都是一次独立请求，并整段重发历史；另有 `compaction`、`session-title` 请求 | 桌面端 `openai.js:635-662`、`responses.js:99-110`；平台 `dsh/domain/schemas/model_audit_context.py:9` | 必须按请求种类过滤，并保证一轮只检索一次 |
| C4 | 子代理请求带 `session_origin=subagent` 与 `parent_conversation_id` | 桌面端 `index.js:1287-1296`；平台 `model_audit_context.py:13-60` | 可以精确排除子代理 |
| C5 | 平台在 `prepare()` 之后才把请求交给审计（`execution.audit_input = request`）；`message_sources` 的下标按原始消息数校验 | `dsh/domain/services/model.py:255-316`；`dsh/api/endpoints/models.py:47` | 只改 `execution` 里发往上游的消息，不改 `request`，审计与下标都不受影响 |
| C6 | F132 读路径可无会话：`MemoryGate.resolve_user` 已用于助手调试与工作流记忆节点 | `memory/domain/services/gate.py:220`；`api/services/assistant_memory.py:110`；`workflow/nodes/memory_retriever/memory_retriever.py:121` | 不需要登记会话，也不写 `MessageSession` |
| C7 | F132 写路径以 `MessageSession`、`ChatMessage` 为锚：`memory_turn_record.message_id` 为空的行会被每日清理删除，`session_scene` 对未知会话返回 daily | `memory/domain/repositories/turn_repository.py:61-64`；`memory/domain/services/app_switch.py:84-91` | 「工作」的轮次不能复用这两张表，需要独立的轻量表 |
| C8 | 记忆归属必须是自然人 | F132 决策 6；`dsh/domain/services/access.py:19-26`（`DshPrincipal.user_id = claims["sub"]`） | 用 `DshPrincipal` 的 `tenant_id`、`user_id`，转为 int |
| C9 | `memory_item.source_scene` 为 String(16)，`source_chat_id` 为 String(64)；桌面端 `conversation_id` 最长 256 | `memory/domain/models/memory_item.py:46-49`；`model_audit_context.py:24` | 场景名取 `dsh_work`；条目的 `source_chat_id` 留空（桌面端会话在 Web 端也打不开） |
| C10 | 新的独立表靠 `create_all(checkfirst=True)` 创建，不需要建表迁移；带租户列的模型须登记到租户自动过滤列表；DM8 布尔谓词不能写 `IS 1` / `IS 0` | `src/backend/AGENTS.md`（Schema ownership）；`core/database/tenant_filter.py:78-83` | 新表按 F132 模型的写法声明并登记 |

---

## 3. 方案决策

### 决策 1：在平台侧注入，挂在 `DshModelService.complete` 的 `prepare()` 之后 ✅

- **做法**：`adapter.prepare()` 产出 `execution` 后，由 `DshWorkMemory.inject` 修改 `execution.messages`（chat）或 `execution.parameters["input"]`（responses）。把记忆块**追加到首条 system 消息末尾**，没有 system 消息时在开头插入一条。
- **为什么追加而不是插入第二条 system**：部分私有化模型的对话模板只接受开头一条 system 消息，插第二条会报错。追加在客户端提示词之后，客户端提示词这段前缀的缓存不受影响。
- **备选**：改 `request` 再交给 adapter。会改变审计正文与 `message_sources` 下标（C5），不选。
- **何时推翻**：桌面端改为本地注入，或平台提供独立的记忆端点给本地插件使用。

### 决策 2：注入范围 = 主会话的聊天请求 ✅

只在 `request_kind ∈ {chat, 缺省}` 且 `session_origin ∈ {main, 缺省}` 时注入与记轮次。理由是复用 F132 现状：深度研究的子代理也拿不到记忆；压缩与标题请求不需要个人背景。

### 决策 3：一轮只组装一次记忆块 ✅

- **轮的标识**：`conversation_id` 加本轮用户问题文本的哈希。
- **缓存**：组装好的文本存 Redis（键 `memory:dsh:block:{tenant}:{user}:{hash}`，TTL 1 小时）。同一轮内工具循环的后续请求直接命中缓存，不再检索，也不重复计“注入”指标。
- **复用的部件**：常驻 `ResidentService.resident`，`scene_class=chat`；相关 `ResidentService.related`，以本轮问题检索一次。
- **组装**：仿照 `build_memory_prompt`（`linsight/domain/services/agent_factory.py:1890`），但**不带** `MEMORY_TOOLS_GUIDE`，标题改为不提工具的版本。

### 决策 4：本轮问题怎么取 ✅

- **优先**：取 `message_sources` 中来源为 `user` 的最后一条消息。
- **退路**：没有来源信息时（responses 协议或旧客户端），取最后一条 `role=user`、且前一条不是 `tool` 的消息，以排除工具图片补发的那条用户消息。
- **内容**：只取文本部分。取不到问题时只注入常驻，不检索、不记轮次。

### 决策 5：轮次记录 = 新表 `memory_dsh_round` ✅

- **字段**：`id`、`tenant_id`、`user_id`、`conversation_id`（String 256）、`round_key`（问题哈希，String 64）、`question`、`answer`（Text，分别截断到 2000 与 8000 字）、`create_time`。
- **何时写**：主会话请求“正常结束”时写入。chat 是 `finish_reason=stop`；responses 是 `response.completed` 且输出不含 `function_call`。回答取 chat 流的累计文本、非流式结果的 `content`，或 responses 终态里各个 message 的 `output_text`。
- **写入方式**：同一用户、同一 `round_key` 已有行就覆盖回答，不新增（重试幂等，AC-13）。
- **为什么不用 `memory_turn_record`**：见 C7。
- **为什么不读审计存储**：审计正文是加密对象，且 `OFF`、`METADATA` 模式下根本没有正文；请求处理时明文已经在内存里。
- **失败处理**：写入失败只记日志，不影响响应（AC-15）。

### 决策 6：整理挂在 F132 的 `Consolidator.extra_steps` ✅

新增 `DshWorkRoundConsolidation`，仿照 `LinsightRoundConsolidation`（`memory/domain/services/consolidation_linsight.py:61`），在 `factory.get_consolidator` 中注册。

- **何时整理**：按会话分组；会话最近一轮早于静默期（F132 `quiet_minutes`）才整理，与日常模式“会话安静后再整理”一致。
- **整理口径**：`ConsolidationContent.from_messages(ctx, [("用户", 问题), ("系统", 回答), ...])`；`dsh_work` 场景使用深度研究的整理口径（`LINSIGHT_INSTRUCTIONS`：只记结论与经验，不记报告正文与资料内容）。
- **事务**：先删除这些轮次行，删除行数不符（用户已清空，或另一次运行抢先）就回滚并丢弃结果；然后 `apply_operations`、`bump_rev`，一起提交。轮次明文不留存。
- **记忆已关闭**（`resolve_user` 为空）时直接删除这些轮次，永不整理，对应 F132 AC-41。
- **调度**：`MemoryActivity.due_users` 合并“有到期桌面端会话的用户”，其余沿用 F132 的扫描、按用户加锁、重试与指标。

### 决策 7：开关、场景与来源 ✅

- **开关**：沿用用户级开关，应用开关恒开（同日常模式），不加租户级开关（沿用 D33）。
- **场景**：新增 `SCENE_DSH_WORK = "dsh_work"`，加入 `SCENES`。
- **来源**：条目 `source_scene=dsh_work`，`source_chat_id` 为空。客户端记忆管理页新增来源文案“桌面端工作”（三语）。

---

## 4. 复用对照

| F132 部件 | 「工作」模式的用法 | 新增胶水 |
| :--- | :--- | :--- |
| `MemoryGate.resolve_user` | 由 `DshPrincipal` 取上下文 | 无 |
| `ResidentService.resident` / `related` | 每轮各一次 | Redis 组装缓存 |
| `RESIDENT_HEADER`、`RELATED_HEADER`、`render_line` | 原样 | 不含工具说明的组装函数 |
| `ConsolidationContent.from_messages` + `LINSIGHT_INSTRUCTIONS` | 原样 | `consolidation_content.py` 的 mode 判断加入 `dsh_work` |
| `Consolidator.extra_steps`、扫描任务、用户锁、指标、审计 | 原样 | `DshWorkRoundConsolidation`；`due_users` 合并 |
| `MemoryService.apply_operations`、守卫、取代规则 | 原样 | 无 |
| `MemoryService.clear` | 原样 | 一并删除 `memory_dsh_round` |
| 客户端记忆管理页 | 原样 | 来源文案 `dsh_work` |

### 4.1 新增文件

| 文件 | 职责 |
| :--- | :--- |
| `src/backend/bisheng/memory/domain/models/memory_dsh_round.py` | 轮次表模型 |
| `src/backend/bisheng/memory/domain/repositories/dsh_round_repository.py` | 记轮次（按 `round_key` 覆盖）、取到期用户、取待整理行、删除 |
| `src/backend/bisheng/memory/domain/services/dsh_work.py` | 是否参与、取本轮问题、组装记忆块（带缓存）、记轮次；不认识任何请求类 |
| `src/backend/bisheng/memory/domain/services/consolidation_dsh.py` | `DshWorkRoundConsolidation` |
| `src/backend/bisheng/dsh/domain/services/work_memory.py` | DSH 请求转为 turns、把记忆块放进 execution、取最终回答、后台写轮次 |

改动的既有文件：`dsh/domain/services/model.py`（`work_memory` 参数与三处收尾）、`dsh/runtime.py`（生产装配）、`memory/domain/ports.py`、`consolidation_content.py`、`factory.py`、`activity.py`、`memory_service.py`（清空）、`core/database/tenant_filter.py`，以及前端 `memoryLabels.ts` 和三语 `translation.json`。

轮次写入在后台任务中执行（`asyncio.create_task`，模块内持有引用），响应不等它；进程在写入前退出时，这一轮不会被记下。

---

## 5. 坑与反直觉事实

1. **工具循环每步都是新请求**：不缓存的话，每步都会检索一次，并把“注入”指标重复累加。
2. **工具图片补发是一条 `role=user` 消息**（桌面端 `openai.js:138-141`）：取问题时不能简单取最后一条 user。
3. **旧版桌面端可能不上报 `session_origin`**：协商字段由平台 `/api/v1/dsh/config` 下发（`dsh/api/endpoints/identity.py:37`），当前版本会上报；不上报时子代理请求会按主会话处理（已知限制）。
4. **responses 协议没有 `message_sources`**：只能走取问题的退路规则。
5. **不要改 `request`**：审计从 `request` 取正文，`message_sources` 按原始消息数校验。
6. **`memory_item.source_chat_id` 只有 64 字符**：桌面端 `conversation_id` 最长 256，所以不写入。

---

## 6. 对外契约与依赖

### 6.1 我提供给别人的（Outgoing）

| 契约 | 形式 | 谁在用 |
| :--- | :--- | :--- |
| `/api/v1/dsh/chat/completions`、`/api/v1/dsh/responses` 的行为变化：主会话聊天请求的 system 段末尾追加记忆块 | 既有 HTTP API，接口不变 | 桌面端「工作」模式 |
| 记忆场景常量 `dsh_work` | 内部枚举、落库字段、指标维度 | 记忆模块、客户端记忆管理页 |
| 新表 `memory_dsh_round` | 数据库表 | 仅记忆模块 |

### 6.2 我依赖别人的（Incoming）

| 依赖 | 形式 | 风险点 |
| :--- | :--- | :--- |
| F132 记忆底座 | 内部 Python API | release 线记忆模块迭代快，合入前须在最新基线复核 |
| 桌面端 `audit_context`（`conversation_id`、`request_kind`、`session_origin`、`message_sources`） | 客户端约定 | 缺字段时按 §5 的退路处理 |

---

## 7. 测试与可观测

- **单元**：取问题（有、无来源信息；工具图片补发）；组装（空、仅常驻、常驻加相关）；注入位置（追加到首条 system、无 system 时插入、responses 的列表内容）；注入范围（`chat`、`compaction`、`session-title`、`subagent`）；缓存命中时不检索；轮次覆盖写；整理（静默期、记忆关闭时删除、删除行数不符时丢弃、只用问答文本）；清空时删除轮次。
- **集成**：`DshModelService.complete` 走假模型，断言上游收到的消息含记忆块，审计的 `audit_input` 不含；开关关闭时上游消息与改造前一致；流式以 `stop` 结束时写一行轮次，以 `tool_calls` 结束时不写。
- **回归**：`test/memory`、`test/dsh` 全量。
- **手动**：平台起真实服务，桌面端「工作」tab 登录企业账号连问两轮；把静默期临时调小后触发整理，在客户端记忆管理页看到来源为“桌面端工作”的条目并删除。
- **可观测**：沿用 F132 指标（`injected_items`、`retrieved_items`、`consolidate_failed` 等），按 `dsh_work` 场景分维度；注入、记轮次失败记 warning 日志。

---

## 8. 后续优化（另立）

- 子代理拿到经验类记忆：平台可按 `parent_conversation_id` 给子代理请求注入；与研究稿 Q7 的几个通道一起比较。
- 记忆工具与归因：需要桌面端本地插件调用平台记忆接口，并新增 DSH 鉴权的记忆端点。
- 检索相关度下限、弱模型 JSON 修复、不支持函数调用的降级：属于 F132 底座优化。
- 企业租户默认禁用第三方本地记忆插件（如 dsh-mnemon）：通过市场策略实现。
- 平台记忆与工作区 `AGENTS.md` 的分工说明。

---

## 修订历史

| 日期 | 改动 | 触发原因 |
| :--- | :--- | :--- |
| 2026-12-01 | 初版骨架（「对话」入口） | feature 启动 |
| 2026-12-01 | 分支名改为 `feat/3.1.0-004-dsh-desktop-memory` | 个人 fork 已存在 ref `feat/3.1.0` |
| 2026-12-01 | 范围改为「工作」模式，重写决策 1 到 7，基线 rebase 到 `359dc734b2` | 取证发现「对话」tab 是 Web 客户端、已有 F132；`/dsh/*` 只服务「工作」，且有工具循环与子代理 |
