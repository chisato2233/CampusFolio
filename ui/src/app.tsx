import { useState, useEffect, useRef, lazy, Suspense } from "react";
import {
  BookOpen,
  Check,
  History,
  LayoutDashboard,
  Menu,
  MessageCircle,
  MessageSquarePlus,
  Pencil,
  Plus,
  Search,
  Settings2,
  ChevronDown,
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
import { Appearance, lightGlass, useAppearance } from "./appearance";
import "./style.css";
import "./workspace.css";
import "./glass.css";
import "./dashboard.css";
import "./night.css";
import "./home.css";
import "./identity.css";
import "./adaptive.css";
import "./stage.css";
const Admin = lazy(() => import("./admin"));
type Route = "chat" | "library" | "admin";
export function Root() {
  const { dark, motion, controls } = useAppearance();
  const [s, session] = useState<Session>(),
    [failure, fail] = useState("");
  const [route, page] = useState<Route>("chat"),
    [openMenu, drawer] = useState(false);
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
  // Distinguish a pending library from a failed request and a valid empty one.
  const [lib, library] = useState<LibraryData | null>(),
    [revision, refresh] = useState(0);
  const [ai, enable] = useState(false),
    [consent, askConsent] = useState(false),
    [draft, newDraft] = useState(0),
    [replay, replayIntro] = useState(0),
    [expanded, showChat] = useState(false);
  const identity = useRef(0);
  const menuButton = useRef<HTMLButtonElement>(null);
  const historyButton = useRef<HTMLButtonElement>(null);
  const abort = useRef<AbortController | null>(null),
    seq = useRef(0);
  const guest = s?.user?.role === "guest",
    admin = s?.user?.role === "admin";
  async function load(action?: string) {
    fail("");
    const attempt = ++identity.current;
    const switched = !!action && action !== "key";
    const signingIn =
      action === "login" || action === "register" || action === "setup";
    if (switched) {
      seq.current++;
      abort.current?.abort();
      abort.current = null;
      wait(false);
      // The guest form is already modal. Keep its progress visible during
      // verification, but hide private content immediately on logout or sync.
      if (!signingIn) session(undefined);
    }
    let next: Session;
    try {
      next = await api<Session>("/session");
      if (attempt !== identity.current) return;
      if (signingIn && (!next.user || next.user.role === "guest")) {
        throw new Error("登录状态未保存，请允许本站使用 Cookie 后重试。");
      }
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
    library(undefined);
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
    showChat(false);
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
    api<LibraryData>("/library")
      .then((db) => {
        if (live) library(db);
      })
      .catch((e) => {
        if (!live) return;
        library((current) => current ?? null);
        notify(message(e));
      });
    api<Chat[]>("/chats")
      .then((rows) => {
        if (live) history(rows);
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
    window.addEventListener("keydown", escape);
    document.querySelector<HTMLButtonElement>(".sidebar .close-menu")?.focus();
    return () => {
      window.removeEventListener("keydown", escape);
      if (!document.querySelector("dialog[open]")) {
        (menuButton.current?.offsetWidth
          ? menuButton
          : historyButton
        ).current?.focus();
      }
    };
  }, [openMenu]);
  useEffect(() => {
    if (notice) {
      const t = setTimeout(() => notify(""), 3200);
      return () => clearTimeout(t);
    }
  }, [notice]);
  function openHistory() {
    notify("");
    drawer(true);
  }
  function navigate(target: Route) {
    if (busy) {
      notify("请先停止生成");
      return;
    }
    if (target === "library" && lib === null) library(undefined);
    page(target);
    drawer(false);
    refresh((v) => v + 1);
  }
  function reset(intoChat = true) {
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
    showChat(intoChat);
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
  const home = route === "chat" && !turns.length && !loading;
  const sections = (
    <>
      <button
        aria-current={route === "chat" ? "page" : undefined}
        onClick={() => {
          showChat(true);
          if (route !== "chat") navigate("chat");
          else {
            drawer(false);
            document
              .querySelector<HTMLTextAreaElement>(".composer textarea")
              ?.focus();
          }
        }}
      >
        <MessageCircle />
        智能问答
      </button>
      <button
        aria-current={route === "library" ? "page" : undefined}
        onClick={() => navigate("library")}
      >
        <BookOpen />
        制度资料库
      </button>
      {admin && (
        <button
          aria-current={route === "admin" ? "page" : undefined}
          onClick={() => navigate("admin")}
        >
          <LayoutDashboard />
          管理工作台
        </button>
      )}
    </>
  );
  return (
    <Appearance.Provider value={{ dark, motion }}>
      <div
        className={
          "shell" + (home ? " home" : "") + (openMenu ? " menu-open" : "")
        }
        onPointerMove={motion ? lightGlass : undefined}
      >
        <div aria-hidden="true" className="sky" />
        {openMenu && (
          <>
            <button
              className="scrim"
              tabIndex={-1}
              onClick={() => drawer(false)}
              aria-label="关闭侧栏"
            />
            <aside id="sidebar" className="sidebar" aria-label="对话菜单">
              <div className="sidebrand">
                <Logo />
                <span className="spacer" />
                <button
                  className="icon close-menu"
                  onClick={() => drawer(false)}
                  aria-label="关闭菜单"
                >
                  <X />
                </button>
              </div>
              <button
                className="new primary"
                disabled={busy}
                onClick={() => reset()}
              >
                <Plus /> 新对话
              </button>
              <nav aria-label="切换页面">{sections}</nav>
              <div className="history-head">
                <History />
                最近对话
              </div>
              {chats.length > 4 && (
                <div className="search smallsearch">
                  <Search />
                  <input
                    aria-label="查找对话"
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
                      className={
                        cid === c.id && route === "chat" ? "picked" : ""
                      }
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
                <i>{guest ? <UserRound /> : Array.from(user.name)[0]}</i>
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
          </>
        )}
        <main inert={openMenu}>
          <header>
            <div className="mast">
              <button
                ref={menuButton}
                className="icon mobile"
                onClick={openHistory}
                aria-label="菜单"
                aria-expanded={openMenu}
                aria-controls={openMenu ? "sidebar" : undefined}
              >
                <Menu />
              </button>
              <button
                aria-label="章阅首页"
                title={
                  home && !expanded && motion ? "重播入场动画" : "返回首页"
                }
                className="home-link"
                onClick={() => {
                  if (turns.length || loading) reset(false);
                  else if (home && !expanded && motion)
                    replayIntro((n) => n + 1);
                  else {
                    showChat(false);
                    if (!home) navigate("chat");
                  }
                }}
              >
                <Logo />
              </button>
            </div>
            <nav className="sections" aria-label="主导航" data-route={route}>
              {sections}
              <button
                ref={historyButton}
                aria-expanded={openMenu}
                aria-controls={openMenu ? "sidebar" : undefined}
                onClick={openHistory}
              >
                <History />
                最近对话
              </button>
            </nav>
            <div className="utilities">
              {!home && (
                <button
                  className="line start-chat"
                  aria-label="新对话"
                  title="新对话"
                  disabled={busy}
                  onClick={() => reset()}
                >
                  <MessageSquarePlus /> <span>新对话</span>
                </button>
              )}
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
                      <UserRound />
                      登录 / 注册
                    </>
                  )}
                </button>
              ) : (
                <button
                  className="header-user"
                  aria-label={
                    "我的账号 · " + user.name + " · " + roles[user.role]
                  }
                  disabled={busy}
                  onClick={() => login("account")}
                >
                  <i>{Array.from(user.name)[0]}</i>
                  <span>{user.name}</span>
                  <ChevronDown />
                </button>
              )}
            </div>
          </header>
          {/* Keep an unsent question while looking up a policy. A new chat or
              an identity change resets the entire draft through its key. */}
          {route === "chat" && loading && <Loading />}
          <Conversation
            key={draft}
            replay={replay}
            expanded={expanded}
            showChat={showChat}
            active={route === "chat" && !loading}
            docs={lib === null ? null : lib?.documents}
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
          {route === "library" ? (
            lib ? (
              <Library lib={lib} open={read} manage={false} />
            ) : lib === null ? (
              <Empty>
                资料库加载失败
                <button
                  className="line"
                  onClick={() => {
                    library(undefined);
                    refresh((n) => n + 1);
                  }}
                >
                  重试
                </button>
              </Empty>
            ) : (
              <Loading />
            )
          ) : route === "admin" && admin ? (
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
