import { useLayoutEffect, useRef, type ReactNode } from "react";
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
  variant = "",
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
  panel?: boolean;
  variant?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    // Close while the dialog is still attached so focus returns to its opener.
    return () => el.close();
  }, []);
  return (
    <dialog
      className={panel ? "reader" : wide ? "wide" : variant}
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
