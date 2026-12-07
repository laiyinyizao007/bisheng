# Tasks: 桌面端（企业版客户端）「工作」模式接入长期记忆

**关联规格**: [spec.md](./spec.md)
**版本**: v3.1.0
**分支**: `feat/3.1.0-004-dsh-desktop-memory`（基线 `upstream/release` @ `359dc734b2`）

---

## 状态

| 步骤 | 状态 | 备注 |
|------|------|------|
| spec.md | 🔲 草稿 | 未 ★ 确认 |
| design.md | 🔲 草稿 | 决策 1 到 7 已定，待评审 |
| test-cases.md | 🔲 草稿 | 随实现同步 |
| tasks.md | ✅ 已拆解 | |
| 实现 | 🔄 进行中 | 进度见下方勾选 |

基线测试（改动前，WSL Linux 环境）：`test/memory` 297 通过、4 失败。4 个失败与本 feature 无关：`test_audit_metrics.py` 的两个用例（共享数据互相干扰）、`test_index_llm_adapters.py::test_memory_calls_not_governed_by_personal_credits`（配置桩缺 `credit_billing`）、`test_resident.py::test_ac94_past_event_not_injected_but_still_active`（测试内日期计算问题）。

---

## 开发模式

后端 Test-First：先写失败测试，再写实现。桌面端仓库本期零改动。

---

## Tasks

### Wave 1 — 场景与轮次表

- [ ] **T001**: 场景常量与整理口径
  **文件**: `memory/domain/ports.py`、`memory/domain/services/consolidation_content.py`、`release-contract.md`
  **逻辑**: 新增 `SCENE_DSH_WORK="dsh_work"` 并加入 `SCENES`；`dsh_work` 使用 linsight 整理口径
  **覆盖 AC**: AC-11, AC-12

- [ ] **T002**: `memory_dsh_round` 模型与仓储
  **文件**: `memory/domain/models/memory_dsh_round.py`、`memory/domain/repositories/dsh_round_repository.py`、`core/database/tenant_filter.py`
  **逻辑**: 按 `round_key` 覆盖写；到期用户（按会话最近一轮早于静默期）；取某用户待整理行；按 id 删除；按用户删除
  **覆盖 AC**: AC-09, AC-13

### Wave 2 — 读取与注入

- [ ] **T003**: 取问题、组装与注入（`memory/domain/services/dsh_work.py`）
  **覆盖 AC**: AC-01, AC-02, AC-03, AC-06, AC-07, AC-08, AC-15

- [ ] **T004**: 接入 `DshModelService.complete`，并在流式与非流式收尾时写轮次
  **文件**: `dsh/domain/services/model.py`
  **覆盖 AC**: AC-04, AC-05, AC-08, AC-09, AC-15

### Wave 3 — 整理

- [ ] **T005**: `DshWorkRoundConsolidation` 与调度合并
  **文件**: `memory/domain/services/consolidation_dsh.py`、`factory.py`、`activity.py`
  **覆盖 AC**: AC-10, AC-11

- [ ] **T006**: 清空时删除轮次
  **文件**: `memory/domain/services/memory_service.py`
  **覆盖 AC**: AC-14

### Wave 4 — 可见性与回归

- [ ] **T007**: 客户端来源文案 `dsh_work`（三语）
  **文件**: `src/frontend/client/src/components/Memory/memoryLabels.ts`、`src/locales/{zh-Hans,en,ja}/translation.json`
  **覆盖 AC**: AC-12

- [ ] **T008**: 全量回归与文档同步
  **逻辑**: `test/memory`、`test/dsh` 全量；偏差写回 design

---

## 实际偏差记录

> 只留一行指针，论证在 design.md。
