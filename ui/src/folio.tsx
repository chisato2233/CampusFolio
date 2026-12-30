import { useLayoutEffect, useRef } from "react";
import { createScene, entranceMs, forms, paintBook, type Scene } from "./book";
import { useScene } from "./appearance";

type Props = { page?: number; turn?: (step: 1 | -1) => void; stage?: boolean };
const clamp = (v: number) => Math.min(1, Math.max(-1, v));

type Box = Pick<DOMRect, "x" | "y" | "width" | "height">;
type Pose = {
  box: Box;
  stage: boolean;
  model?: Scene;
  elapsed: number;
  flip: number;
  x: number;
  y: number;
};

function between(from: Box, to: Box, t: number): Box {
  return {
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t,
    width: from.width + (to.width - from.width) * t,
    height: from.height + (to.height - from.height) * t,
  };
}

export function Folio({ page = 0, turn, stage = false }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { dark, motion } = useScene();
  const interactive = !!turn;
  const drag = useRef<{
    id: number;
    x: number;
    y: number;
    yaw: number;
    pitch: number;
  } | null>(null);
  const swiped = useRef(false);
  const target = useRef({ yaw: 0, pitch: 0 });
  const pageRef = useRef(page);
  const redraw = useRef<() => void>(undefined);
  const pose = useRef<Pose>(undefined);

  useLayoutEffect(() => {
    pageRef.current = page;
    if (!motion) redraw.current?.();
  }, [page, motion]);

  useLayoutEffect(() => {
    const canvas = ref.current;
    if (!canvas || !window.CanvasRenderingContext2D) return;
    const c = canvas.getContext("2d");
    if (!c) return;
    const owner = canvas.closest("dialog");
    const obscured = () =>
      !owner && document.querySelector("dialog[open], .menu-open");
    let page = pageRef.current;
    // During a layout change, keep projecting the same model into a moving
    // viewport. An interrupted transition starts at the last visible pose.
    const prev = pose.current;
    let from =
      motion && prev && prev.stage !== stage && prev.box.width
        ? prev
        : undefined;
    let scene = from
      ? (from.model ?? createScene())
      : stage
        ? createScene(page)
        : undefined;
    let entering = stage && motion && !prev;
    if (entering) canvas.dataset.arriving = "true";
    const initialEntrance = from?.model?.entrance ?? 1;
    if (from && !stage) canvas.dataset.shrinking = "true";
    const initial = from?.model?.expansion ?? 0;
    const started = performance.now();
    let settleAt = Infinity;
    let box: Box;
    let startWeights = scene?.weights.slice();
    if (scene) scene.pointer = null;
    let visible = true,
      frame = 0,
      last = -Infinity,
      elapsed = from?.elapsed ?? 0,
      flipTime = -Infinity,
      direction = 1;
    let x = from?.x ?? 0,
      y = from?.y ?? 0,
      aimX = 0,
      aimY = 0,
      lastMove = -Infinity;
    function resolution(el: HTMLCanvasElement, target: Box, source?: Box) {
      const w = Math.max(target.width, source?.width ?? 0);
      const h = Math.max(target.height, source?.height ?? 0);
      const ratio = Math.min(
        2.5,
        (stage || source ? 2048 : 1600) / Math.max(w, h, 1),
        Math.max(stage || source ? 1.35 : 1.8, window.devicePixelRatio || 1),
      );
      el.width = Math.round(w * ratio);
      el.height = Math.round(h * ratio);
    }
    const draw = (now: number) => {
      frame = 0;
      if (!visible || document.hidden || (motion && obscured())) return;
      if (page !== pageRef.current) {
        direction = Math.sign(pageRef.current - page);
        page = pageRef.current;
        flipTime = motion ? now : -Infinity;
        startWeights = scene?.weights.slice();
      }
      const flip = (now - flipTime) / (scene ? 1060 : 760);
      const active =
        (scene && scene.entrance < 1) ||
        !!from ||
        flip < 1 ||
        now - lastMove < 900 ||
        Math.abs(x - aimX) + Math.abs(y - aimY) > 0.005;
      if (!motion || now - last >= (active ? 14 : 48)) {
        const dt = Number.isFinite(last)
          ? Math.min(0.06, (now - last) / 1000)
          : 0;
        if (motion) elapsed += dt;
        last = now;
        const ease = 1 - Math.exp(-dt * 10);
        x += (aimX - x) * ease;
        y += (aimY - y) * ease;
        let current = box;
        const fraction = Math.min(1, Math.max(0, (now - started) / 650));
        const easeOut = 1 - (1 - fraction) ** (stage ? 3 : 4);
        if (entering && scene) {
          // Keep the page usable from frame one. A deliberate grab or shape
          // change finishes the reveal early without waiting for the trace.
          if (drag.current || flipTime !== -Infinity)
            settleAt = Math.min(settleAt, now);
          scene.entrance = Math.min(
            1,
            Math.max(0, (now - started) / entranceMs) +
              Math.max(0, (now - settleAt) / 360),
          );
          if (scene.entrance === 1) {
            entering = false;
            delete canvas.dataset.arriving;
          }
        }
        if (from && scene && box.width && box.height) {
          current = between(from.box, box, easeOut);
          scene.expansion = initial + (Number(stage) - initial) * easeOut;
          scene.entrance = initialEntrance + (1 - initialEntrance) * easeOut;
          // Wait for the last few pixels of travel before revealing the
          // headline, even if the browser missed some animation frames.
          if (!stage && easeOut > 0.995 && canvas.dataset.shrinking) {
            delete canvas.dataset.shrinking;
          }
          if (fraction < 1) {
            const dx = current.x - box.x + (current.width - box.width) / 2;
            const dy = current.y - box.y + (current.height - box.height) / 2;
            canvas.style.transform = `translate(${dx}px,${dy}px) scale(${current.width / box.width},${current.height / box.height})`;
          } else {
            canvas.style.transform = "";
            from = undefined;
            if (!stage) {
              scene = undefined;
              resolution(canvas, box);
            }
          }
        }
        if (scene && startWeights) {
          scene.height =
            current.width && current.height
              ? (440 * current.height) / current.width
              : 232;
          const progress = Math.min(1, flip);
          const weight =
            from && flipTime === -Infinity
              ? easeOut
              : progress * progress * (3 - 2 * progress);
          for (let i = 0; i < forms.length; i++) {
            scene.weights[i] =
              startWeights[i] * (1 - weight) +
              Number(i === (stage ? page : 0)) * weight;
          }
          const spring = 1 - Math.exp(-dt * (drag.current ? 20 : 6));
          scene.yaw += (target.current.yaw - scene.yaw) * spring;
          scene.pitch += (target.current.pitch - scene.pitch) * spring;
        }
        // A click can land halfway through a shape change. Ease out the
        // residual twist while the path itself returns to the small book.
        const phase =
          from && flipTime === -Infinity
            ? from.flip + (1 - from.flip) * easeOut
            : direction > 0
              ? flip
              : 1 - flip;
        const turn = phase > 0 && phase < 1 ? phase : 1;
        pose.current = {
          box: current,
          stage,
          model: scene,
          elapsed,
          x,
          y,
          flip: turn,
        };
        c.setTransform(
          canvas.width / 440,
          0,
          0,
          canvas.height / (scene?.height ?? 232),
          0,
          0,
        );
        paintBook(c, elapsed, [x, y], motion ? turn : 0, dark, scene, dt);
        if (!canvas.dataset.painted) canvas.dataset.painted = "true";
      }
      if (motion) frame = requestAnimationFrame(draw);
    };
    const repaint = () => {
      cancelAnimationFrame(frame);
      last = -Infinity;
      draw(performance.now());
    };
    redraw.current = repaint;
    const resize = () => {
      box = (canvas.parentElement ?? canvas).getBoundingClientRect();
      resolution(canvas, box, from?.box);
      repaint();
    };
    const move = (e: PointerEvent) => {
      if (
        !e.isPrimary ||
        (from && (!stage || !drag.current)) ||
        (e.pointerType === "touch" && !drag.current)
      )
        return;
      const r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const px = (e.clientX - r.left) / r.width - 0.5,
        py = (e.clientY - r.top) / r.height - 0.5;
      lastMove = performance.now();
      const grab = drag.current;
      if (scene) {
        if (grab && e.pointerId === grab.id) {
          if (Math.hypot(e.clientX - grab.x, e.clientY - grab.y) > 6)
            swiped.current = true;
          target.current.yaw =
            grab.yaw + (Math.PI * 2 * (e.clientX - grab.x)) / r.width;
          target.current.pitch =
            grab.pitch - (Math.PI * (e.clientY - grab.y)) / r.height;
        }
        scene.pointer =
          !grab && Math.abs(px) < 0.5 && Math.abs(py) < 0.5
            ? [440 * px, scene.height * py]
            : null;
      }
      aimX = clamp(
        scene ? 1.8 * px : grab ? (e.clientX - grab.x) / (r.width * 0.35) : px,
      );
      aimY = clamp(scene ? -1.6 * py : -py);
    };
    const rest = () => {
      aimX = aimY = 0;
      target.current = { yaw: 0, pitch: 0 };
      if (scene) scene.pointer = null;
      lastMove = performance.now();
    };
    const size = new ResizeObserver(resize);
    const view = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      repaint();
    });
    const scope = owner ?? canvas.closest("main") ?? canvas;
    const dialogs =
      !owner && motion
        ? new MutationObserver(() => {
            if (!frame && !obscured()) repaint();
          })
        : null;
    dialogs?.observe(canvas.closest(".shell") ?? document.body, {
      childList: true,
      attributes: true,
      attributeFilter: ["open"],
      subtree: true,
    });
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
      drag.current = null;
      canvas.style.transform = "";
      delete canvas.dataset.arriving;
      delete canvas.dataset.shrinking;
      redraw.current = undefined;
      target.current = { yaw: 0, pitch: 0 };
      size.disconnect();
      dialogs?.disconnect();
      view.disconnect();
      cancelAnimationFrame(frame);
      scope.removeEventListener("pointermove", move as EventListener);
      scope.removeEventListener("pointerleave", rest);
      scope.removeEventListener("pointerup", rest);
      scope.removeEventListener("pointercancel", rest);
      document.removeEventListener("visibilitychange", repaint);
    };
  }, [dark, motion, interactive, stage]);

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
      aria-label={stage ? "切换立体形态" : "翻动书页，换一组问题"}
      aria-keyshortcuts="ArrowLeft ArrowRight"
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return;
        swiped.current = false;
        drag.current = {
          id: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          ...target.current,
        };
        e.currentTarget.setPointerCapture?.(e.pointerId);
      }}
      onPointerCancel={() => {
        drag.current = null;
        swiped.current = true;
      }}
      onPointerUp={(e) => {
        const start = drag.current;
        if (!start || start.id !== e.pointerId) return;
        drag.current = null;
        const dx = e.clientX - start.x,
          dy = e.clientY - start.y;
        if (stage && motion) {
          swiped.current ||= Math.hypot(dx, dy) > 6;
        } else if (Math.abs(dx) > 32 && Math.abs(dx) > Math.abs(dy)) {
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
