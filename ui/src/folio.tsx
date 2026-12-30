import { useEffect, useRef } from "react";
import { paintBook } from "./book";
import { useScene } from "./appearance";

type Props = { page?: number; turn?: (step: 1 | -1) => void };

export function Folio({ page = 0, turn }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { dark, motion } = useScene();
  const flipTime = useRef(-Infinity);
  const previous = useRef(page);
  const interactive = !!turn;
  const direction = useRef(1);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const swiped = useRef(false);

  useEffect(() => {
    if (previous.current !== page && motion) {
      direction.current = Math.sign(page - previous.current);
      flipTime.current = performance.now();
    }
    previous.current = page;
  }, [page, motion]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !window.CanvasRenderingContext2D) return;
    const c = canvas.getContext("2d");
    if (!c) return;
    const owner = canvas.closest("dialog");
    let visible = true,
      frame = 0,
      last = -Infinity;
    let x = 0,
      y = 0,
      aimX = 0,
      aimY = 0;
    const start = performance.now();
    const draw = (now: number) => {
      frame = 0;
      if (!visible || document.hidden) return;
      const flip = (now - flipTime.current) / 760;
      const active =
        flip < 1 || Math.abs(x - aimX) + Math.abs(y - aimY) > 0.005;
      // Cap idle frames. Pause the background copy when a modal is open.
      const obscured = !owner && document.querySelector("dialog[open]");
      if (!motion || (now - last >= (active ? 14 : 32) && !obscured)) {
        last = now;
        x += (aimX - x) * 0.13;
        y += (aimY - y) * 0.13;
        const leaf = direction.current > 0 ? flip : 1 - flip;
        paintBook(
          c,
          motion ? (now - start) / 1000 : 0,
          [x, y],
          motion ? leaf : 0,
          dark,
        );
        if (!canvas.dataset.painted) canvas.dataset.painted = "true";
      }
      if (motion) frame = requestAnimationFrame(draw);
    };
    const repaint = () => {
      cancelAnimationFrame(frame);
      last = -Infinity;
      draw(performance.now());
    };
    const resize = () => {
      const ratio = Math.min(2.5, Math.max(1.8, window.devicePixelRatio || 1));
      canvas.width = Math.round(canvas.clientWidth * ratio);
      canvas.height = Math.round(canvas.clientHeight * ratio);
      c.setTransform(canvas.width / 440, 0, 0, canvas.height / 232, 0, 0);
      repaint();
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch" && !drag.current) return;
      const r = canvas.getBoundingClientRect();
      const clamp = (v: number) => Math.min(1, Math.max(-1, v));
      if (!r.width || !r.height) return;
      aimX = drag.current
        ? clamp((e.clientX - drag.current.x) / (r.width * 0.35))
        : clamp((e.clientX - r.left - r.width / 2) / r.width);
      aimY = clamp((r.top + r.height / 2 - e.clientY) / r.height);
    };
    const rest = () => {
      aimX = 0;
      aimY = 0;
    };
    const size = new ResizeObserver(resize);
    const view = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      repaint();
    });
    const scope = owner ?? canvas.closest("main") ?? canvas;
    if (motion) {
      scope.addEventListener("pointermove", move as EventListener);
      scope.addEventListener("pointerleave", rest);
      scope.addEventListener("pointerup", rest);
      scope.addEventListener("pointercancel", rest);
    }
    document.addEventListener("visibilitychange", repaint);
    size.observe(canvas);
    view.observe(canvas);
    resize();
    return () => {
      size.disconnect();
      view.disconnect();
      cancelAnimationFrame(frame);
      scope.removeEventListener("pointermove", move as EventListener);
      scope.removeEventListener("pointerleave", rest);
      scope.removeEventListener("pointerup", rest);
      scope.removeEventListener("pointercancel", rest);
      document.removeEventListener("visibilitychange", repaint);
    };
  }, [dark, motion, interactive]);

  const scene = (
    <canvas ref={ref} aria-hidden="true" width="440" height="232" />
  );
  if (!turn)
    return (
      <div className="folio" aria-hidden="true">
        {scene}
      </div>
    );
  return (
    <button
      className="folio"
      aria-label="翻动书页，换一组问题"
      aria-keyshortcuts="ArrowLeft ArrowRight"
      title="点击、左右滑动或按方向键翻页"
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return;
        swiped.current = false;
        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
        e.currentTarget.setPointerCapture?.(e.pointerId);
      }}
      onPointerCancel={() => {
        drag.current = null;
      }}
      onPointerUp={(e) => {
        const start = drag.current;
        if (!start || start.id !== e.pointerId) return;
        drag.current = null;
        const dx = e.clientX - start.x;
        if (Math.abs(dx) > 32 && Math.abs(dx) > Math.abs(e.clientY - start.y)) {
          swiped.current = true;
          turn(dx < 0 ? 1 : -1);
        }
      }}
      onClick={(e) => {
        if (!swiped.current || e.detail === 0) turn(1);
        swiped.current = false;
      }}
      onKeyDown={(e) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        turn(e.key === "ArrowRight" ? 1 : -1);
      }}
    >
      {scene}
    </button>
  );
}
