import { useEffect, useRef, type ReactNode } from "react";
import { X, LoaderCircle, ArrowUpRight } from "lucide-react";
export function Logo({ small = false }: { small?: boolean }) {
  return (
    <span className={"brand" + (small ? " small" : "")}>
      <img src="/icon.svg" alt="" />
      {!small && (
        <>
          <b>章阅</b>
          <span>CampusFolio</span>
        </>
      )}
    </span>
  );
}
export function Loading() {
  return (
    <div className="empty">
      <LoaderCircle className="spin" /> 加载中…
    </div>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
export function Modal({
  title,
  close,
  children,
  wide = false,
  panel = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
  panel?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      className={panel ? "reader" : wide ? "wide" : ""}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      aria-label={title}
      onClick={(e) => {
        if (e.target === ref.current) {
          const r = ref.current!.getBoundingClientRect();
          if (
            e.clientX < r.left ||
            e.clientX > r.right ||
            e.clientY < r.top ||
            e.clientY > r.bottom
          )
            close();
        }
      }}
    >
      <div className="modal-head">
        <h2>{title}</h2>
        <button className="icon" aria-label="关闭" onClick={close}>
          <X />
        </button>
      </div>
      <div className="modal-body">{children}</div>
    </dialog>
  );
}
export function ErrorText({ text }: { text: string }) {
  return text ? (
    <p role="alert" className="error">
      {text}
    </p>
  ) : null;
}
export function Source({ url }: { url: string }) {
  return url ? (
    <a className="link" href={url} target="_blank" rel="noopener noreferrer">
      来源网页 <ArrowUpRight size={15} />
    </a>
  ) : null;
}
export function Scene() {
  return (
    <svg className="scene" aria-hidden="true" viewBox="0 0 430 146" fill="none">
      <defs>
        <linearGradient id="paper" x1="0" x2="0" y1="0" y2="1">
          <stop stopColor="#fff" />
          <stop offset="1" stopColor="#dcdafa" />
        </linearGradient>
        <linearGradient id="mist">
          <stop stopColor="#eeeaff" stopOpacity="0" />
          <stop offset=".5" stopColor="#d2ccff" />
          <stop offset="1" stopColor="#eeeaff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="top">
          <stop stopColor="#7665d4" />
          <stop offset="1" stopColor="#b7aff3" />
        </linearGradient>
        <g id="tree" stroke="#867ccb" strokeWidth="1.45" strokeLinecap="round">
          <path
            fill="#e0dcff"
            d="M0 0C-19 0-10-18-9-21C-7-30-7-43 0-43S7-31 10-20Q18 1 0 0Z"
          />
          <path d="M0-27V4m0-15-5-6m5-2 4-5" />
        </g>
        <g id="wing">
          <path d="M141 73 78 83v32h63" fill="url(#paper)" />
          <path d="m141 69-67 11v5l67-10Z" fill="#b1a8f2" />
          {Array.from({ length: 6 }, (_, i) => (
            <path
              key={i}
              d={"M" + (83 + i * 10) + " " + (91 - i * 1.55) + "v7m0 5v6"}
              strokeWidth="3"
              stroke="#b0a7eb"
            />
          ))}
        </g>
      </defs>
      <ellipse cx="215" cy="114" rx="215" ry="10" fill="url(#mist)" />
      <path
        d="M120 104a95 95 0 0 1 190 0"
        stroke="#ded8fc"
        strokeDasharray="3 6"
      />
      <path d="M136 105a79 79 0 0 1 158 0" fill="url(#paper)" opacity=".68" />
      <circle cx="281" cy="42" r="17" fill="#ffe5bb" />
      <path
        d="M35 111q7-24 18-15 3-37 26-22 5-23 28-12 17-33 52-10l25 60m66-12q50-63 81-28 36-24 40 23 14-10 23 16"
        fill="#efedff"
      />
      <g stroke="#8578d0" strokeWidth="1.5" strokeLinejoin="round">
        <use href="#wing" />
        <use href="#wing" transform="translate(430 0) scale(-1 1)" />
        <path d="M131 115V66h168v49" fill="url(#paper)" />
        <path d="M124 67h182l-12-10H136z" fill="url(#top)" />
        {[140, 153, 166, 179, 251, 264, 277, 290].map((x) => (
          <path
            key={x}
            d={"M" + x + " 75v12m0 8v12"}
            strokeWidth="5"
            stroke="#a79dea"
          />
        ))}
        <path d="M192 115V44h46v71" fill="#fbfbff" />
        <path d="M199 44V30h32v14" fill="url(#paper)" />
        <path d="m192 31 23-14 23 14Z" fill="#8d7fdf" />
        <path d="M215 17V5l14 4-14 4" fill="#ffca96" />
        <path d="M185 46h60l-9-7h-42z" fill="url(#top)" />
        <circle cx="215" cy="63" r="10" fill="#f3f1ff" />
        <path d="M215 56v7l4 2" />
        <path d="M204 114V93a11 11 0 0 1 22 0v21" fill="#998ce3" />
        <path d="M215 83v31" stroke="#eeeaff" />
        <path
          d="M49 115h332m-250 4h168m-184 6h62m8 0h66m8 0h54m-113 6h31"
          strokeLinecap="round"
        />
      </g>
      <use href="#tree" transform="translate(86 112) scale(.76)" />
      <use href="#tree" transform="translate(108 111)" />
      <use href="#tree" transform="translate(318 111)" />
      <use href="#tree" transform="translate(340 112) scale(.7)" />
      <path
        d="M108 44q6-3 11 3 3-7 11-7m8-11q4-1 7 2 1-4 5-5m162 21q6-4 11 0 3-7 10-8"
        stroke="#a298df"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path
        d="m64 52 2 7 6 2-6 2-2 7-2-7-6-2 6-2ZM360 53l2 6 6 2-6 2-2 6-2-6-6-2 6-2Z"
        fill="#c0b7f2"
      />
    </svg>
  );
}
