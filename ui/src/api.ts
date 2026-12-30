export type User = {
  id: number;
  username: string;
  name: string;
  role: "student" | "admin" | "guest";
  department: string;
  enabled: number;
  created: number;
};
export type Session = {
  user: User | null;
  ai: boolean;
  model: string;
  local: boolean;
  needs_setup: boolean;
  import_hosts: string[];
};
export type Category = { id: number; name: string };
export type Policy = {
  id: number;
  title: string;
  category_id: number;
  category: string;
  scope: "member" | "public" | "admin" | "department";
  department: string;
  active: number;
  effective: boolean;
  current_version: number;
  starts: string;
  ends: string;
  label: string;
  kind: string;
  blocks: number;
  source: string;
  updated: number;
  sample_key: string | null;
};
export type LibraryData = { documents: Policy[]; categories: Category[] };
export type Version = {
  id: number;
  label: string;
  source: string;
  version: number;
  kind: string;
  content: string;
  created: number;
};
export type Detail = {
  document: Policy;
  version: Version;
  history: Version[];
  chunks: { text: string; page: number | null; seq: number }[];
};
export type Ref = {
  doc_id: number;
  version: number;
  title: string;
  label: string;
  source: string;
  kind: string;
  seq: number;
  page: number | null;
  text: string;
  score: number;
};
export type Turn = {
  id: number;
  question: string;
  answer: string;
  mode: string;
  vote: number;
  comment: string;
  elapsed: number;
  refs: Ref[];
};
export type Chat = { id: number; title: string; updated: number };
export type Focus = {
  id: number;
  seq?: number;
  version?: number;
  manage?: boolean;
};
export type Notify = (message: string) => void;
export type Issue = {
  id: number;
  question: string;
  mode: string;
  answer: string;
  vote: number;
  comment: string;
  review: string;
  created: number;
};
export type Check = {
  id: number;
  question: string;
  title: string | null;
  expected: number | null;
  needle: string;
  hit: boolean;
  rank: number;
  actual: string;
  rejection: number;
  evidence: string;
};
export type Stats = {
  total: number;
  refused: number;
  ms: number | null;
  search_ms: number | null;
  good: number;
  bad: number;
  ai: number;
  fallback: number;
  people: number;
  documents: number;
  blocks: number;
  prompt: string;
  hot: { question: string; n: number }[];
  days: { day: string; n: number }[];
  events: {
    id: number;
    action: string;
    actor: string;
    target: string;
    created: number;
  }[];
};
export const roles = { student: "学生", admin: "管理员", guest: "访客" };
export const scopeNames = {
  public: "公开",
  member: "登录可见",
  department: "指定部门",
  admin: "仅管理员",
};
export const modes: Record<string, string> = {
  extract: "资料摘录",
  deepseek: "DeepSeek 生成",
  refused: "依据不足",
  withdrawn: "引用已变更",
  fallback: "模型不可用或引用未通过校验，已改用资料摘录",
};
export const when = (n: number) =>
  new Date(n * 1000).toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
export const message = (e: unknown) =>
  e instanceof Error ? e.message : "操作失败，请重试";
export async function request(
  path: string,
  method = "GET",
  body?: unknown,
  signal?: AbortSignal,
) {
  const form = body instanceof FormData;
  const r = await fetch("/api" + path, {
    method,
    headers: {
      "X-Campus": "1",
      ...(body && !form ? { "Content-Type": "application/json" } : {}),
    },
    body: form ? body : body ? JSON.stringify(body) : undefined,
    signal,
  });
  if (!r.ok) {
    const obj = await r.json().catch(() => ({ detail: "服务器暂时无法响应" }));
    if (r.status === 401 && !path.startsWith("/auth/"))
      window.dispatchEvent(new Event("expired"));
    throw new Error(obj.detail || "操作未完成");
  }
  return r;
}
export async function api<T = unknown>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  return (await request(path, method, body)).json();
}
export async function ask(
  body: { question: string; chat_id: number | null; use_ai: boolean },
  signal: AbortSignal,
  onEvent: (item: {
    type: string;
    refs?: Ref[];
    text?: string;
    mode?: string;
    id?: number;
    chat_id?: number;
    elapsed?: number;
    message?: string;
  }) => void,
) {
  const r = await request("/ask", "POST", body, signal);
  const reader = r.body!.getReader(),
    decoder = new TextDecoder();
  let pending = "",
    finished = false;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      pending += decoder.decode(value, { stream: true });
      const parts = pending.split("\n");
      pending = parts.pop()!;
      for (const line of parts) {
        if (!line.trim()) continue;
        const obj = JSON.parse(line);
        if (obj.type === "error") throw new Error(obj.message);
        if (obj.type === "done") finished = true;
        onEvent(obj);
      }
    }
    if (!finished) throw new Error("连接中断，请查看历史或重试");
  } finally {
    reader.releaseLock();
  }
}
