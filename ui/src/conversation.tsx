import { useEffect, useRef, useState } from "react";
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
  CornerDownRight,
} from "lucide-react";
import {
  api,
  type Focus,
  type Notify,
  type Policy,
  type Session,
  type Turn,
  message,
  modes,
} from "./api";
import { Logo, Modal, ErrorText } from "./common";
import { Folio } from "./folio";
const questions = [
  ["paper", "毕业设计", "毕业设计正文至少要写多少字？", GraduationCap, "iris"],
  ["merit", "奖学金", "校内一等奖学金能拿多少钱？", Trophy, "peach"],
  ["library", "图书借阅", "图书馆可以借多少本书？", BookOpen, "aqua"],
  ["checkin", "校园生活", "晚上几点开始签到？", SunMoon, "blue"],
  ["grant", "助学政策", "国家助学金分哪几档？", Wallet, "iris"],
  ["work", "勤工助学", "勤工助学每周最多工作几小时？", Clock, "peach"],
  ["appeal", "学生权益", "校内申诉要在几天内提出？", ShieldCheck, "aqua"],
  ["dorm", "公寓管理", "宿舍允许用电吹风吗？", Lightbulb, "blue"],
  ["score", "学年考评", "综合测评的智育占比是多少？", ScrollText, "iris"],
  ["national", "国家奖学金", "大一能申请国家奖学金吗？", Trophy, "peach"],
  ["relief", "困难补助", "临时困难补助可以领几次？", Wallet, "aqua"],
  ["school", "学籍管理", "本科生可以休学几次？", GraduationCap, "blue"],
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
  session: Session;
  docs: Policy[];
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
    [page, change] = useState(0);
  const input = useRef<HTMLTextAreaElement>(null),
    view = useRef<HTMLDivElement>(null);
  const blank = !p.turns.length;
  const bank = questions.filter(([key]) =>
    p.docs.some(
      (d) => d.sample_key === key && d.effective && d.current_version === 1,
    ),
  );
  const groups = Math.max(1, Math.ceil(bank.length / 4));
  const offset = (((page % groups) + groups) % groups) * 4;
  const examples = bank.slice(offset, offset + 4);
  useEffect(() => {
    const el = view.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [p.turns.length, p.turns.at(-1)?.answer]);
  useEffect(() => {
    const el = input.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = Math.min(146, el.scrollHeight) + "px";
    }
  }, [value, blank]);
  function submit(text: string) {
    if (text.trim().length < 2 || p.busy) return;
    write("");
    p.send(text.trim());
  }
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if (
        e.key !== "/" ||
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        e.isComposing ||
        document.querySelector("dialog[open], .menu-open") ||
        (e.target as HTMLElement)?.closest?.(
          "input, textarea, select, [contenteditable]",
        )
      )
        return;
      e.preventDefault();
      input.current?.focus();
    };
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  }, []);
  const turn = (step: 1 | -1) => change((n) => n + step);
  const composer = (
    <div className={"composer" + (value.length ? " writing" : "")}>
      <textarea
        rows={1}
        aria-label="输入问题"
        aria-keyshortcuts="/"
        placeholder={
          blank ? "输入关于校规、奖助学金或校园生活的问题…" : "继续追问…"
        }
        value={value}
        ref={input}
        maxLength={400}
        onChange={(e) => write(e.target.value)}
        onKeyDown={(e) => {
          if (
            e.key === "Enter" &&
            !e.shiftKey &&
            !e.nativeEvent.isComposing &&
            !window.matchMedia("(pointer: coarse)").matches
          ) {
            e.preventDefault();
            submit(value);
          }
        }}
      />
      <div className="controls">
        <button
          className={"model " + (p.ai ? "enabled" : "")}
          onClick={p.switchAI}
        >
          {p.ai ? <Sparkles /> : <Library />}
          {p.ai ? "DeepSeek 生成" : "资料检索"}
          <span className="tiny-switch" />
        </button>
        <span className="spacer" />
        {!value.length && blank && (
          <span className="shortcut" aria-hidden="true">
            <kbd>/</kbd> 快速输入
          </span>
        )}
        {value.length > 250 && (
          <small className={value.length === 400 ? "danger" : ""}>
            {value.length}/400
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
    <p className="footnote">非校方服务 · 内容仅供参考，请以学校最新文件为准</p>
  );
  if (blank)
    return (
      <div className="home-scroll">
        <div className="welcome">
          <Folio page={page} turn={bank.length > 4 ? turn : undefined} />
          <h1>
            想了解哪项<span>校规</span>？
          </h1>
          <p className="lead">
            从 <button onClick={p.goLibrary}>{p.docs.length} 份资料</button>{" "}
            中查找答案，点击引用即可核对原文。
          </p>
          {composer}
          {examples.length ? (
            <div className="ideas">
              <div className="ideabar">
                试试这些问题
                <span className="spacer" />
                {bank.length > 4 && (
                  <button onClick={() => turn(1)}>
                    <RefreshCw key={page} />
                    换一组
                  </button>
                )}
              </div>
              <div key={page} className="suggestions" aria-live="polite">
                {examples.map(([id, what, q, Icon, color]) => (
                  <button key={id} onClick={() => submit(q)}>
                    <i className={color}>
                      <Icon />
                    </i>
                    <div>
                      <small>{what}</small>
                      <b>{q}</b>
                    </div>
                    <CornerDownRight className="hintarrow" />
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <button className="line" onClick={p.goLibrary}>
              <FileText />
              查看可用资料
            </button>
          )}
        </div>
        {note}
      </div>
    );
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
