import { useEffect, useState, useRef } from "react";
import {
  FileText,
  Search,
  BookOpen,
  ArrowUpRight,
  Plus,
  Check,
  Upload,
  Link2,
  RotateCcw,
  Trash2,
  Settings2,
  FolderPen,
  ChevronRight,
  FilePlus2,
  RefreshCw,
  CopyPlus,
} from "lucide-react";
import {
  api,
  type Focus,
  type LibraryData,
  type Policy,
  type Detail,
  type Session,
  message,
  scopeNames,
} from "./api";
import { Modal, Source, Loading, ErrorText, Empty } from "./common";

type Shared = {
  lib: LibraryData;
  open: (f: Focus) => void;
  manage: boolean;
  refresh?: () => void;
  session?: Session;
};
function status(d: Policy) {
  return !d.active
    ? "已下架"
    : d.effective
      ? "生效中"
      : d.starts &&
          d.starts >
            new Intl.DateTimeFormat("sv-SE", {
              timeZone: "Asia/Shanghai",
            }).format(new Date())
        ? "未生效"
        : "已到期";
}
export function Library(p: Shared) {
  const { lib, open, manage } = p;
  const [q, find] = useState(""),
    [cat, pick] = useState(0),
    [edit, show] = useState<{ doc?: Policy; rev?: boolean } | null>(null),
    [cats, organize] = useState(false);
  const list = lib.documents.filter(
    (d) =>
      (!cat || d.category_id === cat) &&
      [d.title, d.category, d.kind, d.label]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  return (
    <section className={manage ? "" : "scroll"}>
      <div className={manage ? "" : "page"}>
        <div className="between">
          <div>
            {!manage && <h1>制度资料库</h1>}
            <p>
              共 {lib.documents.length} 份资料 · {lib.categories.length} 个分类
              {!manage && "。整理要点可通过来源链接查看官网原文。"}
            </p>
          </div>
          {manage && (
            <div className="buttons">
              <button className="line" onClick={() => organize(true)}>
                <FolderPen />
                管理分类
              </button>
              <button className="primary" onClick={() => show({})}>
                <Plus />
                添加资料
              </button>
            </div>
          )}
        </div>
        <div className="filters">
          <div className="search">
            <Search />
            <input
              aria-label="搜索资料"
              placeholder="搜索标题、分类或版本"
              value={q}
              onChange={(e) => find(e.target.value)}
            />
          </div>
          <select
            aria-label="按分类筛选"
            value={cat}
            onChange={(e) => pick(+e.target.value)}
          >
            <option value="0">全部分类</option>
            {lib.categories.map((c) => (
              <option value={c.id} key={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="policy-list">
          {list.map((d) => (
            <div className="policy" key={d.id}>
              <button
                className="docrow"
                onClick={() => open({ id: d.id, manage })}
              >
                <i
                  className={
                    ["iris", "peach", "aqua", "blue"][(d.category_id - 1) % 4]
                  }
                >
                  <FileText />
                </i>
                <div className="docinfo">
                  <b>{d.title}</b>
                  <small>
                    {d.category} · {d.label} · {d.blocks} 个片段
                  </small>
                </div>
                {manage ? (
                  <div className="meta">
                    <span className={"tag " + (!d.effective ? "off" : "")}>
                      {status(d)}
                    </span>
                    <small>
                      {d.scope === "department"
                        ? d.department
                        : scopeNames[d.scope]}{" "}
                      · V{d.current_version}
                    </small>
                  </div>
                ) : (
                  <ChevronRight />
                )}
              </button>
              {manage && (
                <div className="buttons">
                  <button
                    className="line"
                    onClick={() => show({ doc: d, rev: true })}
                  >
                    <CopyPlus />
                    新版本
                  </button>
                  <button
                    className="icon"
                    aria-label={"设置 " + d.title}
                    title="修改设置或下架"
                    onClick={() => show({ doc: d })}
                  >
                    <Settings2 />
                  </button>
                </div>
              )}
            </div>
          ))}
          {!list.length && (
            <Empty>
              {lib.documents.length ? "没有匹配的资料" : "当前没有可用的资料"}
            </Empty>
          )}
        </div>
        {cats && (
          <Categories
            lib={lib}
            close={() => {
              organize(false);
              pick(0);
            }}
            refresh={p.refresh!}
          />
        )}
        {edit && (
          <Editor
            {...edit}
            session={p.session!}
            lib={lib}
            close={() => show(null)}
            refresh={p.refresh!}
          />
        )}
      </div>
    </section>
  );
}

function Categories({
  lib,
  close,
  refresh,
}: {
  lib: LibraryData;
  close: () => void;
  refresh: () => void;
}) {
  const [id, set] = useState(0),
    [name, type] = useState(""),
    [err, error] = useState("");
  const change = async (path: string, method: string, body?: object) => {
    try {
      await api(path, method, body);
      set(0);
      type("");
      error("");
      refresh();
    } catch (e) {
      error(message(e));
    }
  };
  return (
    <Modal title="管理分类" close={close}>
      <div className="stack">
        {lib.categories.map((c) => (
          <div key={c.id} className="between">
            <b>{c.name}</b>
            <div className="buttons">
              <button
                className="textbtn"
                onClick={() => {
                  set(c.id);
                  type(c.name);
                }}
              >
                重命名
              </button>
              <button
                aria-label={"删除" + c.name}
                className="icon"
                onClick={() =>
                  window.confirm("删除空分类？") &&
                  change("/admin/categories/" + c.id, "DELETE")
                }
              >
                <Trash2 />
              </button>
            </div>
          </div>
        ))}
        <form
          className="buttons"
          onSubmit={(e) => {
            e.preventDefault();
            change("/admin/categories" + (id ? "?cid=" + id : ""), "POST", {
              name,
            });
          }}
        >
          <input
            aria-label="分类名称"
            required
            maxLength={32}
            value={name}
            placeholder="新分类名称"
            onChange={(e) => type(e.target.value)}
          />
          <button className="primary">{id ? "保存" : "添加"}</button>
          {!!id && (
            <button
              type="button"
              className="textbtn"
              onClick={() => {
                set(0);
                type("");
              }}
            >
              取消
            </button>
          )}
        </form>
        <ErrorText text={err} />
      </div>
    </Modal>
  );
}
function Editor({
  lib,
  doc: d,
  rev,
  session,
  close,
  refresh,
}: {
  lib: LibraryData;
  doc?: Policy;
  rev?: boolean;
  session: Session;
  close: () => void;
  refresh: () => void;
}) {
  const [kind, mode] = useState<"text" | "upload" | "url">(
    rev ? "text" : "upload",
  );
  const [title, name] = useState(d?.title || ""),
    [scope, access] = useState<Policy["scope"]>(d?.scope || "public");
  const [source, url] = useState(""),
    [content, write] = useState(""),
    [busy, b] = useState(false),
    [err, error] = useState("");
  const [files, select] = useState<File[]>([]),
    [progress, setProgress] = useState("");
  const [done, completed] = useState<File[]>([]);
  const settings = !!d && !rev,
    multi = kind === "upload" && files.length > 1;
  const editBefore = useRef(false);
  useEffect(() => {
    if (rev && d) {
      api<Detail>("/documents/" + d.id)
        .then((v) => {
          if (!editBefore.current) {
            write(v.version.content);
            url(v.version.source);
          }
        })
        .catch((e) => error(message(e)));
    }
  }, []);
  async function grab() {
    error("");
    b(true);
    editBefore.current = true;
    try {
      const a = await api<{ title: string; text: string }>(
        "/admin/import-url",
        "POST",
        { url: source },
      );
      write(a.text);
      if (!d) name(a.title);
    } catch (e) {
      error(message(e));
    } finally {
      b(false);
    }
  }
  async function remove() {
    if (
      !d ||
      !window.confirm(
        "永久删除该资料、全部历史版本以及相关回答中的引文？这一步无法撤销。",
      )
    )
      return;
    try {
      await api(
        "/admin/documents/" + d.id + "?expected=" + d.current_version,
        "DELETE",
      );
      refresh();
      close();
    } catch (e) {
      error(message(e));
    }
  }
  async function submit(form: HTMLFormElement) {
    const data = new FormData(form);
    const meta = {
      title,
      scope,
      department: data.get("department") || "",
      active: data.has("active"),
      category_id: Number(data.get("category")),
      starts: data.get("starts"),
      ends: data.get("ends"),
      expected_version: d?.current_version,
    };
    const version = {
      ...meta,
      source: multi ? "" : source,
      label: data.get("label"),
    };
    const suffix = d ? "?did=" + d.id : "";
    error("");
    b(true);
    try {
      if (settings) {
        await api("/admin/documents/" + d.id, "PATCH", meta);
      } else if (kind === "upload") {
        if (!files.length || files.length > 10)
          throw new Error("请选择 1 至 10 份文件");
        if (files.some((f) => f.size > 10485760))
          throw new Error("单个文件不能大于 10 MB");
        for (const [i, file] of files.entries()) {
          if (done.includes(file)) continue;
          setProgress(
            "正在导入 " + (i + 1) + " / " + files.length + " · " + file.name,
          );
          const body = new FormData();
          body.append("file", file);
          body.append(
            "metadata",
            JSON.stringify({
              ...version,
              title: multi ? file.name.replace(/\.[^.]+$/, "") : title,
            }),
          );
          await api("/admin/upload" + suffix, "POST", body);
          completed((prev) => [...prev, file]);
        }
      } else {
        await api("/admin/documents" + suffix, "POST", {
          ...version,
          text: content,
        });
      }
      close();
    } catch (e) {
      error(message(e));
    } finally {
      refresh();
      b(false);
      setProgress("");
    }
  }
  return (
    <Modal
      title={settings ? "资料设置" : rev ? "发布新版本" : "添加资料"}
      wide
      close={() => !busy && close()}
    >
      <form
        className="stack editor"
        onSubmit={(e) => {
          e.preventDefault();
          submit(e.currentTarget);
        }}
      >
        {!settings && (
          <>
            <div className="segmented">
              {(
                [
                  ["upload", "文件上传", Upload],
                  ["text", "录入文本", FilePlus2],
                  ["url", "公开网页", Link2],
                ] as const
              ).map(([k, t, I]) => (
                <button
                  type="button"
                  key={k}
                  className={kind === k ? "on" : ""}
                  onClick={() => {
                    mode(k);
                    error("");
                  }}
                >
                  <I />
                  {t}
                </button>
              ))}
            </div>
            {kind === "upload" && (
              <label className="drop">
                PDF / DOCX / TXT / MD · 每份最大 10 MB{!d && "，最多 10 份"}
                <input
                  type="file"
                  accept=".pdf,.docx,.txt,.md"
                  multiple={!d}
                  required
                  onChange={(e) => {
                    const f = Array.from(e.target.files || []);
                    select(f);
                    completed([]);
                    if (!d && f.length === 1)
                      name(f[0].name.replace(/\.[^.]+$/, ""));
                  }}
                />
              </label>
            )}
            {!multi && (
              <label>
                来源链接{kind !== "url" && "（选填）"}
                <div className="inline">
                  <input
                    type="url"
                    placeholder="https://www.uwh.edu.cn/…"
                    required={kind === "url"}
                    value={source}
                    onChange={(e) => {
                      editBefore.current = true;
                      url(e.target.value);
                      if (kind === "url") write("");
                    }}
                  />
                  {kind === "url" && (
                    <button
                      className="line"
                      disabled={busy || !source}
                      type="button"
                      onClick={grab}
                    >
                      提取正文
                    </button>
                  )}
                </div>
                {kind === "url" && (
                  <small>
                    仅抓取 {session.import_hosts.join("、")} 的公开
                    HTML，请核对内容后发布。
                  </small>
                )}
              </label>
            )}
            {kind !== "upload" && (
              <label>
                正文 · 可编辑
                <textarea
                  required
                  minLength={6}
                  maxLength={240000}
                  rows={7}
                  value={content}
                  onChange={(e) => {
                    editBefore.current = true;
                    write(e.target.value);
                  }}
                  placeholder="按段落粘贴资料，可在此修改提取结果。扫描件请先做文字识别。"
                />
              </label>
            )}
            {rev && (
              <small>
                当前为 V{d!.current_version}。新版本会取代当前内容。若需保留 PDF
                页码，请上传新版 PDF。
              </small>
            )}
          </>
        )}
        {!multi && (
          <label>
            资料标题
            <input
              value={title}
              required
              maxLength={100}
              minLength={2}
              onChange={(e) => name(e.target.value)}
            />
          </label>
        )}
        <div className="formgrid">
          <label>
            所属分类
            <select name="category" required defaultValue={d?.category_id}>
              {lib.categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          {!settings && (
            <label>
              版本名称
              <input
                name="label"
                required
                maxLength={50}
                defaultValue={"第 " + ((d?.current_version || 0) + 1) + " 版"}
              />
            </label>
          )}
          <label>
            访问范围
            <select
              value={scope}
              onChange={(e) => access(e.target.value as Policy["scope"])}
            >
              {Object.entries(scopeNames).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          {scope === "department" && (
            <label>
              可见部门
              <input
                name="department"
                required
                maxLength={60}
                defaultValue={d?.department}
                placeholder="与用户所属部门完全一致"
              />
            </label>
          )}
          <label>
            生效日期（可空）
            <input type="date" name="starts" defaultValue={d?.starts} />
          </label>
          <label>
            截止日期（含当日）
            <input type="date" name="ends" defaultValue={d?.ends} />
          </label>
        </div>
        <label className="check">
          <input
            type="checkbox"
            name="active"
            defaultChecked={d ? !!d.active : true}
          />
          上架资料，允许在有效期内检索
        </label>
        <small>
          {scope === "public"
            ? "公开资料将对访客可见，也可能作为证据发送至 DeepSeek。请确认可公开使用。"
            : "非公开资料仅在本机检索，不发送到 DeepSeek。"}
        </small>
        {progress && <p>{progress}</p>}
        {err && done.length > 0 && (
          <p>已导入 {done.length} 份。重试时将跳过已成功的文件。</p>
        )}
        <ErrorText text={err} />
        <div className="buttons">
          {settings && (
            <button
              type="button"
              disabled={busy}
              className="textbtn danger"
              onClick={remove}
            >
              <Trash2 />
              删除资料
            </button>
          )}
          <span className="spacer" />
          <button
            type="button"
            className="line"
            disabled={busy}
            onClick={close}
          >
            取消
          </button>
          <button disabled={busy || !lib.categories.length} className="primary">
            {busy ? <RefreshCw className="spin" /> : <Check />}
            {settings ? "保存设置" : rev ? "发布新版本" : "确认导入"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function Reader({
  focus: f,
  close,
  refresh,
}: {
  focus: Focus;
  close: () => void;
  refresh: () => void;
}) {
  const [version, select] = useState(f.version),
    [data, set] = useState<Detail>(),
    [err, error] = useState(""),
    [diff, compare] = useState<string[]>();
  const [tick, again] = useState(0);
  const mark = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let current = true;
    error("");
    compare(undefined);
    set(undefined);
    api<Detail>("/documents/" + f.id + (version ? "?version=" + version : ""))
      .then((d) => {
        if (current) set(d);
      })
      .catch((e) => {
        if (current) error(message(e));
      });
    return () => {
      current = false;
    };
  }, [version, tick]);
  useEffect(() => {
    if (data && f.seq) mark.current?.scrollIntoView({ block: "center" });
  }, [data]);
  const v = data?.version,
    d = data?.document;
  const page = data?.chunks.find((b) => b.seq === f.seq)?.page;
  return (
    <Modal title={f.seq ? "引用定位" : "资料详情"} panel close={close}>
      <ErrorText text={err} />
      {!data && !err ? (
        <Loading />
      ) : (
        data &&
        v &&
        d && (
          <div className="stack">
            <div>
              <div className="eyeline">
                <BookOpen />
                {d.category} · {v.kind} · V{v.version}
              </div>
              <h2>{d.title}</h2>
              <small>
                {v.label} · {data.chunks.length} 个片段 · {scopeNames[d.scope]}
              </small>
            </div>
            <div className="buttons">
              <Source url={v.source} />
              {v.kind === "PDF" && (
                <a
                  className="link"
                  href={
                    "/api/documents/" +
                    d.id +
                    "/pdf/" +
                    v.version +
                    "#page=" +
                    (page || 1)
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  查看 PDF <ArrowUpRight />
                </a>
              )}
            </div>
            {v.kind === "要点整理" && (
              <p className="note">
                以下为根据公开文件整理的要点，完整条件与例外请查看来源网页。
              </p>
            )}
            {f.manage && (
              <>
                <label>
                  历史版本
                  <select
                    value={v.version}
                    onChange={(e) => select(+e.target.value)}
                  >
                    {data.history.map((h) => (
                      <option key={h.version} value={h.version}>
                        V{h.version} · {h.label}
                        {h.version === d.current_version ? "（当前）" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                {v.version !== d.current_version && (
                  <div className="buttons">
                    <button
                      className="line"
                      onClick={async () => {
                        try {
                          compare(
                            (
                              await api<{ diff: string[] }>(
                                "/admin/documents/" +
                                  d.id +
                                  "/diff?version=" +
                                  v.version,
                              )
                            ).diff,
                          );
                        } catch (e) {
                          error(message(e));
                        }
                      }}
                    >
                      与当前版本比较
                    </button>
                    <button
                      className="line"
                      onClick={async () => {
                        if (!window.confirm("将这个版本的正文恢复为新版本？"))
                          return;
                        try {
                          await api(
                            "/admin/documents/" +
                              d.id +
                              "/restore?version=" +
                              v.version +
                              "&expected=" +
                              d.current_version,
                            "POST",
                          );
                          refresh();
                          select(undefined);
                          again((n) => n + 1);
                        } catch (e) {
                          error(message(e));
                        }
                      }}
                    >
                      <RotateCcw />
                      恢复为新版
                    </button>
                  </div>
                )}
                {diff && (
                  <pre>
                    {diff.length
                      ? diff.map((line, i) => (
                          <span
                            className={
                              line.startsWith("+")
                                ? "plus"
                                : line.startsWith("-")
                                  ? "minus"
                                  : ""
                            }
                            key={i}
                          >
                            {line + "\n"}
                          </span>
                        ))
                      : "正文没有变化"}
                  </pre>
                )}
              </>
            )}
            <div className="parts">
              {data.chunks.map((b) => (
                <div
                  key={b.seq}
                  className={b.seq === f.seq ? "highlight" : ""}
                  ref={b.seq === f.seq ? mark : null}
                >
                  <small>
                    {b.page ? "第 " + b.page + " 页 · " : ""}片段 {b.seq}{" "}
                    {b.seq === f.seq ? "· 当前引用" : ""}
                  </small>
                  <p>{b.text}</p>
                </div>
              ))}
            </div>
          </div>
        )
      )}
    </Modal>
  );
}
