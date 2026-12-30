// @vitest-environment jsdom
import {
  render,
  screen,
  within,
  waitFor,
  cleanup,
  fireEvent,
} from "@testing-library/react";
import { beforeAll, afterAll, expect, test, vi } from "vitest";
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
afterAll(async () => {
  cleanup();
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
  cleanup();
}, 15000);
test("first run → publish text → inspect dashboard → retrieval regression → live question", async () => {
  render(<Root />);
  await see("初始化管理员");
  click("初始化管理员");
  const dialog = within(screen.getByRole("dialog"));
  fill(dialog.getByLabelText("显示名称"), "资料管理员");
  fill(dialog.getByLabelText("账号"), "demo-admin");
  fill(dialog.getByLabelText("密码"), "test-account-only");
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
  cleanup();
}, 15000);
