import { useEffect, useId, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  LogOut,
  ShieldCheck,
  UserRound,
  Fingerprint,
  BookOpen,
  GraduationCap,
} from "lucide-react";
import { api, type Session, roles, message } from "./api";
import { ErrorText, Modal, Logo } from "./common";
import { Folio } from "./folio";

const titles = {
  login: "登录章阅",
  setup: "创建本机管理员",
  register: "注册学生账号",
  profile: "我的账号",
  key: "连接 DeepSeek",
  password: "修改密码",
};
type Tab = keyof typeof titles;

function Secret({
  title,
  name,
  current = false,
  optional = false,
  placeholder,
}: {
  title: string;
  name: string;
  current?: boolean;
  optional?: boolean;
  placeholder?: string;
}) {
  const [reveal, show] = useState(false);
  const [caps, warn] = useState(false);
  const id = useId();
  return (
    <div className="secret">
      <label htmlFor={id}>{title}</label>
      <div className="field">
        {optional ? <KeyRound /> : <LockKeyhole />}
        <input
          id={id}
          name={name}
          type={reveal ? "text" : "password"}
          autoComplete={
            optional ? "off" : current ? "current-password" : "new-password"
          }
          required={!optional}
          minLength={optional ? undefined : 8}
          maxLength={optional ? 240 : 128}
          placeholder={placeholder || "至少 8 个字符"}
          onKeyUp={(e) => warn(e.getModifierState("CapsLock"))}
          onBlur={() => warn(false)}
          spellCheck={false}
          autoCapitalize="none"
        />
        <button
          type="button"
          className="icon"
          aria-label={(reveal ? "隐藏" : "显示") + title}
          onClick={() => show(!reveal)}
        >
          {reveal ? <EyeOff /> : <Eye />}
        </button>
      </div>
      {caps && <small className="caps">大写锁定已开启</small>}
    </div>
  );
}

type Props = {
  session: Session;
  start: "account" | "key";
  hasChats: boolean;
  close: () => void;
  reload: (action: string) => Promise<void>;
};

export function Account({ session: s, start, close, reload, hasChats }: Props) {
  const user = s.user;
  const member = user && user.role !== "guest";
  const canEditKey = user?.role === "admin" && s.local;
  const [tab, setTab] = useState<Tab>(
    s.needs_setup && s.local
      ? "setup"
      : start === "key" && canEditKey
        ? "key"
        : member
          ? "profile"
          : "login",
  );
  const [err, error] = useState("");
  const [busy, pending] = useState(false);
  const [info, notice] = useState("");
  const [username, write] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const creating = tab === "setup" || tab === "register";
  const auth = creating || tab === "login";
  function choose(t: Tab) {
    if (busy) return;
    setTab(t);
    error("");
    notice("");
  }
  useEffect(() => {
    if (!window.matchMedia?.("(pointer: coarse)").matches)
      form.current?.querySelector("input")?.focus({ preventScroll: true });
    form.current?.closest("dialog")?.scrollTo?.({ top: 0 });
  }, [tab]);

  async function submit(el: HTMLFormElement) {
    if (busy) return;
    const data = Object.fromEntries(new FormData(el));
    error("");
    notice("");
    if (auth) {
      const account = String(data.username).trim();
      if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(account)) {
        error("账号需为 3–32 位，可用英文字母、数字、点、短横线或下划线。");
        return;
      }
      data.username = account;
      if (creating && !String(data.name).trim()) {
        error("请填写显示名称。");
        return;
      }
    }
    if (
      (creating || tab === "password") &&
      data.confirm !== (data.password ?? data.new)
    ) {
      error("两次输入的密码不一致，请重新确认。");
      el.querySelector<HTMLInputElement>('input[name="confirm"]')?.focus();
      return;
    }
    delete data.confirm;
    if (tab === "password" && data.old === data.new) {
      error("新密码需要与原密码不同。");
      return;
    }
    if (
      tab === "key" &&
      !String(data.key).trim() &&
      s.ai &&
      !window.confirm("关闭本次运行的 DeepSeek 连接？")
    )
      return;
    pending(true);
    try {
      if (auth) {
        await api("/auth/" + tab, "POST", data);
        await reload(tab);
      } else if (tab === "key") {
        await api("/admin/key", "PUT", data);
        await reload("key");
      } else {
        await api("/password", "POST", data);
        choose("profile");
        notice("密码已更新，其他设备需要重新登录。");
      }
    } catch (e) {
      error(message(e));
    } finally {
      pending(false);
    }
  }

  async function logout() {
    pending(true);
    try {
      await api("/logout", "POST");
      await reload("logout");
    } catch (e) {
      error(message(e));
    } finally {
      pending(false);
    }
  }

  return (
    <Modal
      title={titles[tab]}
      close={() => !busy && close()}
      variant={auth ? "identity entry" : "identity settings"}
    >
      {auth && (
        <div className="identity-art">
          <Logo />
          <Folio />
          <div>
            <h3>
              {tab === "setup" ? "维护校园知识库" : "每个答案，都有出处。"}
            </h3>
            <p>
              {tab === "setup"
                ? "管理资料版本和访问范围，复核反馈与检索质量。"
                : "保存对话，随时回到引用的制度原文。"}
            </p>
          </div>
        </div>
      )}
      <div className="identity-main">
        {tab === "profile" && user ? (
          <div className="stack">
            <div className="person">
              <i>{user.name[0]}</i>
              <div>
                <b>{user.name}</b>
                <small>
                  @{user.username} · {roles[user.role]} {user.department}
                </small>
              </div>
            </div>
            <p className="note">
              对话保存在此服务中，管理员可复核问答。请勿输入个人敏感信息。
            </p>
            {info && (
              <p role="status" className="success">
                <Check />
                {info}
              </p>
            )}
            {canEditKey && (
              <button
                className="line setting"
                onClick={() => choose("key")}
                disabled={busy}
              >
                <KeyRound />
                DeepSeek API 配置
                <span className="spacer" />
                <small>{s.ai ? "已配置" : "未配置"}</small>
                <ChevronRight />
              </button>
            )}
            <button
              className="line setting"
              onClick={() => choose("password")}
              disabled={busy}
            >
              <ShieldCheck />
              修改密码
              <span className="spacer" />
              <ChevronRight />
            </button>
            <ErrorText text={err} />
            <button className="line danger" onClick={logout} disabled={busy}>
              <LogOut />
              退出登录
            </button>
          </div>
        ) : (
          <>
            {auth && (
              <div className="auth-title">
                <h2>{tab === "login" ? "欢迎回来" : titles[tab]}</h2>
                <p>
                  {tab === "setup"
                    ? "仅在服务器本机操作，首次使用需设置账号。"
                    : tab === "register"
                      ? "注册后可保存对话，继续上次的提问。"
                      : "学生和管理员均可在此登录。"}
                </p>
              </div>
            )}
            {auth && !s.needs_setup && (
              <div
                className="segmented auth-switch"
                role="group"
                aria-label="账号入口"
              >
                <button
                  className={tab === "login" ? "on" : ""}
                  disabled={busy}
                  aria-pressed={tab === "login"}
                  onClick={() => choose("login")}
                >
                  <Fingerprint />
                  账号登录
                </button>
                <button
                  className={tab === "register" ? "on" : ""}
                  disabled={busy}
                  aria-pressed={tab === "register"}
                  onClick={() => choose("register")}
                >
                  <GraduationCap />
                  学生注册
                </button>
              </div>
            )}
            <form
              className="stack"
              key={tab}
              ref={form}
              aria-busy={busy}
              onSubmit={(e) => {
                e.preventDefault();
                submit(e.currentTarget);
              }}
            >
              {auth && (
                <>
                  {s.needs_setup && !s.local && (
                    <p className="note">
                      请联系管理人员在服务器本机完成初始化。
                    </p>
                  )}
                  {creating && (
                    <label>
                      显示名称
                      <span className="field">
                        <UserRound />
                        <input
                          required
                          name="name"
                          maxLength={24}
                          autoComplete="nickname"
                          placeholder="怎么称呼你？"
                        />
                      </span>
                    </label>
                  )}
                  <label>
                    账号
                    <span className="field">
                      <Fingerprint />
                      <input
                        required
                        autoComplete="username"
                        name="username"
                        value={username}
                        onChange={(e) => write(e.target.value)}
                        autoCapitalize="none"
                        spellCheck={false}
                        minLength={3}
                        maxLength={32}
                        placeholder={
                          creating
                            ? "3–32 位英文字母、数字或 . _ -"
                            : "请输入账号"
                        }
                      />
                    </span>
                  </label>
                  <Secret
                    title="密码"
                    name="password"
                    current={!creating}
                    placeholder={creating ? undefined : "请输入密码"}
                  />
                  {creating && (
                    <Secret
                      title="确认密码"
                      name="confirm"
                      placeholder="请再次输入密码"
                    />
                  )}
                </>
              )}
              {tab === "key" && (
                <>
                  <p className="note">
                    当前模型 {s.model}，{s.ai ? "已配置凭据" : "尚未配置凭据"}
                    。密钥仅保存在服务进程内，重启后重新读取 .env
                    文件。留空提交可暂时关闭模型。
                  </p>
                  <Secret
                    title="DeepSeek API Key"
                    name="key"
                    optional
                    placeholder="sk-…"
                  />
                  <small>
                    登录用户主动开启生成时，问题、追问上下文和公开资料片段将发送至
                    DeepSeek，可能产生费用。
                  </small>
                </>
              )}
              {tab === "password" && (
                <>
                  <Secret
                    title="原密码"
                    name="old"
                    current
                    placeholder="请输入当前密码"
                  />
                  <Secret title="新密码" name="new" />
                  <Secret
                    title="确认新密码"
                    name="confirm"
                    placeholder="请再次输入新密码"
                  />
                </>
              )}
              {auth && hasChats && (
                <small className="guest-note">
                  访客对话是临时记录，登录或注册后会清除。
                </small>
              )}
              <ErrorText text={err} />
              <button
                className="primary"
                disabled={busy || (auth && s.needs_setup && !s.local)}
              >
                {busy ? <LoaderCircle className="spin" /> : null}
                {tab === "login"
                  ? "登录"
                  : tab === "register"
                    ? "注册并登录"
                    : tab === "setup"
                      ? "创建并登录"
                      : tab === "key"
                        ? "保存本次配置"
                        : "确认修改"}
                {!busy && <ArrowRight />}
              </button>
              {auth ? (
                <>
                  <button
                    type="button"
                    className="textbtn continue"
                    onClick={close}
                    disabled={busy}
                  >
                    <BookOpen />
                    以访客身份继续
                  </button>
                  <small className="privacy">
                    访客仅可查公开资料。管理员可复核问答内容。
                  </small>
                </>
              ) : (
                <button
                  type="button"
                  className="textbtn"
                  disabled={busy}
                  onClick={() => choose("profile")}
                >
                  <ArrowLeft />
                  返回账号
                </button>
              )}
            </form>
          </>
        )}
      </div>
    </Modal>
  );
}
