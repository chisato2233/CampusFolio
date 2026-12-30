import { useState } from "react";
import {
  MessageSquareText,
  Timer,
  CircleHelp,
  Heart,
  Files,
  Users,
  KeyRound,
  ArrowUpRight,
  ChartNoAxesColumn,
  Search,
  BookOpenCheck,
  Goal,
  ListChecks,
  ShieldCheck,
  ClipboardCheck,
  ThumbsDown,
  ThumbsUp,
  FileSearch,
  ScrollText,
  AudioLines,
  Layers,
  FileQuestion,
  X,
} from "lucide-react";
import { Empty } from "./common";
import { type Stats, type Session, when } from "./api";

export const pct = (n: number, d: number) =>
  d ? ((n / d) * 100).toFixed(1) + "%" : "—";

export function Metrics({
  data,
  evaluation,
}: {
  data: (string | number)[][];
  evaluation?: boolean;
}) {
  const icons = evaluation
    ? [ListChecks, Goal, BookOpenCheck, ShieldCheck]
    : [MessageSquareText, CircleHelp, Timer, Heart];
  const colors = ["iris", "peach", "blue", "aqua"];
  return (
    <div className="metrics">
      {data.map(([label, value], i) => {
        const Icon = icons[i];
        return (
          <div className="card" key={label}>
            <div>
              <small>{label}</small>
              <b key={value}>{value}</b>
            </div>
            <i className={"metric-icon " + colors[i]}>
              <Icon />
            </i>
          </div>
        );
      })}
    </div>
  );
}

function Week({ days }: { days: Stats["days"] }) {
  const [active, pick] = useState<string>();
  const series = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(Date.now() + 8 * 3600000 - (6 - i) * 86400000)
      .toISOString()
      .slice(0, 10);
    return { date, value: days.find((d) => d.day === date)?.n || 0 };
  });
  const max = Math.max(1, ...series.map((r) => r.value));
  const selected = series.find((v) => v.date === active);
  const total = series.reduce((n, day) => n + day.value, 0);
  return (
    <section className="card activity">
      <div className="between">
        <h3>
          <ChartNoAxesColumn />
          近七天提问
        </h3>
        <span className="stat-pill" aria-live="polite">
          {selected
            ? selected.date.slice(5) + " · " + selected.value + " 次"
            : "合计 " + total + " 次"}
        </span>
      </div>
      <div
        className="week"
        role="group"
        aria-label="每日提问次数，按北京时间统计"
      >
        {series.map(({ date, value }, i) => (
          <button
            key={date}
            className={active === date ? "chosen" : ""}
            aria-label={date + "，" + value + " 次提问"}
            aria-pressed={active === date}
            onClick={() => pick(date === active ? undefined : date)}
          >
            <b>{value}</b>
            <i
              key={value}
              className={value ? "" : "zero"}
              style={{
                height: (value / max) * 110 + "px",
                animationDelay: i * 38 + "ms",
              }}
            />
            <small>{i === 6 ? "今天" : date.slice(5)}</small>
          </button>
        ))}
      </div>
    </section>
  );
}

function Audit({ events }: { events: Stats["events"] }) {
  const [query, find] = useState("");
  const data = events.filter((e) =>
    [e.actor, e.action, e.target, when(e.created)]
      .join(" ")
      .toLowerCase()
      .includes(query.toLowerCase().trim()),
  );
  return (
    <section className="card audit-log">
      <div className="between">
        <h3>
          <ScrollText />
          操作审计 <small>最近 80 条</small>
        </h3>
        <div className="search">
          <Search />
          <input
            aria-label="筛选审计记录"
            placeholder="搜索操作、人员或对象"
            value={query}
            onChange={(e) => find(e.target.value)}
          />
          {query && (
            <button
              aria-label="清空筛选"
              className="icon"
              onClick={() => find("")}
            >
              <X />
            </button>
          )}
        </div>
      </div>
      <div className="audit">
        {data.map((e) => (
          <div key={e.id}>
            <small>{when(e.created)}</small>
            <b>{e.actor}</b>
            <span>{e.action}</span>
            <span>{e.target}</span>
          </div>
        ))}
      </div>
      {!data.length && (
        <Empty>{query ? "没有匹配的记录" : "暂无操作记录"}</Empty>
      )}
    </section>
  );
}

export function Overview({
  stats: s,
  session,
  account,
  change,
}: {
  stats: Stats;
  session: Session;
  account: () => void;
  change: (i: number) => void;
}) {
  const [question, expand] = useState<string>();
  const evaluations = s.good + s.bad;
  return (
    <div className="stack overview">
      <Metrics
        data={[
          ["累计问答", s.total],
          ["依据不足", s.refused],
          ["平均检索耗时", s.search_ms === null ? "—" : s.search_ms + " ms"],
          ["已评价满意度", pct(s.good, evaluations)],
        ]}
      />
      <div className="grid2">
        <Week days={s.days} />
        <section className="card popular">
          <div className="between">
            <h3>
              <AudioLines />
              高频问题
            </h3>
            <small>提问次数</small>
          </div>
          <div className="popular-list">
            {s.hot.map((q, i) => (
              <button
                className={
                  "rank" + (q.question === question ? " expanded" : "")
                }
                key={q.question}
                aria-expanded={q.question === question}
                title={q.question}
                onClick={() =>
                  expand(q.question === question ? undefined : q.question)
                }
              >
                <span>{i + 1}</span>
                <p>{q.question}</p>
                <b>{q.n}</b>
              </button>
            ))}
          </div>
          {!s.hot.length && (
            <div className="quiet">
              <i>
                <FileSearch />
              </i>
              <b>等待第一条提问</b>
              <small>收到提问后，这里将展示最常查询的问题。</small>
            </div>
          )}
        </section>
        <section className="card stack service">
          <div className="slabs" aria-hidden="true">
            <i />
            <i />
            <i>
              <Layers />
            </i>
          </div>
          <h3>
            <Files />
            服务与知识库
          </h3>
          <div className="state-actions">
            <button onClick={() => change(1)}>
              <b>{s.documents}</b>
              <small>
                生效资料 <ArrowUpRight />
              </small>
            </button>
            <div>
              <b>{s.blocks}</b>
              <small>检索片段</small>
            </div>
            <button onClick={() => change(4)}>
              <b>{s.people}</b>
              <small>
                正式账号 <Users />
              </small>
            </button>
          </div>
          <p>
            {session.model} · {session.ai ? "已配置密钥" : "未配置密钥"} ·{" "}
            {s.prompt}
            <br />
            生成 {s.ai} 次，回退摘录 {s.fallback} 次。平均回答耗时{" "}
            {s.ms === null ? "暂无数据" : s.ms + " ms"}。
          </p>
          {session.local && (
            <button className="line" onClick={account}>
              <KeyRound />
              账号与模型配置
            </button>
          )}
        </section>
        <section className="card stack quality">
          <h3>
            <ClipboardCheck />
            质量管理
          </h3>
          <div className="feedback-counts">
            <span>
              <ThumbsUp />
              {s.good} 次有帮助
            </span>
            <span>
              <ThumbsDown />
              {s.bad} 次需改进
            </span>
          </div>
          <div
            role="img"
            className="satisfaction"
            aria-label={
              evaluations
                ? "已评价满意度 " + pct(s.good, evaluations)
                : "尚未获得评价"
            }
          >
            <i
              key={s.good}
              style={{ width: evaluations ? pct(s.good, evaluations) : "0%" }}
            />
            <i
              key={"bad" + s.bad}
              style={{ width: evaluations ? pct(s.bad, evaluations) : "0%" }}
            />
          </div>
          <p>
            满意度只统计已评价的问答。删除对话或清理临时访客后，数据会随留存记录重新计算。
          </p>
          <div className="quality-actions">
            <button className="line" onClick={() => change(2)}>
              <ListChecks />
              查看评测
              <ArrowUpRight />
            </button>
            <button className="line" onClick={() => change(3)}>
              <FileQuestion />
              复核问答
              <ArrowUpRight />
            </button>
          </div>
        </section>
      </div>
      <Audit events={s.events} />
    </div>
  );
}
