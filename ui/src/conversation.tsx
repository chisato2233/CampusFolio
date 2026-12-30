import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Check,
  Copy,
  FileText,
  GraduationCap,
  Library,
  Lightbulb,
  RefreshCw,
  ScrollText,
  ShieldCheck,
  Sparkles,
  Square,
  SunMoon,
  ThumbsDown,
  ThumbsUp,
  Trophy,
  Wallet,
  Clock,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  MousePointer2,
} from "lucide-react";
import {
  api,
  type Focus,
  type Notify,
  type Policy,
  type Turn,
  message,
  modes,
} from "./api";
import { Logo, Modal, ErrorText } from "./common";
import { Folio } from "./folio";
import { forms } from "./book";
import { useScene } from "./appearance";
const questions = [
  [
    "paper",
    "毕业设计",
    ["毕业设计正文", "至少要写多少字？"],
    GraduationCap,
    "iris",
  ],
  ["merit", "奖学金", ["校内一等奖学金", "能拿多少钱？"], Trophy, "peach"],
  ["library", "图书借阅", ["图书馆可以借", "多少本书？"], BookOpen, "aqua"],
  ["checkin", "校园生活", ["晚上几点", "开始签到？"], SunMoon, "blue"],
  ["grant", "助学政策", ["国家助学金", "分哪几档？"], Wallet, "iris"],
  ["work", "勤工助学", ["勤工助学每周", "最多工作几小时？"], Clock, "peach"],
  ["appeal", "学生权益", ["校内申诉要在", "几天内提出？"], ShieldCheck, "aqua"],
  ["dorm", "公寓管理", ["宿舍允许", "用电吹风吗？"], Lightbulb, "blue"],
  ["score", "学年考评", ["综合测评的", "智育占比是多少？"], ScrollText, "iris"],
  ["national", "国家奖学金", ["大一能申请", "国家奖学金吗？"], Trophy, "peach"],
  ["relief", "困难补助", ["临时困难补助", "可以领几次？"], Wallet, "aqua"],
  ["school", "学籍管理", ["本科生可以", "休学几次？"], GraduationCap, "blue"],
] as const;
function Answer({
  turn: t,
  open,
  notify,
  voted,
}: {
  turn: Turn;
  open: (f: Focus) => void;
  notify: Notify;
  voted: (id: number, v: number, c: string) => void;
}) {
  const [feedback, show] = useState(false),
    [copied, copy] = useState(false),
    [err, error] = useState("");
  async function vote(v: number, c = "") {
    try {
      await api("/turns/" + t.id + "/vote", "PUT", { vote: v, comment: c });
      voted(t.id, v, c);
      show(false);
      notify(v ? "已记录反馈" : "已撤回反馈");
    } catch (e) {
      error(message(e));
    }
  }
  function cite(index: number) {
    const ref = t.refs[index];
    if (ref) open({ id: ref.doc_id, seq: ref.seq, version: ref.version });
  }
  return (
    <article className="exchange">
      <div className="bubble">{t.question}</div>
      <div className="answer">
        <div className="byline">
          <Logo small />
          <b>章阅</b>
          <span>{modes[t.mode] || "正在检索"}</span>
        </div>
        {!t.answer ? (
          <div className="typing">
            <i />
            <i />
            <i />
          </div>
        ) : (
          <div className="reply">
            {t.answer.split(/(\[\d+\])/g).map((part, i) => {
              const n = Number(part.slice(1, -1));
              return /^\[\d+\]$/.test(part) && t.refs[n - 1] ? (
                <button
                  className="cite"
                  key={i}
                  onClick={() => cite(n - 1)}
                  aria-label={"查看依据 " + n}
                >
                  {n}
                </button>
              ) : (
                part
              );
            })}
          </div>
        )}
        {!!t.refs.length && (
          <div className="refs">
            <label>参考资料 · {t.refs.length}</label>
            {t.refs.map((r, i) => (
              <button className="citation" key={i} onClick={() => cite(i)}>
                <span>{i + 1}</span>
                <div>
                  <b>{r.title}</b>
                  <small>
                    {r.label} · {r.page ? "第 " + r.page + " 页 · " : ""}片段{" "}
                    {r.seq}
                  </small>
                </div>
                <ArrowUpRight />
              </button>
            ))}
          </div>
        )}
        {!!t.id && (
          <div className="actions">
            <button
              className="icon"
              aria-label="复制回答"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    t.answer +
                      "\n" +
                      t.refs
                        .map(
                          (r, i) =>
                            "[" +
                            (i + 1) +
                            "] " +
                            r.title +
                            " " +
                            r.label +
                            " " +
                            r.source,
                        )
                        .join("\n"),
                  );
                  copy(true);
                  setTimeout(() => copy(false), 1800);
                } catch {
                  notify("复制受限，请选中文字后复制");
                }
              }}
            >
              {copied ? <Check /> : <Copy />}
            </button>
            <button
              className={"icon " + (t.vote === 1 ? "active" : "")}
              aria-label="有帮助"
              onClick={() => vote(t.vote === 1 ? 0 : 1)}
            >
              <ThumbsUp />
            </button>
            <button
              className={"icon " + (t.vote === -1 ? "active" : "")}
              aria-label="需要改进"
              onClick={() => (t.vote === -1 ? vote(0) : show(true))}
            >
              <ThumbsDown />
            </button>
            <small>{t.elapsed} ms</small>
          </div>
        )}
        {feedback && (
          <Modal title="反馈问题" close={() => show(false)}>
            <form
              className="stack"
              onSubmit={(e) => {
                e.preventDefault();
                vote(-1, String(new FormData(e.currentTarget).get("comment")));
              }}
            >
              <textarea
                name="comment"
                placeholder="例如，引用的制度与问题不符（选填）"
                maxLength={300}
              />
              <button className="primary">提交反馈</button>
              <ErrorText text={err} />
            </form>
          </Modal>
        )}
        {!feedback && <ErrorText text={err} />}
      </div>
    </article>
  );
}

type Props = {
  replay: number;
  expanded: boolean;
  showChat: (expanded: boolean) => void;
  active: boolean;
  docs: Policy[] | null | undefined;
  turns: Turn[];
  busy: boolean;
  send: (q: string) => void;
  stop: () => void;
  open: (f: Focus) => void;
  notify: Notify;
  voted: (id: number, v: number, c: string) => void;
  ai: boolean;
  switchAI: () => void;
  goLibrary: () => void;
};
export function Conversation(p: Props) {
  const [value, write] = useState(""),
    [page, change] = useState(0),
    [shape, setShape] = useState(0);
  const { motion } = useScene();
  const launch = useRef<HTMLButtonElement>(null);
  const restore = useRef(false);
  const rotate = (step: 1 | -1) =>
    setShape((n) => (n + step + forms.length) % forms.length);
  const input = useRef<HTMLTextAreaElement>(null),
    view = useRef<HTMLDivElement>(null);
  const blank = !p.turns.length;
  useLayoutEffect(() => {
    if (!p.active || !blank) return;
    if (p.expanded) input.current?.focus({ preventScroll: true });
    else if (restore.current) launch.current?.focus({ preventScroll: true });
    restore.current = p.expanded;
  }, [p.active, p.expanded, blank]);
  useEffect(() => {
    const el = view.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [p.active, p.turns.length, p.turns.at(-1)?.answer]);
  useEffect(() => {
    const el = input.current;
    if (el) {
      el.style.height = "auto";
      if (value) el.style.height = Math.min(146, el.scrollHeight) + "px";
    }
  }, [p.active, p.expanded, value, blank]);
  function submit(text: string) {
    if (text.trim().length < 2 || p.busy) return;
    write("");
    p.send(text.trim());
  }
  useEffect(() => {
    if (!p.active) return;
    const shortcut = (e: KeyboardEvent) => {
      if (e.isComposing || document.querySelector("dialog[open], .menu-open"))
        return;
      if (e.key === "Escape" && blank && p.expanded) {
        e.preventDefault();
        p.showChat(false);
        return;
      }
      if (
        e.key !== "/" ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        (e.target as HTMLElement)?.closest?.(
          "input, textarea, select, [contenteditable]",
        )
      )
        return;
      e.preventDefault();
      if (blank && !p.expanded) p.showChat(true);
      else input.current?.focus();
    };
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, [p.active, blank, p.expanded, p.showChat]);
  if (!p.active) return null;
  const turn = (step: 1 | -1) => change((n) => n + step);
  const composer = (
    <div className={"composer" + (value.length ? " writing" : "")}>
      {blank && (
        <button
          className="fold-chat"
          aria-label="收起聊天"
          title="收起聊天 (Esc)"
          onClick={() => p.showChat(false)}
        >
          <ChevronDown />
        </button>
      )}
      <textarea
        rows={1}
        aria-label="输入问题"
        aria-keyshortcuts="/"
        placeholder={blank ? "问问校规、奖助学金或校园生活…" : "继续追问…"}
        value={value}
        ref={input}
        maxLength={400}
        onChange={(e) => write(e.target.value)}
        onKeyDown={(e) => {
          if (
            e.key === "Enter" &&
            !e.shiftKey &&
            !e.nativeEvent.isComposing &&
            e.nativeEvent.keyCode !== 229 &&
            !window.matchMedia?.("(pointer: coarse)").matches
          ) {
            e.preventDefault();
            submit(value);
          }
        }}
      />
      <div className="controls">
        <button
          className={"model " + (p.ai ? "enabled" : "")}
          aria-haspopup={p.ai ? undefined : "dialog"}
          title={p.ai ? "切回资料检索" : "选择回答方式"}
          onClick={p.switchAI}
        >
          {p.ai ? <Sparkles /> : <Library />}
          {p.ai ? "DeepSeek 生成" : "资料检索"}
          <ChevronDown />
        </button>
        <span className="spacer" />
        {blank && !value.length && (
          <button className="shortcut" onClick={() => input.current?.focus()}>
            <kbd>/</kbd> 快速输入
          </button>
        )}
        {value.length > 0 && (
          <small
            className={"capacity" + (value.length === 400 ? " danger" : "")}
          >
            {value.trim().length < 2
              ? "至少输入 2 个字"
              : `${value.length} / 400`}
          </small>
        )}
        {p.busy ? (
          <button className="send" aria-label="停止" onClick={p.stop}>
            <Square size={15} fill="currentColor" />
          </button>
        ) : (
          <button
            className="send"
            aria-label="发送"
            disabled={value.trim().length < 2}
            onClick={() => submit(value)}
          >
            <ArrowUp />
          </button>
        )}
      </div>
    </div>
  );
  const note = (
    <p className="footnote">
      <ShieldCheck />
      非校方服务 · 内容仅供参考，请以学校最新文件为准
    </p>
  );
  if (blank) {
    const bank = questions.filter(([key]) =>
      p.docs?.some(
        (d) => d.sample_key === key && d.effective && d.current_version === 1,
      ),
    );
    const groups = Math.max(1, Math.ceil(bank.length / 4));
    const group = ((page % groups) + groups) % groups;
    const offset = group * 4;
    const examples = bank.slice(offset, offset + 4);
    return (
      <div className={"home-scroll " + (p.expanded ? "asking" : "gallery")}>
        <div className="welcome">
          <div className="sculpture">
            {p.expanded && (
              <svg
                className="orbit"
                viewBox="-154 0 748 232"
                preserveAspectRatio="xMidYMid slice"
                aria-hidden="true"
                fill="none"
              >
                <g stroke="currentColor" opacity=".16">
                  <ellipse
                    cx="220"
                    cy="116"
                    rx="344"
                    ry="82"
                    transform="rotate(-8 220 116)"
                  />
                  <ellipse
                    cx="220"
                    cy="116"
                    rx="342"
                    ry="83"
                    transform="rotate(9 220 116)"
                    strokeDasharray="2,6"
                  />
                </g>
                <path
                  d="M-98 72h7m-3.5 -3.5v7M533 166h7m-3.5 -3.5v7"
                  stroke="currentColor"
                  opacity=".6"
                />
                <circle cx="-78" cy="116" r="1.8" />
                <circle cx="466" cy="140" r="2.1" />
                <circle cx="385" cy="20" r="1.2" />
                <circle cx="86" cy="212" r="1.4" />
              </svg>
            )}
            <Folio
              key={p.replay}
              stage={!p.expanded}
              page={p.expanded ? page : shape}
              turn={!p.expanded ? rotate : groups > 1 ? turn : undefined}
            />
          </div>
          {p.expanded && (
            <>
              <h1>
                想了解哪项<span>校规</span>？
              </h1>
              <p className="lead" role="status">
                {p.docs === undefined ? (
                  "正在读取芜湖学院的制度资料…"
                ) : p.docs === null ? (
                  "暂时无法读取制度资料，请稍后重试。"
                ) : !p.docs.length ? (
                  "当前没有可查阅的制度资料"
                ) : (
                  <>
                    从芜湖学院的{" "}
                    <button onClick={p.goLibrary}>
                      {p.docs.length} 份资料
                    </button>{" "}
                    中检索，点击引用核对原文
                  </>
                )}
              </p>
              {composer}
              {p.docs === undefined ? (
                <div className="ideas pending" aria-hidden="true">
                  <div className="ideabar" />
                  <div className="suggestions">
                    {[0, 1, 2, 3].map((i) => (
                      <button disabled key={i}>
                        <span className="subject" />
                        <b />
                      </button>
                    ))}
                  </div>
                </div>
              ) : examples.length ? (
                <div className="ideas">
                  <div className="ideabar">
                    <Sparkles />
                    试试这些问题
                    <span className="spacer" />
                    {groups > 1 && (
                      <>
                        <div
                          className="pagination"
                          role="group"
                          aria-label="推荐问题分组"
                        >
                          {Array.from({ length: groups }, (_, i) => (
                            <button
                              key={i}
                              aria-label={`第 ${i + 1} 组`}
                              aria-pressed={group === i}
                              onClick={() => change(page + i - group)}
                            />
                          ))}
                        </div>
                        <button className="refresh" onClick={() => turn(1)}>
                          <RefreshCw key={page} />
                          换一组
                        </button>
                      </>
                    )}
                  </div>
                  <div key={page} className="suggestions" aria-live="polite">
                    {examples.map(([id, what, [first, last], Icon, color]) => (
                      <button
                        key={id}
                        onClick={() => submit(first + last)}
                        aria-label={what + " " + first + last}
                      >
                        <span className={"subject " + color}>
                          <Icon />
                          {what}
                          <ArrowUpRight className="hintarrow" />
                        </span>
                        <b>
                          {first}
                          <br />
                          {last}
                        </b>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <button className="line browse" onClick={p.goLibrary}>
                  <FileText />
                  {p.docs === null ? "重新连接资料库" : "查看可用资料"}
                </button>
              )}
            </>
          )}
        </div>
        {p.expanded ? (
          note
        ) : (
          <div className="stage-menu">
            <div className="form-switch" role="group" aria-label="立体形态">
              <button onClick={() => rotate(-1)} aria-label="上一种形态">
                <ChevronLeft />
              </button>
              <div className="form-label" aria-live="polite">
                <span key={shape}>{forms[shape]}</span>
                <div aria-hidden="true">
                  {forms.map((name, i) => (
                    <i key={name} className={shape === i ? "current" : ""} />
                  ))}
                </div>
              </div>
              <button onClick={() => rotate(1)} aria-label="下一种形态">
                <ChevronRight />
              </button>
            </div>
            <button
              ref={launch}
              className="launch"
              onClick={() => p.showChat(true)}
              aria-keyshortcuts="/"
            >
              <MessageCircle aria-hidden="true" />
              {value ? "继续聊天" : "开始聊天"}
              <kbd aria-hidden="true">/</kbd>
            </button>
            <div className="gesture">
              <MousePointer2 aria-hidden="true" />
              {motion ? "划过塑形 · 拖动旋转" : "点击切换形态"}
            </div>
          </div>
        )}
      </div>
    );
  }
  return (
    <>
      <div className="thread" ref={view} aria-label="对话内容">
        <div className="thread-inner">
          {p.turns.map((t, i) => (
            <Answer
              key={i}
              turn={t}
              open={p.open}
              notify={p.notify}
              voted={p.voted}
            />
          ))}
        </div>
      </div>
      <div className="dock">
        {composer}
        {note}
      </div>
    </>
  );
}
