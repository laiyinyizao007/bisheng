/**
 * 原型专用的开发态假数据：只补"实例里写不出来"的那张表。
 *
 * 背景：组织同步日志由网关 HMAC 推送写入，部署配置的
 * `BISHENG_GATEWAY_HMAC_SECRET` 为空时后端按 fail-closed 拒绝（19301），
 * 所以本地实例无法通过任何接口产生这些行。其它页面的演示数据都由
 * `scripts/seed_demo_data.py` 走实例自己的 REST 接口写入。
 *
 * 开启方式：启动开发服务器前设 SYS_IA_MOCK=1
 *   SYS_IA_MOCK=1 npx vite --port 3010 --host 127.0.0.1 --strictPort
 * 关掉后该请求照常代理到后端。
 */
import type { Plugin } from "vite";

interface MockOrgSyncLog {
  id: number;
  config_id: number;
  trigger_type: string;
  trigger_user: number | null;
  status: "success" | "partial" | "failed" | "running";
  dept_created: number;
  dept_updated: number;
  dept_archived: number;
  member_created: number;
  member_updated: number;
  member_disabled: number;
  member_reactivated: number;
  error_details: Array<Record<string, unknown>> | null;
  start_time: string | null;
  end_time: string | null;
  create_time: string | null;
}

const GATEWAY_PATH = "/api/v1/org-sync/gateway-logs";

function mockLogs(): MockOrgSyncLog[] {
  return [
    {
      id: 301,
      config_id: 9999,
      trigger_type: "sso_realtime",
      trigger_user: null,
      status: "success",
      dept_created: 2,
      dept_updated: 5,
      dept_archived: 0,
      member_created: 12,
      member_updated: 8,
      member_disabled: 0,
      member_reactivated: 0,
      error_details: null,
      start_time: "2026-11-30T02:00:00",
      end_time: "2026-11-30T02:00:41",
      create_time: "2026-11-30T02:00:41",
    },
    {
      id: 302,
      config_id: 9999,
      trigger_type: "sso_realtime",
      trigger_user: null,
      status: "partial",
      dept_created: 1,
      dept_updated: 3,
      dept_archived: 1,
      member_created: 9,
      member_updated: 6,
      member_disabled: 2,
      member_reactivated: 1,
      error_details: [
        {
          entity_type: "gateway_batch_summary",
          members_sync_ok: 9,
          members_sync_fail: 2,
          members_with_leader_depts: 4,
          dept_upsert_applied: 4,
          dept_remove_applied: 1,
        },
        {
          entity_type: "member",
          external_id: "wx_u_778",
          error_msg: "primary department not found",
        },
      ],
      start_time: "2026-12-01T01:10:00",
      end_time: "2026-12-01T01:10:22",
      create_time: "2026-12-01T01:10:22",
    },
    {
      id: 303,
      config_id: 9999,
      trigger_type: "sso_realtime",
      trigger_user: null,
      status: "failed",
      dept_created: 0,
      dept_updated: 0,
      dept_archived: 0,
      member_created: 0,
      member_updated: 0,
      member_disabled: 0,
      member_reactivated: 0,
      error_details: [
        {
          entity_type: "gateway_batch_summary",
          members_sync_ok: 0,
          members_sync_fail: 0,
          members_with_leader_depts: 0,
          dept_upsert_applied: 0,
          dept_remove_applied: 0,
        },
        {
          entity_type: "member",
          external_id: "wx_u_902",
          error_msg: "signature mismatch",
        },
      ],
      start_time: "2026-12-01T03:20:00",
      end_time: "2026-12-01T03:20:04",
      create_time: "2026-12-01T03:20:04",
    },
  ];
}

/** 只在 SYS_IA_MOCK=1 时接管那一个只读接口；其余请求照常代理。 */
export function sysIaMockPlugin(enabled: boolean): Plugin {
  return {
    name: "bisheng:sys-ia-mock",
    apply: "serve",
    configureServer(server) {
      if (!enabled) return;
      const handle = (req, res, next) => {
        const url = req.url || "";
        if (!url.startsWith(GATEWAY_PATH)) {
          next();
          return;
        }
        const rows = mockLogs();
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            status_code: 200,
            status_message: "SUCCESS",
            data: { data: rows, total: rows.length },
          }),
        );
      };
      server.middlewares.stack.unshift({ route: "", handle });
    },
  };
}
