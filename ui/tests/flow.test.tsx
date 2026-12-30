// @vitest-environment jsdom
import {
  render,
  screen,
  within,
  waitFor,
  cleanup,
  fireEvent,
} from "@testing-library/react";
import { beforeAll, afterAll, afterEach, expect, test, vi } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { writeFileSync, existsSync } from "node:fs";

import { join, resolve } from "node:path";
import { createServer } from "node:net";
import { Root } from "../src/app";

let server: ChildProcess;
let cookie = "";
const nativeFetch = globalThis.fetch;
function capture(name: string) {
  if (process.env.CAMPUS_LAYOUT_OUT)
    writeFileSync(
      join(process.env.CAMPUS_LAYOUT_OUT, name + ".html"),
      document.body.innerHTML,
    );
}
beforeAll(async () => {
  const port = await new Promise<number>((resolvePort) => {
    const sock = createServer();
    sock.listen(0, "127.0.0.1", () => {
      const port = (sock.address() as { port: number }).port;
      sock.close(() => resolvePort(port));
    });
  });
  const base = "http://127.0.0.1:" + port;
  const local = resolve(
    process.platform === "win32"
      ? "../.venv/Scripts/python.exe"
      : "../.venv/bin/python",
  );
  const python =
    process.env.CAMPUS_PYTHON || (existsSync(local) ? local : "python");
  server = spawn(python, ["-m", "benchmark.testserver"], {
    cwd: resolve(".."),
    windowsHide: true,
    env: {
      ...process.env,
      CAMPUS_PORT: String(port),
      CAMPUS_OPEN: "0",
      CAMPUS_HOST: "127.0.0.1",
      CAMPUS_SEED: "1",
      CAMPUS_COOKIE_SECURE: "0",
      CAMPUS_HOSTS: "127.0.0.1",
      DEEPSEEK_API_KEY: "",
    },
  });
  for (let n = 0; n < 70; n++) {
    try {
      if ((await nativeFetch(base + "/api/health")).ok) break;
    } catch {}
    await new Promise((ok) => setTimeout(ok, 200));
  }
  vi.stubGlobal("fetch", async (url: string, opts: RequestInit = {}) => {
    const r = await nativeFetch(base + url, {
      ...opts,
      headers: { ...opts.headers, cookie },
    });
    const next = r.headers.get("set-cookie");
    if (next) cookie = next.split(";")[0];
    return r;
  });
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
  Element.prototype.scrollIntoView = () => {};
  window.matchMedia = () => ({ matches: false }) as MediaQueryList;
}, 20000);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});
afterAll(async () => {
  vi.unstubAllGlobals();
  if (server && server.exitCode === null) {
    const wait = new Promise((done) => server.once("exit", done));
    server.stdin?.end();
    expect(await wait).toEqual(0);
  }
});
const click = (s: string) => fireEvent.click(screen.getByText(s));
const fill = (el: HTMLElement, value: string) =>
  fireEvent.change(el, { target: { value } });
const see = (txt: string | RegExp) =>
  screen.findByText(txt, {}, { timeout: 4500 });

test("guest → ask → source → follow-up → feedback → library", async () => {
  render(<Root />);
  fireEvent.click(await see("开始聊天"));
  await see("16 份资料");
  click("图书馆可以借多少本书？");
  await see(/每位读者最多可借/);
  await screen.findByLabelText("复制回答");
  capture("answer");
  fireEvent.click(screen.getByLabelText("查看依据 1"));
  await see(/当前引用/);
  expect(screen.getByRole("dialog").textContent).toContain("120 天");
  capture("reader");
  fireEvent.click(screen.getByLabelText("关闭"));
  fill(screen.getByLabelText("输入问题"), "那可以续借多久？");
  fireEvent.click(screen.getByLabelText("发送"));
  await see(/延长 30 天/);
  await waitFor(() =>
    expect(screen.getAllByLabelText("有帮助")).toHaveLength(2),
  );
  fireEvent.click(screen.getAllByLabelText("有帮助")[1]);
  await see("已记录反馈");
  click("制度资料库");
  await see("图书馆读者借阅规则");
  fill(screen.getByLabelText("搜索资料"), "论文");
  expect(screen.queryByText("图书馆读者借阅规则")).toBeNull();
  expect(screen.getByText("毕业设计（论文）撰写规范")).toBeDefined();
}, 15000);
test("first run → publish text → inspect dashboard → retrieval regression → live question", async () => {
  render(<Root />);
  await see("初始化管理员");
  click("初始化管理员");
  const dialog = within(screen.getByRole("dialog"));
  fill(dialog.getByLabelText("显示名称"), "资料管理员");
  fill(dialog.getByLabelText("账号"), "demo-admin");
  fill(dialog.getByLabelText("密码"), "test-account-only");
  fill(dialog.getByLabelText("确认密码"), "test-account-only");
  fireEvent.click(dialog.getByText("创建并登录"));
  await see("管理工作台");
  click("管理工作台");
  await see("高频问题");
  click("知识库");
  await see("添加资料");
  click("添加资料");
  click("录入文本");
  const form = within(screen.getByRole("dialog"));
  fill(form.getByLabelText("资料标题"), "校园展厅开放办法");
  fill(
    form.getByLabelText(/正文 · 可编辑/),
    "校园展厅在每周三向全体学生开放，开放日不收取门票。",
  );
  fireEvent.click(form.getByText("确认导入"));
  await see("校园展厅开放办法");
  capture("library");
  click("检索评测");
  await see("前三命中率");
  expect(screen.getAllByText("通过").length).toBeGreaterThanOrEqual(16);
  capture("evaluation");
  click("用户权限");
  await see("当前账号");
  click("新对话");
  await see("17 份资料");
  fill(screen.getByLabelText("输入问题"), "校园展厅开放日是周几？");
  fireEvent.click(screen.getByLabelText("发送"));
  await see(/每周三向全体学生开放/);
  await screen.findByLabelText("复制回答");
  click("管理工作台");
  await see("高频问题");
  capture("dashboard");
}, 15000);
async function asGuest() {
  const session = await (await fetch("/api/session")).json();
  if (session.needs_setup) {
    await fetch("/api/auth/setup", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Campus": "1" },
      body: JSON.stringify({
        name: "资料管理员",
        username: "demo-admin",
        password: "test-account-only",
      }),
    });
  }
  await fetch("/api/logout", { method: "POST", headers: { "X-Campus": "1" } });
}

const accountDialog = () => within(screen.getByRole("dialog"));

test("guest controls, preferences, registration, change password, student permissions and logout", async () => {
  await asGuest();
  render(<Root />);
  await see("登录 / 注册");
  click("开始聊天");
  await see("图书馆可以借多少本书？");
  capture("guest");
  fireEvent.keyDown(document, { key: "/" });
  expect(document.activeElement).toBe(screen.getByLabelText("输入问题"));
  const toggle = (label: string) =>
    fireEvent.click(screen.getByLabelText(label));
  expect(document.documentElement.dataset.theme).toBe("night");
  toggle("切换浅色模式");
  expect(document.documentElement.dataset.theme).toBe("day");
  expect(localStorage.getItem("folio.dark")).toBe("off");
  toggle("切换深色模式");
  expect(document.documentElement.dataset.theme).toBe("night");
  toggle("暂停界面动效");
  expect(document.documentElement.dataset.motion).toBe("still");
  toggle("开启界面动效");
  const book = screen.getByLabelText("翻动书页，换一组问题");
  fireEvent.keyDown(book, { key: "ArrowLeft" });
  await see("综合测评的智育占比是多少？");
  fireEvent.keyDown(book, { key: "ArrowRight" });
  await see("图书馆可以借多少本书？");
  toggle("翻动书页，换一组问题");
  await see("国家助学金分哪几档？");
  click("换一组");
  await see("综合测评的智育占比是多少？");
  fill(screen.getByLabelText("输入问题"), "还没发出的访客问题");
  click("登录 / 注册");
  await see("账号登录");
  capture("login");
  click("以访客身份继续");
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByDisplayValue("还没发出的访客问题")).toBeDefined();
  click("登录 / 注册");
  click("学生注册");
  capture("signup");
  const f = accountDialog();
  fill(f.getByLabelText("显示名称"), "演示同学");
  fill(f.getByLabelText("账号"), "bad space");
  fill(f.getByLabelText("密码"), "student-test-pass");
  fill(f.getByLabelText("确认密码"), "different-pass");
  click("注册并登录");
  await see(/账号需为/);
  expect(document.activeElement).toBe(f.getByLabelText("账号"));
  expect(f.getByLabelText("账号").getAttribute("aria-describedby")).toBe(
    f.getByRole("alert").id,
  );
  fill(f.getByLabelText("账号"), "student01");
  click("注册并登录");
  await see(/两次输入的密码不一致/);
  expect(document.activeElement).toBe(f.getByLabelText("确认密码"));
  toggle("显示密码");
  expect(f.getByLabelText("密码").getAttribute("type")).toBe("text");
  toggle("隐藏密码");
  fill(f.getByLabelText("确认密码"), "student-test-pass");
  click("注册并登录");
  await see("学生账号已创建");
  expect(screen.queryByDisplayValue("还没发出的访客问题")).toBeNull();
  expect(screen.queryByText("管理工作台")).toBeNull();
  expect((await fetch("/api/admin/users")).status).toBe(403);
  fireEvent.click(screen.getByRole("button", { name: /学生$/ }));
  await see("修改密码");
  capture("profile");
  click("修改密码");
  fill(freshField("原密码"), "student-test-pass");
  fill(freshField("新密码"), "new-student-test-pass");
  fill(freshField("确认新密码"), "new-student-test-pass");
  click("确认修改");
  await see(/密码已更新/);
  click("退出登录");
  await see("登录 / 注册");
  click("登录 / 注册");
  fill(freshField("账号"), "student01");
  fill(freshField("密码"), "student-test-pass");
  click("登录");
  await see(/账号或密码不正确/);
  fill(freshField("密码"), "new-student-test-pass");
  click("登录");
  await see("欢迎回来，演示同学");
  expect(screen.queryByText("管理工作台")).toBeNull();
}, 20000);

const freshField = (name: string) => accountDialog().getByLabelText(name);

test("admin uses the shared login, can configure the model and return to the dashboard", async () => {
  await asGuest();
  render(<Root />);
  await see("登录 / 注册");
  click("登录 / 注册");
  fill(freshField("账号"), "demo-admin");
  fill(freshField("密码"), "test-account-only");
  click("登录");
  await see("管理工作台");
  click("管理工作台");
  await see("高频问题");
  const day = screen.getAllByRole("button", { name: /次提问$/ })[6];
  fireEvent.click(day);
  expect(day.getAttribute("aria-pressed")).toBe("true");
  fill(screen.getByLabelText("筛选审计记录"), "不存在的审计记录");
  await see("没有匹配的记录");
  fireEvent.click(screen.getByLabelText("清空筛选"));
  expect(screen.queryByText("没有匹配的记录")).toBeNull();
  click("账号与模型配置");
  await see("连接 DeepSeek");
  expect(screen.getByLabelText("DeepSeek API Key").getAttribute("type")).toBe(
    "password",
  );
  click("保存本次配置");
  await see("已关闭本次运行的模型");
  expect(screen.getByText("高频问题")).toBeDefined();
  click("用户权限");
  await see("当前账号");
  capture("people");
  fill(screen.getByLabelText("查找成员"), "DEMO-ADMIN");
  expect(screen.getByText("当前账号")).toBeDefined();
  fill(screen.getByLabelText("筛选成员"), "disabled");
  await see("没有匹配的成员");
  click("检索评测");
  await see("前三命中率");
  fireEvent.click(screen.getByLabelText(/只看待检查/));
  await see("没有待检查的样例");
  await fetch("/api/logout", { method: "POST", headers: { "X-Campus": "1" } });
  fireEvent(
    window,
    new StorageEvent("storage", { key: "folio.session", newValue: "updated" }),
  );
  await see("登录 / 注册");
  expect(screen.queryByText("管理工作台")).toBeNull();
  expect(screen.queryByText("前三命中率")).toBeNull();
}, 15000);

test("a pending draft and group survive opening policies and history until a new chat", async () => {
  await asGuest();
  render(<Root />);
  fireEvent.click(await see("开始聊天"));
  const documents = await see(/^[1-9]\d* 份资料$/);
  fireEvent.click(screen.getByLabelText("第 2 组"));
  await see("国家助学金分哪几档？");
  expect(screen.getByLabelText("第 2 组").getAttribute("aria-pressed")).toBe(
    "true",
  );
  fill(screen.getByLabelText("输入问题"), "想核对一下申请条件");
  fireEvent.click(documents);
  await see("图书馆读者借阅规则");
  expect(screen.queryByLabelText("输入问题")).toBeNull();
  click("智能问答");
  await see("国家助学金分哪几档？");
  expect(screen.getByDisplayValue("想核对一下申请条件")).toBeDefined();
  click("制度资料库");
  fireEvent.click(screen.getByLabelText("章阅首页"));
  expect(screen.queryByLabelText("输入问题")).toBeNull();
  click("继续聊天");
  expect(screen.getByDisplayValue("想核对一下申请条件")).toBeDefined();
  expect(document.activeElement).toBe(screen.getByLabelText("输入问题"));
  click("最近对话");
  const close = screen.getByLabelText("关闭菜单");
  expect(document.activeElement).toBe(close);
  fireEvent.keyDown(document, { key: "/" });
  expect(document.activeElement).toBe(close);
  fireEvent.keyDown(window, { key: "Escape" });
  expect(screen.queryByLabelText("关闭菜单")).toBeNull();
  expect(screen.getByDisplayValue("想核对一下申请条件")).toBeDefined();
  fireEvent.click(screen.getByLabelText("菜单"));
  click("新对话");
  await see("图书馆可以借多少本书？");
  expect(screen.queryByDisplayValue("想核对一下申请条件")).toBeNull();
}, 15000);

test("sign-in and registration share the account but never a password, and await verification", async () => {
  await asGuest();
  render(<Root />);
  await see("登录 / 注册");
  click("登录 / 注册");
  fill(freshField("账号"), "demo-admin");
  fill(freshField("密码"), "short");
  click("登录");
  await see(/密码至少需要/);
  expect(document.activeElement).toBe(freshField("密码"));
  click("学生注册");
  expect((freshField("账号") as HTMLInputElement).value).toBe("demo-admin");
  expect((freshField("密码") as HTMLInputElement).value).toBe("");
  fill(freshField("显示名称"), "测试读者");
  fill(freshField("密码"), "unsubmitted-secret");
  expect(screen.getByText("测试读者")).toBeDefined();
  expect(screen.queryByText("unsubmitted-secret")).toBeNull();
  click("账号登录");
  expect((freshField("密码") as HTMLInputElement).value).toBe("");

  const request = globalThis.fetch;
  let resume!: () => void;
  const hold = new Promise<void>((resolve) => {
    resume = resolve;
  });
  let attempts = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, opts) => {
    if (url === "/api/auth/login") {
      attempts++;
      await hold;
    }
    return request(url, opts);
  });
  fill(freshField("密码"), "test-account-only");
  click("登录");
  const submitting = await see("正在验证账号…");
  try {
    expect(submitting.hasAttribute("disabled")).toBe(true);
    expect(screen.getByText("学生注册").hasAttribute("disabled")).toBe(true);
    fireEvent.submit(submitting.closest("form")!);
    fireEvent.click(screen.getByLabelText("关闭"));
    expect(screen.getByRole("dialog")).toBeDefined();
    expect(attempts).toBe(1);
  } finally {
    resume();
  }
  await see("管理工作台");
  expect(screen.queryByRole("dialog")).toBeNull();
}, 15000);

test("a slow or interrupted library request keeps the draft and allows a retry", async () => {
  await asGuest();
  const request = globalThis.fetch;
  let resume!: () => void;
  const hold = new Promise<void>((resolve) => {
    resume = resolve;
  });
  let attempts = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url, opts) => {
    if (url === "/api/library" && ++attempts <= 2) {
      await hold;
      return new Response(JSON.stringify({ detail: "请求超时" }), {
        status: 503,
      });
    }
    return request(url, opts);
  });
  render(<Root />);
  fireEvent.click(await see("开始聊天"));
  await see(/正在读取芜湖学院的制度资料/);
  expect(screen.queryByText("0 份资料")).toBeNull();
  const input = screen.getByLabelText("输入问题");
  fill(input, "如何借书");
  fireEvent.keyDown(input, { key: "Enter", isComposing: true });
  fireEvent.keyDown(input, { key: "Enter", keyCode: 229 });
  expect(screen.getByDisplayValue("如何借书")).toBeDefined();
  resume();
  await see("重新连接资料库");
  click("重新连接资料库");
  await see("重试");
  click("重试");
  await see("图书馆读者借阅规则");
  click("智能问答");
  expect(screen.getByDisplayValue("如何借书")).toBeDefined();
  await see("图书馆可以借多少本书？");
}, 15000);

test("the stage changes shapes independently of chat and restores unsent text", async () => {
  await asGuest();
  render(<Root />);
  await see("无限环");
  expect(screen.queryByLabelText("输入问题")).toBeNull();
  const stage = screen.getByLabelText("切换立体形态");
  fireEvent.click(stage);
  await see("双轨");
  fireEvent.click(screen.getByLabelText("下一种形态"));
  await see("花结");
  fireEvent.keyDown(stage, { key: "ArrowRight" });
  await see("波浪");
  fireEvent.click(screen.getByLabelText("上一种形态"));
  click("智能问答");
  expect(document.activeElement).toBe(screen.getByLabelText("输入问题"));
  await see("图书馆可以借多少本书？");
  fill(screen.getByLabelText("输入问题"), "请问开馆时间");
  fireEvent.keyDown(document, { key: "Escape" });
  expect(document.activeElement).toBe(screen.getByText("继续聊天"));
  expect(screen.getByText("花结")).toBeDefined();
  const artwork = screen.getByLabelText("切换立体形态");
  fireEvent.click(screen.getByLabelText("章阅首页"));
  expect(screen.getByLabelText("切换立体形态")).not.toBe(artwork);
  expect(screen.getByText("花结")).toBeDefined();
  fireEvent.keyDown(document, { key: "/" });
  expect(document.activeElement).toBe(screen.getByDisplayValue("请问开馆时间"));
  fireEvent.click(screen.getByLabelText("收起聊天"));
  click("继续聊天");
  expect(screen.getByDisplayValue("请问开馆时间")).toBeDefined();
}, 15000);
