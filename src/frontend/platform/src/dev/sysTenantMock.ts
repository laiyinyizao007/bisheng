/* eslint-disable no-restricted-syntax -- dev-only demo data for screenshots; never ships in the UI bundle */
/**
 * Prototype-only dev data for the tenant domain.
 *
 * The local 3.1 instance runs single-tenant, so the tenant domain would be hidden and its APIs
 * would answer 4xx. Setting SYS_IA_MOCK_TENANT=1 makes the dev server (a) report
 * `multi_tenant_enabled: true` from /api/v1/env and (b) serve the tenant endpoints from memory,
 * so the sub-tenant list, the org-page tenant tab, the upgrade and danger flows can be exercised and
 * photographed without touching the instance's configuration. The department tree answers are
 * patched too, so departments that are a mock tenant's root show up as sub-tenant roots.
 * Off by default; nothing here ships.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";

interface MockTenant {
  id: number;
  tenant_name: string;
  tenant_code: string;
  logo: null;
  status: "active" | "disabled" | "archived";
  user_count: number;
  storage_used_gb: number | null;
  storage_quota_gb: number | null;
  create_time: string;
  root_dept_id: number | null;
  admins: Array<{ user_id: number; user_name: string }>;
}

const MEMBERS = [
  { user_id: 21, user_name: "李明", external_id: "liming@example.com", join_time: "2026-11-02T09:12:00" },
  { user_id: 22, user_name: "王芳", external_id: "wangfang@example.com", join_time: "2026-11-02T09:15:00" },
  { user_id: 23, user_name: "张伟", external_id: "zhangwei@example.com", join_time: "2026-11-05T14:30:00" },
  { user_id: 24, user_name: "陈静", external_id: "chenjing@example.com", join_time: "2026-11-09T10:02:00" },
  { user_id: 25, user_name: "刘洋", external_id: "liuyang@example.com", join_time: "2026-11-12T16:45:00" },
  { user_id: 26, user_name: "赵敏", external_id: "zhaomin@example.com", join_time: "2026-11-20T11:20:00" },
];

function seed(): MockTenant[] {
  return [
    {
      id: 1,
      tenant_name: "Default Tenant",
      tenant_code: "default",
      logo: null,
      status: "active",
      user_count: 42,
      storage_used_gb: 36.8,
      storage_quota_gb: null,
      create_time: "2026-10-01T08:00:00",
      root_dept_id: 1,
      admins: [],
    },
    {
      id: 2,
      tenant_name: "演示·研发中心",
      tenant_code: "t2",
      logo: null,
      status: "active",
      user_count: 18,
      storage_used_gb: 12.4,
      storage_quota_gb: 50,
      create_time: "2026-11-02T09:00:00",
      root_dept_id: 44,
      admins: [
        { user_id: 21, user_name: "李明" },
        { user_id: 22, user_name: "王芳" },
      ],
    },
    {
      id: 3,
      tenant_name: "演示·产品部",
      tenant_code: "t3",
      logo: null,
      status: "active",
      user_count: 9,
      storage_used_gb: 2.1,
      storage_quota_gb: null,
      create_time: "2026-11-15T10:30:00",
      root_dept_id: 45,
      admins: [],
    },
    {
      id: 4,
      tenant_name: "海外业务部",
      tenant_code: "t4",
      logo: null,
      status: "disabled",
      user_count: 6,
      storage_used_gb: 0.8,
      storage_quota_gb: 10,
      create_time: "2026-11-18T15:00:00",
      root_dept_id: 9999, // not in the demo tree: a stopped sub-tenant whose department is elsewhere
      admins: [{ user_id: 25, user_name: "刘洋" }],
    },
    {
      id: 5,
      tenant_name: "旧测试租户",
      tenant_code: "t5",
      logo: null,
      status: "archived",
      user_count: 3,
      storage_used_gb: 0.1,
      storage_quota_gb: null,
      create_time: "2026-10-20T12:00:00",
      root_dept_id: null,
      admins: [],
    },
  ];
}

interface MockBody {
  tenant_name?: string;
  tenant_code?: string;
  status?: MockTenant["status"];
  quota_config?: { storage_gb?: number };
  user_id?: number;
}

function readBody(req: IncomingMessage): Promise<MockBody> {
  return new Promise((resolve) => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
  });
}

function send(res: ServerResponse, data: unknown) {
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ status_code: 200, status_message: "SUCCESS", data }));
}

/** Rewrites a proxied JSON answer: `transform` receives the parsed body and mutates it in place. */
function patchJson(res: ServerResponse, transform: (json: { data?: unknown }) => void) {
  type Chunk = Buffer | string;
  const chunks: Buffer[] = [];
  const write = res.write.bind(res) as (chunk: Chunk) => boolean;
  const end = res.end.bind(res) as () => void;
  const patched = res as unknown as { write: (chunk?: Chunk) => boolean; end: (chunk?: Chunk) => void };
  patched.write = (chunk) => {
    if (chunk) chunks.push(Buffer.from(chunk));
    return true;
  };
  patched.end = (chunk) => {
    if (chunk) chunks.push(Buffer.from(chunk));
    const body = Buffer.concat(chunks).toString("utf-8");
    try {
      const json = JSON.parse(body);
      transform(json);
      const out = Buffer.from(JSON.stringify(json));
      res.removeHeader("content-length");
      res.removeHeader("content-encoding");
      res.setHeader("content-length", out.length);
      write(out);
      return end();
    } catch {
      write(Buffer.concat(chunks));
      return end();
    }
  };
}

export function sysTenantMockPlugin(enabled: boolean): Plugin {
  return {
    name: "bisheng:sys-tenant-mock",
    apply: "serve",
    configureServer(server) {
      if (!enabled) return;
      const tenants = seed();
      const quota: Record<number, number | null> = Object.fromEntries(tenants.map((t) => [t.id, t.storage_quota_gb]));

      const handle = async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
        const url = new URL(req.url || "", "http://localhost");
        const path = url.pathname;
        const method = req.method || "GET";

        if (path === "/api/v1/env") {
          patchJson(res, (json) => {
            if (json?.data) (json.data as { multi_tenant_enabled?: boolean }).multi_tenant_enabled = true;
          });
          next();
          return;
        }
        if (/^\/api\/v1\/departments\/(children|search|\d+\/path-tree)\/?$/.test(path) && method === "GET") {
          const rootOf = new Map(tenants.filter((t) => t.id !== 1 && t.root_dept_id != null).map((t) => [t.root_dept_id as number, t.id]));
          type DeptNode = { id?: unknown; dept_id?: unknown; is_tenant_root?: boolean; mounted_tenant_id?: number | null; children?: unknown; roots?: unknown };
          const mark = (node: unknown): void => {
            if (!node || typeof node !== "object") return;
            if (Array.isArray(node)) return node.forEach(mark);
            const dept = node as DeptNode;
            if (typeof dept.id === "number" && typeof dept.dept_id === "string") {
              const tenantId = rootOf.get(dept.id);
              dept.is_tenant_root = tenantId != null;
              dept.mounted_tenant_id = tenantId ?? null;
            }
            mark(dept.children);
            mark(dept.roots);
          };
          patchJson(res, (json) => mark(json?.data));
          next();
          return;
        }

        const unmount = path.match(/^\/api\/v1\/departments\/(\d+)\/mount-tenant$/);
        if (unmount && method === "DELETE") {
          const tenant = tenants.find((t) => t.root_dept_id === Number(unmount[1]));
          if (tenant) {
            tenant.status = "archived";
            tenant.root_dept_id = null;
          }
          send(res, { tenant_id: tenant?.id ?? 0, migrated_counts: { knowledge: 4, flow: 7, chat_session: 31 } });
          return;
        }
        const mount = path.match(/^\/api\/v1\/departments\/(\d+)\/mount-tenant$/);
        if (mount && method === "POST") {
          const body = await readBody(req);
          const id = Math.max(...tenants.map((t) => t.id)) + 1;
          tenants.push({
            id,
            tenant_name: body.tenant_name,
            tenant_code: body.tenant_code || `t${mount[1]}`,
            logo: null,
            status: "active",
            user_count: 0,
            storage_used_gb: 0,
            storage_quota_gb: null,
            create_time: new Date().toISOString().slice(0, 19),
            root_dept_id: Number(mount[1]),
            admins: [],
          });
          send(res, { id, tenant_code: `t${mount[1]}`, tenant_name: body.tenant_name, parent_tenant_id: 1, status: "active" });
          return;
        }

        const m = path.match(/^\/api\/v1\/tenants\/?(?:(\d+)(?:\/(\w+)(?:\/(\d+))?)?)?$/);
        if (!m) {
          next();
          return;
        }
        const id = m[1] ? Number(m[1]) : null;
        const sub = m[2];
        const tenant = id ? tenants.find((t) => t.id === id) : undefined;

        if (!id && method === "GET") {
          const keyword = (url.searchParams.get("keyword") || "").toLowerCase();
          const status = url.searchParams.get("status") || "";
          const page = Number(url.searchParams.get("page") || 1);
          const size = Number(url.searchParams.get("page_size") || 20);
          const rows = tenants.filter(
            (t) =>
              (!status || t.status === status) &&
              (!keyword || t.tenant_name.toLowerCase().includes(keyword) || t.tenant_code.includes(keyword)),
          );
          send(res, {
            data: rows.slice((page - 1) * size, page * size).map((t) => ({
              ...t,
              storage_quota_gb: quota[t.id],
              admin_users: t.id === 1 ? [] : t.admins,
            })),
            total: rows.length,
          });
          return;
        }
        if (!tenant) {
          next();
          return;
        }

        if (!sub && method === "GET") {
          send(res, { ...tenant, storage_quota_gb: quota[tenant.id], admin_users: tenant.admins, contact_name: null, contact_phone: null, contact_email: null, quota_config: {}, storage_config: {} });
          return;
        }
        if (!sub && method === "PUT") {
          const body = await readBody(req);
          if (body.tenant_name) tenant.tenant_name = body.tenant_name;
          send(res, {});
          return;
        }
        if (!sub && method === "DELETE") {
          tenants.splice(tenants.indexOf(tenant), 1);
          send(res, {});
          return;
        }
        if (sub === "status" && method === "PUT") {
          const body = await readBody(req);
          tenant.status = body.status;
          send(res, {});
          return;
        }
        if (sub === "quota") {
          if (method === "PUT") {
            const body = await readBody(req);
            quota[tenant.id] = body.quota_config?.storage_gb ?? null;
            send(res, {});
          } else {
            send(res, {
              quota_config: quota[tenant.id] == null ? {} : { storage_gb: quota[tenant.id] },
              usage: { storage_gb: tenant.storage_used_gb },
            });
          }
          return;
        }
        if (sub === "users" && method === "GET") {
          const keyword = url.searchParams.get("keyword") || "";
          const rows = MEMBERS.filter((u) => !keyword || u.user_name.includes(keyword)).slice(0, Math.max(tenant.user_count, 0) || 0);
          send(res, { data: rows, total: rows.length });
          return;
        }
        if (sub === "admins") {
          if (method === "POST") {
            const body = await readBody(req);
            const user = MEMBERS.find((u) => u.user_id === body.user_id);
            if (user && !tenant.admins.some((a) => a.user_id === user.user_id)) {
              tenant.admins.push({ user_id: user.user_id, user_name: user.user_name });
            }
            send(res, {});
          } else if (method === "DELETE") {
            tenant.admins = tenant.admins.filter((a) => a.user_id !== Number(m[3]));
            send(res, {});
          } else {
            send(res, { user_ids: tenant.admins.map((a) => a.user_id), users: tenant.admins });
          }
          return;
        }
        next();
      };
      server.middlewares.stack.unshift({ route: "", handle: handle as never });
    },
  };
}
