# Tasks: 桌面端（企业版客户端）「对话」入口接入长期记忆

**关联规格**: [spec.md](./spec.md)
**版本**: v3.1.0
**分支**: `feat/3.1.0-004-dsh-desktop-memory`（基线 `upstream/release` @ `5afdb461e4`；分支名差异原因见 design.md §顶部基线说明）

---

## 状态

| 步骤 | 状态 | 备注 |
|------|------|------|
| spec.md | 🔲 草稿 | 未 ★ 确认；AC 全为 🚧 |
| design.md | 🔲 草稿 | 骨架初稿，6 条决策中 3 条仍 🚧 待确认 |
| test-cases.md | 🔲 草稿 | 用例草案，待设计确认后定稿 |
| tasks.md | ✅ 已拆解 | 骨架已拆解，任务内容待设计确认后细化 |
| 实现 | 🔲 未开始 | 0 / N 完成。偏差处理见 design.md 顶部调整原则 + `docs/SDD-Guide.md` §3-§4 |

---

## 开发模式

**按 Wave 组织任务**：无依赖的归 Wave 1（可并行），依赖前序的归后续 Wave。

**后端 Test-First（务实版）**：先写测试（红），再写实现（绿）；测试基础设施不足时在首个测试任务一并搭建。

**平台侧为主**：本 feature 的实际改动集中在平台仓库 `dataelement/bisheng`；桌面端仓库 `dataelement/bisheng-desktop` 本期**零改动**（见 design 决策 6）。

---

## Tasks

### Wave 1 — 契约与基础设施（无测试配对）

- [ ] **T001**: 记忆场景常量与 release-contract 登记
  **文件**: `src/backend/bisheng/memory/domain/ports.py`、`features/v3.1.0/release-contract.md`
  **逻辑**: 新增桌面端场景常量（如 `SCENE_DSH_DESKTOP`）与常驻分流用的 `scene_class`（复用或新增 `chat`），在 release-contract 表 1（领域对象归属）与表 3（Feature 依赖图）登记 F004 行
  **约束**: 不改动既有四个场景常量的取值；`SCENES` 集合的扩展需同步所有按场景过滤的取数逻辑
  **依赖**: 无

- [ ] **T002**: 桌面端会话与轮次的登记通道
  **文件**: `src/backend/bisheng/memory/domain/services/gate.py`（或新增桌面端专用登记入口）
  **逻辑**: 以 `conversation_id` 为会话键登记记忆会话，主体取 `DshPrincipal.user_id`；不写 `MessageSession`；复用既有的"用户未删除 + 用户开关开启"判定
  **依赖**: T001

- [ ] **T003**: 轮次记录与消息来源
  **文件**: `src/backend/bisheng/memory/domain/services/`（桌面端轮次服务）
  **逻辑**: 定义桌面端轮次的开始/结束与水位；确定本轮消息的取数来源（请求侧或 DSH 审计表，见 design 决策 3）
  **依赖**: T002

### Wave 2 — 读取路径（Test-First 配对）

- [ ] **T004**: 记忆装配单元测试
  **文件**: `src/backend/test/memory/test_dsh_desktop_memory.py`
  **逻辑**: 覆盖开关开/关、常驻为空、超上限裁剪、主体归属、注入位置（system 段）与提示词边界（背景非指令、不标来源编号）
  **覆盖 AC**: AC-01, AC-02, AC-03, AC-04, AC-05
  **依赖**: T002

- [ ] **T005**: 常驻记忆装配实现
  **文件**: `src/backend/bisheng/memory/domain/services/resident.py`（复用）+ 桌面端接入点
  **逻辑**: 复用既有 `resident` 取数与 `RESIDENT_HEADER` 渲染；不新造上限；不含经验类
  **测试**: T004 全绿
  **覆盖 AC**: AC-01, AC-02, AC-03
  **依赖**: T004

- [ ] **T006**: DSH 端点接入装配
  **文件**: `src/backend/bisheng/dsh/api/endpoints/models.py`、`src/backend/bisheng/dsh/domain/services/model.py`
  **逻辑**: 在调用模型前装配常驻记忆并拼进模型输入；装配失败时降级为不注入、请求照常完成
  **测试**: T004 + 端点集成测试
  **覆盖 AC**: AC-01, AC-04, AC-13
  **依赖**: T005

### Wave 3 — 写入路径（Test-First 配对）

- [ ] **T007**: 轮次整理单元测试
  **文件**: `src/backend/test/memory/test_dsh_desktop_memory.py`
  **逻辑**: 覆盖只留经验类、重复/矛盾按既有裁决、敏感内容被 `guard` 拦截、重复提交幂等、场景来源标记正确
  **覆盖 AC**: AC-07, AC-08, AC-09, AC-10
  **依赖**: T003

- [ ] **T008**: 桌面端场景整理实现
  **文件**: `src/backend/bisheng/memory/domain/services/`（新增桌面端整理入口）
  **逻辑**: 复用 `consolidation_prompt` + `consolidator` 的提议/裁决与 `guard` 校验；只写经验类；写失败不影响对话
  **测试**: T007 全绿
  **覆盖 AC**: AC-06, AC-07, AC-08, AC-09, AC-10
  **依赖**: T007

- [ ] **T009**: 轮末触发整理
  **文件**: 桌面端轮次结束钩子 / worker 任务
  **逻辑**: 按 design 决策 5（异步）触发整理；同一轮重复触发须幂等
  **覆盖 AC**: AC-06, AC-13
  **依赖**: T008

### Wave 4 — 可见性与回归

- [ ] **T010**: 跨场景可见性回归
  **文件**: `src/backend/test/memory/`
  **逻辑**: 验证桌面端写入的记忆在客户端场景按既有规则可见与命中；删除 / 更正后其他场景不再命中
  **覆盖 AC**: AC-11, AC-12
  **依赖**: T008

- [ ] **T011**: 全量回归与文档同步
  **文件**: `features/v3.1.0/004-dsh-desktop-memory/{design,tasks}.md`
  **逻辑**: 跑记忆与 DSH 相关既有测试；把实现偏差与新坑写回 design §3 / §5；交付说明写清已验证与未验证
  **依赖**: T009, T010

---

## 实际偏差记录

> **只留一行指针**，论证在 design.md（决策 / 坑）。

- T<NN> 偏离 → 更新 design 决策 <X> / 新增坑 <Y>（一句话原因）
