import { useEffect, useState } from "react";
import {
  BookOpen,
  ChartColumn,
  ClipboardCheck,
  FileQuestion,
  Users,
  RefreshCw,
  Trash2,
  Plus,
  Check,
  Search,
  SlidersHorizontal,
  ShieldCheck,
  UserRound,
  X,
  Activity,
} from "lucide-react";
import {
  api,
  type Session,
  type LibraryData,
  type Focus,
  type Notify,
  type Stats,
  type Check as Test,
  type User,
  type Issue,
  roles,
  when,
  message,
  modes,
} from "./api";
import { Library } from "./library";
import { Metrics, Overview, pct } from "./analytics";
import { Loading, ErrorText, Empty, Modal } from "./common";
type Props = {
  revision: number;
  refresh: () => void;
  session: Session;
  open: (v: Focus) => void;
  notify: Notify;
  account: () => void;
};
type Action = (
  endpoint: string,
  method: string,
  body?: unknown,
) => Promise<void>;
export default function Admin(p: Props) {
  const [tab, select] = useState(0),
    [filter, change] = useState("open");
  const [err, error] = useState(""),
    [lib, setLib] = useState<LibraryData>(),
    [stats, setStats] = useState<Stats>(),
    [cases, setCases] = useState<Test[]>(),
    [users, setUsers] = useState<User[]>(),
    [review, setReview] = useState<Issue[]>();
  const [running, spin] = useState(false);
  useEffect(() => {
    let live = true;
    error("");
    spin(true);
    const load = async () => {
      if (tab === 1 || tab === 2) {
        const db = await api<LibraryData>("/library?manage=true");
        if (live) setLib(db);
      }
      if (tab === 0) {
        const a = await api<Stats>("/admin/stats");
        if (live) setStats(a);
      }
      if (tab === 2) {
        const list = await api<Test[]>("/admin/cases");
        if (live) setCases(list);
      }
      if (tab === 3) {
        const list = await api<Issue[]>("/admin/reviews?kind=" + filter);
        if (live) setReview(list);
      }
      if (tab === 4) {
        const list = await api<User[]>("/admin/users");
        if (live) setUsers(list);
      }
    };
    load()
      .catch((e) => {
        if (live) error(message(e));
      })
      .finally(() => {
        if (live) spin(false);
      });
    return () => {
      live = false;
    };
  }, [p.revision, tab, filter]);
  const act: Action = async (endpoint, method, data) => {
    await api("/admin/" + endpoint, method, data);
    p.notify("已保存");
    p.refresh();
  };
  return (
    <div className="scroll">
      <div className="page admin-page">
        <div className="between admin-head">
          <h1>管理工作台</h1>
          <div className="buttons">
            <span className="system-mode">
              <Activity />
              {p.session.ai ? "已配置 DeepSeek" : "资料检索"}
            </span>
            <button className="line" disabled={running} onClick={p.refresh}>
              <RefreshCw className={running ? "spin" : ""} />
              {tab === 2 ? "重新评测" : "刷新"}
            </button>
          </div>
        </div>
        <div className="tabs" role="group" aria-label="管理功能">
          {(
            [
              ["数据概览", ChartColumn],
              ["知识库", BookOpen],
              ["检索评测", ClipboardCheck],
              ["问答复核", FileQuestion],
              ["用户权限", Users],
            ] as const
          ).map(([name, I], i) => (
            <button
              className={tab === i ? "on" : ""}
              key={i}
              aria-pressed={tab === i}
              onClick={() => select(i)}
            >
              <I />
              {name}
            </button>
          ))}
        </div>
        <ErrorText text={err} />
        <div className="admin-content" key={tab} aria-busy={running}>
          {tab === 0 && stats ? (
            <Overview
              stats={stats}
              session={p.session}
              account={p.account}
              change={select}
            />
          ) : tab === 1 && lib ? (
            <Library manage lib={lib} {...p} />
          ) : tab === 2 && cases && lib ? (
            <Checks rows={cases} lib={lib} act={act} notify={p.notify} />
          ) : tab === 3 && review ? (
            <Review rows={review} filter={filter} change={change} act={act} />
          ) : tab === 4 && users ? (
            <People users={users} act={act} me={p.session.user!.id} />
          ) : (
            !err && <Loading />
          )}
        </div>
      </div>
    </div>
  );
}
function Checks({
  rows,
  lib,
  act,
  notify,
}: {
  rows: Test[];
  lib: LibraryData;
  act: Action;
  notify: Notify;
}) {
  const [add, show] = useState(false),
    [err, error] = useState(""),
    [no, refuse] = useState(false);
  const [missedOnly, missed] = useState(false);
  const pos = rows.filter((r) => !r.rejection),
    neg = rows.filter((r) => r.rejection);
  return (
    <div className="stack">
      <Metrics
        evaluation
        data={[
          ["标注样例", rows.length],
          [
            "首位命中率",
            pct(pos.filter((r) => r.rank === 1).length, pos.length),
          ],
          ["前三命中率", pct(pos.filter((r) => r.hit).length, pos.length)],
          ["应拒答识别率", pct(neg.filter((r) => r.hit).length, neg.length)],
        ]}
      />
      <div className="between">
        <p>
          以管理员权限运行，不调用模型。正例检查资料及目标字串，负例检查拒答。
        </p>
        <button
          className="primary"
          onClick={() => {
            show(true);
            refuse(false);
            error("");
          }}
        >
          <Plus />
          添加样例
        </button>
      </div>
      <div className="between">
        <label className="check">
          <input
            type="checkbox"
            checked={missedOnly}
            onChange={(e) => missed(e.target.checked)}
          />
          只看待检查（{rows.filter((r) => !r.hit).length}）
        </label>
      </div>
      {missedOnly && rows.every((r) => r.hit) && (
        <Empty>没有待检查的样例</Empty>
      )}
      {!missedOnly && rows.length === 0 && (
        <Empty>添加样例后即可开始评测</Empty>
      )}
      {rows
        .filter((r) => !missedOnly || !r.hit)
        .map((r) => (
          <div key={r.id} className="card">
            <div className="between">
              <b>{r.question}</b>
              <div className="buttons">
                <span className={"tag " + (r.hit ? "" : "warn")}>
                  {r.hit ? "通过" : "待检查"}
                </span>
                <button
                  className="icon"
                  aria-label="删除样例"
                  onClick={() =>
                    window.confirm("删除此样例？") &&
                    act("cases/" + r.id, "DELETE").catch((e) =>
                      notify(message(e)),
                    )
                  }
                >
                  <Trash2 />
                </button>
              </div>
            </div>
            <p>
              预期 ·{" "}
              {r.rejection
                ? "拒答"
                : (r.title || "文档已删除") +
                  (r.needle ? " / " + r.needle : "")}
              　首位 · {r.actual}
              {r.rank ? "　命中第 " + r.rank + " 位" : ""}
            </p>
            <small>{r.evidence}</small>
          </div>
        ))}
      {add && (
        <Modal title="添加检索样例" close={() => show(false)}>
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              try {
                await act("cases", "POST", {
                  question: f.get("question"),
                  expected: no ? null : Number(f.get("expected")),
                  needle: f.get("needle") || "",
                });
                show(false);
              } catch (e) {
                error(message(e));
              }
            }}
          >
            <label>
              测试问题
              <input name="question" required minLength={2} maxLength={400} />
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={no}
                onChange={(e) => refuse(e.target.checked)}
              />
              预期拒答
            </label>
            {!no && (
              <>
                <label>
                  目标资料
                  <select name="expected" required>
                    {lib.documents.map((d) => (
                      <option value={d.id} key={d.id}>
                        {d.title}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  目标片段应包含（选填）
                  <input name="needle" maxLength={80} />
                </label>
              </>
            )}
            <ErrorText text={err} />
            <button className="primary">加入评测</button>
          </form>
        </Modal>
      )}
    </div>
  );
}
function Review({
  rows,
  filter,
  change,
  act,
}: {
  rows: Issue[];
  filter: string;
  change: (k: string) => void;
  act: Action;
}) {
  const [row, pick] = useState<Issue>(),
    [err, error] = useState("");
  return (
    <div className="stack">
      <div className="between">
        <p>最近 150 条记录 · 仅用于纠错复核</p>
        <select
          aria-label="筛选问答"
          value={filter}
          onChange={(e) => change(e.target.value)}
        >
          <option value="open">待复核</option>
          <option value="refused">依据不足</option>
          <option value="bad">需改进</option>
          <option value="all">全部记录</option>
        </select>
      </div>
      {rows.map((r) => (
        <div key={r.id} className="card stack">
          <div className="between">
            <b>{r.question}</b>
            <small>
              {when(r.created)} · {modes[r.mode]}
            </small>
          </div>
          <p className="reply">{r.answer}</p>
          <small>
            {r.vote === 1 ? "有帮助" : r.vote === -1 ? "需改进" : "未评价"}{" "}
            {r.comment}
          </small>
          <div className="between">
            <span>{r.review ? "已标注 · " + r.review : "未标注"}</span>
            <button
              className="line"
              onClick={() => {
                pick(r);
                error("");
              }}
            >
              复核标注
            </button>
          </div>
        </div>
      ))}
      {!rows.length && <Empty>当前没有符合条件的记录</Empty>}
      {row && (
        <Modal title="复核标注" close={() => pick(undefined)}>
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await act("reviews/" + row.id, "PUT", {
                  note: new FormData(e.currentTarget).get("note"),
                });
                pick(undefined);
              } catch (e) {
                error(message(e));
              }
            }}
          >
            <p>{row.question}</p>
            <textarea
              name="note"
              maxLength={200}
              placeholder="记录原因与改进建议，清空则重新标为待复核"
              defaultValue={row.review}
            />
            <ErrorText text={err} />
            <button className="primary">保存标注</button>
          </form>
        </Modal>
      )}
    </div>
  );
}
function People({
  users,
  act,
  me,
}: {
  users: User[];
  act: Action;
  me: number;
}) {
  const [query, find] = useState("");
  const [role, limit] = useState("all");
  const matches = users.filter(
    (u) =>
      (role === "all" ||
        (role === "disabled" ? !u.enabled : u.role === role)) &&
      [u.name, u.username, u.department].some((part) =>
        part.toLowerCase().includes(query.trim().toLowerCase()),
      ),
  );
  const [user, select] = useState<User>(),
    [err, error] = useState("");
  return (
    <div className="stack">
      <div className="between">
        <div>
          <h3>成员管理 · {users.length}</h3>
          <p>修改权限后该成员需要重新登录。管理员可维护所有资料。</p>
        </div>
        <span className="admin-count">
          <ShieldCheck />
          {users.filter((u) => u.role === "admin" && u.enabled).length}{" "}
          位在用管理员
        </span>
      </div>
      <div className="filters member-filter">
        <div className="search">
          <Search />
          <input
            value={query}
            onChange={(e) => find(e.target.value)}
            aria-label="查找成员"
            placeholder="搜索姓名、账号或部门"
          />
          {query && (
            <button
              className="icon"
              aria-label="清空查找"
              onClick={() => find("")}
            >
              <X />
            </button>
          )}
        </div>
        <select
          value={role}
          onChange={(e) => limit(e.target.value)}
          aria-label="筛选成员"
        >
          <option value="all">全部成员</option>
          <option value="student">学生</option>
          <option value="admin">管理员</option>
          <option value="disabled">已停用</option>
        </select>
      </div>
      {!matches.length && <Empty>没有匹配的成员</Empty>}
      {matches.map((u) => (
        <div className="card between user-row" key={u.id}>
          <div className="person">
            <i>{u.role === "admin" ? <ShieldCheck /> : <UserRound />}</i>
            <div>
              <b>
                {u.name} · @{u.username}
              </b>
              <small>
                {roles[u.role]} · {u.department || "未分配部门"} ·{" "}
                {u.enabled ? "已启用" : "已停用"}
              </small>
            </div>
          </div>
          {me === u.id ? (
            <span className="tag">当前账号</span>
          ) : (
            <button
              className="line"
              onClick={() => {
                select(u);
                error("");
              }}
            >
              <SlidersHorizontal />
              编辑权限
            </button>
          )}
        </div>
      ))}
      {user && (
        <Modal
          title={user.name + " · 编辑权限"}
          close={() => select(undefined)}
        >
          <form
            className="stack"
            onSubmit={async (e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              try {
                if (
                  user.role !== "admin" &&
                  f.get("role") === "admin" &&
                  !window.confirm("授予全部管理权限？")
                )
                  return;
                await act("users/" + user.id, "PATCH", {
                  department: f.get("dept"),
                  role: f.get("role"),
                  enabled: f.has("enabled"),
                });
                select(undefined);
              } catch (e) {
                error(message(e));
              }
            }}
          >
            <label>
              角色
              <select name="role" defaultValue={user.role}>
                <option value="student">学生</option>
                <option value="admin">管理员</option>
              </select>
            </label>
            <label>
              所属部门
              <input
                name="dept"
                maxLength={60}
                defaultValue={user.department}
              />
            </label>
            <label className="check">
              <input
                type="checkbox"
                name="enabled"
                defaultChecked={!!user.enabled}
              />
              允许登录
            </label>
            <ErrorText text={err} />
            <button className="primary">
              <Check />
              保存
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}
