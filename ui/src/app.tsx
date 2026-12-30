import { useState, useEffect, useRef, lazy, Suspense } from "react";
import {
  BookOpen,
  Check,
  ChevronRight,
  GraduationCap,
  History,
  LayoutDashboard,
  Menu,
  MessageSquare,
  MessageSquarePlus,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Search,
  Settings2,
  ChevronDown,
  LogIn,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import {
  api,
  ask,
  message,
  roles,
  type Session,
  type Chat,
  type Turn,
  type Focus,
  type LibraryData,
} from "./api";
import { Logo, Loading, Modal, Empty, ErrorText } from "./common";
import { Conversation } from "./conversation";
import { Account } from "./account";
import { Library, Reader } from "./library";
import { Appearance, useAppearance } from "./appearance";
import "./style.css";
import "./workspace.css";
import "./glass.css";
import "./identity.css";
import "./dashboard.css";
import "./night.css";
import "./adaptive.css";
const Admin = lazy(() => import("./admin"));
type Route = "chat" | "library" | "admin";
export function Root() {
  const { dark, motion, controls } = useAppearance();
  const [s, session] = useState<Session>(),
    [failure, fail] = useState("");
  const [route, page] = useState<Route>("chat"),
    [openMenu, drawer] = useState(false),
    [mini, collapse] = useState(false);
  const [cid, choose] = useState<number | null>(null),
    [chats, history] = useState<Chat[]>([]),
    [filter, search] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]),
    [account, login] = useState<"account" | "key" | null>(null),
    [busy, wait] = useState(false);
  const [focus, read] = useState<Focus>(),
    [loading, fetching] = useState(false),
    [notice, notify] = useState(""),
    [rename, edit] = useState<Chat>();
  const [lib, library] = useState<LibraryData>({
      categories: [],
      documents: [],
    }),
    [revision, refresh] = useState(0);
  const [ai, enable] = useState(false),
    [consent, askConsent] = useState(false),
    [draft, newDraft] = useState(0);
  const identity = useRef(0);
  const abort = useRef<AbortController | null>(null),
    seq = useRef(0);
  const guest = s?.user?.role === "guest",
    admin = s?.user?.role === "admin";
  async function load(action?: string) {
    fail("");
    const attempt = ++identity.current;
    const switched = !!action && action !== "key";
    if (switched) {
      // Remove the previous account's data while the new cookie is being resolved.
      seq.current++;
      abort.current?.abort();
      abort.current = null;
      wait(false);
      session(undefined);
    }
    let next: Session;
    try {
      next = await api<Session>("/session");
      if (attempt !== identity.current) return;
      if (!next.user) next.user = await api("/guest", "POST");
      if (attempt !== identity.current) return;
    } catch (e) {
      if (attempt === identity.current) fail(message(e));
      return;
    } finally {
      if (switched && action !== "sync" && attempt === identity.current) {
        // Notify other tabs without persisting a user ID, credential or session token.
        try {
          localStorage.setItem("folio.session", String(Date.now()));
        } catch {
          /* storage is optional */
        }
      }
    }
    session(next);
    enable(false);
    login(null);
    if (action === "key" && next.user?.id === s?.user?.id) {
      notify(next.ai ? "已更新本次运行的模型配置" : "已关闭本次运行的模型");
      return;
    }
    seq.current++;
    fetching(false);
    search("");
    setTurns([]);
    history([]);
    library({ categories: [], documents: [] });
    edit(undefined);
    askConsent(false);
    newDraft((v) => v + 1);
    notify(
      action === "logout"
        ? "已退出登录，当前为访客模式"
        : action === "register"
          ? "学生账号已创建"
          : action === "setup"
            ? "管理员已创建"
            : action === "login"
              ? "欢迎回来，" + next.user?.name
              : "",
    );
    choose(null);
    page("chat");
    read(undefined);
    drawer(false);
    refresh((v) => v + 1);
  }
  async function getChats() {
    const expected = seq.current;
    const rows = await api<Chat[]>("/chats");
    if (expected === seq.current) history(rows);
  }
  useEffect(() => {
    void load();
    const sync = (event: StorageEvent) => {
      if (event.key === "folio.session") void load("sync");
    };
    const expired = () => {
      abort.current?.abort();
      session(undefined);
      fail("会话已过期，请重新进入。");
    };
    window.addEventListener("expired", expired);
    window.addEventListener("storage", sync);
    return () => {
      identity.current++;
      abort.current?.abort();
      window.removeEventListener("expired", expired);
      window.removeEventListener("storage", sync);
    };
  }, []);
  useEffect(() => {
    if (!s) return;
    let live = true;
    const recheck = async () => {
      if (document.hidden) return;
      try {
        const next = await api<Session>("/session");
        if (!live) return;
        if (
          !next.user ||
          next.user.id !== s.user?.id ||
          next.user.role !== s.user.role
        ) {
          void load("sync");
        } else if (s.needs_setup !== next.needs_setup || s.ai !== next.ai) {
          if (!next.ai) enable(false);
          session(next);
          login(null);
        }
      } catch {
        /* An offline tab can retry on the next API call. */
      }
    };
    document.addEventListener("visibilitychange", recheck);
    Promise.all([api<LibraryData>("/library"), api<Chat[]>("/chats")])
      .then(([db, c]) => {
        if (live) {
          library(db);
          history(c);
        }
      })
      .catch((e) => {
        if (live) notify(message(e));
      });
    return () => {
      document.removeEventListener("visibilitychange", recheck);
      live = false;
    };
  }, [s, revision]);
  useEffect(() => {
    if (!openMenu) return;
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]"))
        drawer(false);
    };
    const desktop = window.matchMedia?.("(min-width: 901px)");
    const closeDrawer = () => drawer(false);
    desktop?.addEventListener?.("change", closeDrawer);
    window.addEventListener("keydown", escape);
    document.querySelector<HTMLButtonElement>(".sidebar .mobile")?.focus();
    return () => {
      window.removeEventListener("keydown", escape);
      desktop?.removeEventListener?.("change", closeDrawer);
    };
  }, [openMenu]);
  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => notify(""), 3200);
      return () => clearTimeout(t);
    }
  }, [notice]);
  function navigate(target: Route) {
    if (busy) {
      notify("请先停止生成");
      return;
    }
    page(target);
    drawer(false);
    refresh((v) => v + 1);
  }
  function reset() {
    if (busy) {
      notify("请先停止生成");
      return;
    }
    seq.current++;
    fetching(false);
    choose(null);
    setTurns([]);
    search("");
    newDraft((v) => v + 1);
    navigate("chat");
  }
  async function openChat(id: number) {
    if (busy) return;
    const idReq = ++seq.current;
    navigate("chat");
    fetching(true);
    try {
      const r = await api<Turn[]>("/chats/" + id);
      if (seq.current === idReq) {
        setTurns(r);
        choose(id);
        newDraft((v) => v + 1);
      }
    } catch (e) {
      notify(message(e));
    } finally {
      if (seq.current === idReq) fetching(false);
    }
  }
  async function remove(c: Chat) {
    if (busy || !window.confirm("删除这条对话及全部问答记录？")) return;
    try {
      await api("/chats/" + c.id, "DELETE");
      if (c.id === cid) reset();
      await getChats();
    } catch (e) {
      notify(message(e));
    }
  }
  async function send(q: string) {
    if (abort.current) return;
    const controller = new AbortController();
    const owner = identity.current;
    abort.current = controller;
    wait(true);
    let current: Turn = {
      id: 0,
      question: q,
      answer: "",
      mode: "",
      vote: 0,
      comment: "",
      elapsed: 0,
      refs: [],
    };
    const prev = turns;
    setTurns([...prev, current]);
    try {
      await ask(
        { question: q, chat_id: cid, use_ai: ai },
        controller.signal,
        (ev) => {
          if (owner !== identity.current) return;
          current = {
            ...current,
            mode: ev.mode ?? current.mode,
            refs: ev.refs ?? current.refs,
            id: ev.id ?? current.id,
            elapsed: ev.elapsed ?? current.elapsed,
          };
          if (ev.type === "delta") current.answer += ev.text || "";
          if (ev.type === "replace") current.answer = ev.text || "";
          if (ev.chat_id) choose(ev.chat_id);
          setTurns([...prev, current]);
        },
      );
      if (owner === identity.current)
        getChats().catch((e) => notify(message(e)));
    } catch (e) {
      if (owner !== identity.current) return;
      if (!current.id) setTurns(prev);
      notify(
        controller.signal.aborted
          ? "已停止，请查看历史确认是否保存"
          : message(e),
      );
    } finally {
      if (abort.current === controller) {
        abort.current = null;
        wait(false);
      }
    }
  }
  if (failure)
    return (
      <div className="boot">
        <Logo />
        <ErrorText text={failure} />
        <button className="primary" onClick={() => location.reload()}>
          重新进入
        </button>
      </div>
    );
  if (!s || !s.user)
    return (
      <div className="boot">
        <Logo />
        <Loading />
      </div>
    );
  const user = s.user;
  const filtered = chats.filter((c) =>
    c.title.toLowerCase().includes(filter.trim().toLowerCase()),
  );
  return (
    <Appearance.Provider value={{ dark, motion }}>
      <div
        className={
          "shell " + (mini ? "mini " : "") + (openMenu ? "menu-open" : "")
        }
      >
        <div aria-hidden="true" className="sky">
          <i />
          <i />
          <i />
        </div>
        {openMenu && (
          <button
            className="scrim"
            onClick={() => drawer(false)}
            aria-label="关闭侧栏"
          />
        )}
        <aside id="sidebar" className="sidebar" aria-label="主导航">
          <div className="sidebrand">
            <Logo />
            <span className="spacer" />
            <button
              aria-label="收起侧栏"
              className="icon desktop"
              onClick={() => collapse(true)}
            >
              <PanelLeftClose />
            </button>
            <button
              className="icon mobile"
              onClick={() => drawer(false)}
              aria-label="关闭菜单"
            >
              <X />
            </button>
          </div>
          <button className="new primary" disabled={busy} onClick={reset}>
            <Plus />
            新对话
          </button>
          <nav>
            <button
              aria-current={route === "chat" ? "page" : undefined}
              className={route === "chat" ? "selected" : ""}
              onClick={() => navigate("chat")}
            >
              <MessageSquare />
              智能问答
            </button>
            <button
              aria-current={route === "library" ? "page" : undefined}
              className={route === "library" ? "selected" : ""}
              onClick={() => navigate("library")}
            >
              <BookOpen />
              制度资料库
              <span className="spacer" />
              <small>{lib.documents.length}</small>
            </button>
            {admin && (
              <button
                aria-current={route === "admin" ? "page" : undefined}
                className={route === "admin" ? "selected" : ""}
                onClick={() => navigate("admin")}
              >
                <LayoutDashboard />
                管理工作台
              </button>
            )}
          </nav>
          <div className="history-head">
            <History />
            最近对话
          </div>
          {chats.length > 4 && (
            <div className="search smallsearch">
              <Search />
              <input
                value={filter}
                onChange={(e) => search(e.target.value)}
                placeholder="查找对话"
              />
            </div>
          )}
          <div className="chat-list">
            {!filtered.length ? (
              <Empty>
                {chats.length ? "没有匹配的对话" : "还没有对话记录"}
              </Empty>
            ) : (
              filtered.map((c) => (
                <div
                  key={c.id}
                  className={cid === c.id && route === "chat" ? "picked" : ""}
                >
                  <button
                    className="chatname"
                    disabled={busy}
                    onClick={() => openChat(c.id)}
                  >
                    {c.title}
                  </button>
                  <div className="rowtools">
                    <button
                      className="icon"
                      aria-label="重命名对话"
                      onClick={() => edit(c)}
                    >
                      <Pencil />
                    </button>
                    <button
                      className="icon"
                      aria-label="删除对话"
                      onClick={() => remove(c)}
                    >
                      <Trash2 />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
          <button
            className="account"
            disabled={busy}
            onClick={() => {
              drawer(false);
              login("account");
            }}
          >
            <i>{guest ? <UserRound /> : user.name[0]}</i>
            <div>
              <b>{guest ? "访客模式" : user.name}</b>
              <small>
                {guest
                  ? "仅查公开资料"
                  : roles[user.role] +
                    (user.department ? " · " + user.department : "")}
              </small>
            </div>
            <span className="spacer" />
            <Settings2 />
          </button>
        </aside>
        <main inert={openMenu}>
          <header>
            <button
              className="icon mobile"
              onClick={() => drawer(true)}
              aria-label="菜单"
              aria-expanded={openMenu}
              aria-controls="sidebar"
            >
              <Menu />
            </button>
            {mini && (
              <button
                className="icon desktop"
                aria-label="展开侧栏"
                onClick={() => collapse(false)}
              >
                <PanelLeftOpen />
              </button>
            )}
            <span className="school">
              <GraduationCap />
              芜湖学院
            </span>
            <span className="crumb">
              <ChevronRight />
              {route === "chat"
                ? "智能问答"
                : route === "library"
                  ? "制度资料库"
                  : "管理工作台"}
            </span>
            <span className="spacer" />
            {controls}
            {guest ? (
              <button
                className="line account-top"
                disabled={busy}
                onClick={() => login("account")}
              >
                {s.needs_setup && s.local ? (
                  <>
                    <ShieldCheck />
                    初始化管理员
                  </>
                ) : (
                  <>
                    <LogIn />
                    登录 / 注册
                  </>
                )}
              </button>
            ) : (
              <button
                className="header-user"
                disabled={busy}
                onClick={() => login("account")}
              >
                <i>{user.name[0]}</i>
                <span>{user.name}</span>
                <ChevronDown />
              </button>
            )}
            <button
              className="icon mobile mobile-new"
              aria-label="新对话"
              onClick={reset}
            >
              <MessageSquarePlus />
            </button>
          </header>
          {route === "chat" ? (
            loading ? (
              <Loading />
            ) : (
              <Conversation
                key={draft}
                session={s}
                docs={lib.documents}
                busy={busy}
                turns={turns}
                open={read}
                send={send}
                notify={notify}
                stop={() => abort.current?.abort()}
                voted={(id, v, c) =>
                  setTurns((prev) =>
                    prev.map((t) =>
                      t.id === id ? { ...t, vote: v, comment: c } : t,
                    ),
                  )
                }
                ai={ai}
                switchAI={() => (ai ? enable(false) : askConsent(true))}
                goLibrary={() => navigate("library")}
              />
            )
          ) : route === "library" ? (
            <Library lib={lib} open={read} manage={false} />
          ) : admin ? (
            <Suspense fallback={<Loading />}>
              <Admin
                revision={revision}
                refresh={() => refresh((n) => n + 1)}
                open={read}
                session={s}
                notify={notify}
                account={() => login("key")}
              />
            </Suspense>
          ) : null}
        </main>
        {focus && (
          <Reader
            focus={focus}
            close={() => read(undefined)}
            refresh={() => refresh((n) => n + 1)}
          />
        )}
        {account && (
          <Account
            session={s}
            start={account}
            hasChats={chats.length > 0}
            close={() => login(null)}
            reload={load}
          />
        )}
        {rename && (
          <Modal title="重命名对话" close={() => edit(undefined)}>
            <form
              className="stack"
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api("/chats/" + rename.id, "PATCH", {
                    title: rename.title,
                  });
                  edit(undefined);
                  await getChats();
                } catch (e) {
                  notify(message(e));
                }
              }}
            >
              <input
                aria-label="对话标题"
                required
                value={rename.title}
                maxLength={52}
                onChange={(e) => edit({ ...rename, title: e.target.value })}
              />
              <button className="primary" disabled={!rename.title.trim()}>
                <Check />
                保存
              </button>
            </form>
          </Modal>
        )}
        {consent && (
          <Modal title="回答方式" close={() => askConsent(false)}>
            <div className="stack">
              <p>资料检索直接展示命中的条款或整理要点，不调用外部模型。</p>
              <p className="note">
                {guest
                  ? "使用 DeepSeek 需先登录。"
                  : !s.ai
                    ? "尚未设置 DeepSeek API Key。管理员可在服务器本机的账号设置中配置。"
                    : "开启后，仅对公开资料调用 " +
                      s.model +
                      "。当前问题、追问上下文和相关公开片段会发送至 DeepSeek，可能产生费用。请勿输入敏感信息。"}
              </p>
              {guest || (!s.ai && admin && s.local) ? (
                <button
                  className="primary"
                  onClick={() => {
                    askConsent(false);
                    login(guest ? "account" : "key");
                  }}
                >
                  {guest ? "进入账号" : "配置 DeepSeek"}
                </button>
              ) : s.ai ? (
                <button
                  className="primary"
                  onClick={() => {
                    enable(true);
                    askConsent(false);
                  }}
                >
                  <Sparkles />
                  同意并开启 DeepSeek
                </button>
              ) : null}
              <button className="line" onClick={() => askConsent(false)}>
                继续使用资料检索
              </button>
            </div>
          </Modal>
        )}
        {notice && (
          <div className="toast" role="status">
            {notice}
          </div>
        )}
      </div>
    </Appearance.Provider>
  );
}
