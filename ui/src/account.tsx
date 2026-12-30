import { useState } from "react";
import { KeyRound, LogOut, ShieldCheck, UserRound } from "lucide-react";
import { api, type Session, roles, message } from "./api";
import { ErrorText, Modal } from "./common";
export function Account({
  session: s,
  close,
  reload,
}: {
  session: Session;
  close: () => void;
  reload: () => Promise<void>;
}) {
  const user = s.user,
    member = user && user.role !== "guest";
  const [tab, setTab] = useState(
    s.needs_setup && s.local ? "setup" : member ? "profile" : "login",
  );
  const [err, error] = useState(""),
    [busy, b] = useState(false),
    [info, notice] = useState("");
  const choose = (t: string) => {
    setTab(t);
    error("");
    notice("");
  };
  const auth = ["login", "setup", "register"].includes(tab);
  async function submit(form: HTMLFormElement) {
    const data = Object.fromEntries(new FormData(form));
    error("");
    notice("");
    b(true);
    try {
      if (auth) {
        await api("/auth/" + tab, "POST", data);
        await reload();
        close();
      } else if (tab === "key") {
        await api("/admin/key", "PUT", data);
        await reload();
        close();
      } else {
        await api("/password", "POST", data);
        choose("profile");
        notice("密码已更新，其他设备需要重新登录。");
      }
    } catch (e) {
      error(message(e));
    } finally {
      b(false);
    }
  }
  return (
    <Modal
      title={
        (
          {
            login: "登录章阅",
            setup: "创建本机管理员",
            register: "注册学生账号",
            profile: "我的账号",
            key: "连接 DeepSeek",
            password: "修改密码",
          } as Record<string, string>
        )[tab]
      }
      close={close}
    >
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
            对话会保存在本机服务中，管理员可查看问答以核查错误。请勿输入个人敏感信息。
          </p>
          {info && <p>{info}</p>}
          {user.role === "admin" && s.local && (
            <button className="line" onClick={() => choose("key")}>
              <KeyRound />
              DeepSeek API 配置
            </button>
          )}
          <button className="line" onClick={() => choose("password")}>
            <ShieldCheck />
            修改密码
          </button>
          <button
            className="line danger"
            onClick={async () => {
              try {
                await api("/logout", "POST");
                await reload();
                close();
              } catch (e) {
                error(message(e));
              }
            }}
          >
            <LogOut />
            退出登录
          </button>
        </div>
      ) : (
        <form
          className="stack"
          key={tab}
          onSubmit={(e) => {
            e.preventDefault();
            submit(e.currentTarget);
          }}
        >
          {auth && (
            <>
              {s.needs_setup && (
                <p className="note">
                  {s.local
                    ? "首次使用，请设置管理员账号。可在后台管理知识库和模型。"
                    : "请联系管理人员在服务器本机完成初始化。"}
                </p>
              )}
              {tab !== "login" && (
                <label>
                  显示名称
                  <input
                    required
                    name="name"
                    maxLength={24}
                    placeholder="怎么称呼你？"
                  />
                </label>
              )}
              <label>
                账号
                <input
                  required
                  autoComplete="username"
                  name="username"
                  minLength={3}
                  maxLength={32}
                  placeholder="字母、数字、点、短横线或下划线"
                />
              </label>
              <label>
                密码
                <input
                  type="password"
                  name="password"
                  required
                  autoComplete={
                    tab === "login" ? "current-password" : "new-password"
                  }
                  minLength={8}
                  maxLength={128}
                  placeholder="至少 8 个字符"
                />
              </label>
              <small>
                访客对话为临时记录，登录或注册后不保留。管理员可以复核问答内容。
              </small>
              <button
                className="primary"
                disabled={busy || (s.needs_setup && !s.local)}
              >
                <UserRound />
                {tab === "login"
                  ? "登录"
                  : tab === "setup"
                    ? "创建并登录"
                    : "注册并登录"}
              </button>
              {!s.needs_setup && (
                <button
                  type="button"
                  className="textbtn"
                  onClick={() => choose(tab === "login" ? "register" : "login")}
                >
                  {tab === "login"
                    ? "还没有账号？注册学生账号"
                    : "已有账号，去登录"}
                </button>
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
              <label>
                DeepSeek API Key
                <input
                  type="password"
                  name="key"
                  autoComplete="off"
                  placeholder="sk-…"
                />
              </label>
              <small>
                登录用户主动开启生成时，问题、追问上下文和公开资料片段将发送至
                DeepSeek，可能产生费用。
              </small>
              <button className="primary" disabled={busy}>
                保存本次配置
              </button>
            </>
          )}
          {tab === "password" && (
            <>
              <label>
                原密码
                <input
                  name="old"
                  type="password"
                  autoComplete="current-password"
                  required
                />
              </label>
              <label>
                新密码
                <input
                  type="password"
                  name="new"
                  minLength={8}
                  maxLength={128}
                  required
                  autoComplete="new-password"
                />
              </label>
              <button className="primary" disabled={busy}>
                确认修改
              </button>
            </>
          )}
          {!auth && (
            <button
              type="button"
              className="textbtn"
              onClick={() => choose("profile")}
            >
              返回账号
            </button>
          )}
        </form>
      )}
      <ErrorText text={err} />
    </Modal>
  );
}
