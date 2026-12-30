// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { Appearance } from "../src/appearance";
import { Folio } from "../src/folio";
import { createScene, forms, paintBook } from "../src/book";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function context() {
  const points: number[] = [];
  const track = (...args: number[]) => {
    points.push(...args);
  };
  const gradient = () => ({ addColorStop: vi.fn() });
  const canvas = {
    lineTo: track,
    moveTo: track,
    ellipse: track,
    quadraticCurveTo: track,
    arc: track,
    setTransform: track,
    translate: track,
    scale: track,
    rotate: track,
    fillRect: track,
    clearRect: track,
    save: vi.fn(),
    restore: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    closePath: vi.fn(),
    beginPath: vi.fn(),
    createLinearGradient: gradient,
    createRadialGradient: gradient,
  };
  return { points, canvas: canvas as unknown as CanvasRenderingContext2D };
}

test("perspective, turning and tilt produce finite paths in both palettes", () => {
  const { canvas, points } = context();
  for (const step of [-Infinity, 0, 0.2, 0.5, 0.85, 1, Infinity]) {
    for (const tilt of [-1, 0, 1])
      paintBook(canvas, 2.3, [tilt, -tilt], step, !!tilt);
  }
  expect(points.length).toBeGreaterThan(1000);
  expect(points.every(Number.isFinite)).toBe(true);
  expect(points.every((n, i) => n >= 0 && n <= (i % 2 ? 232 : 440))).toBe(true);
  expect(canvas.save).toHaveBeenCalledTimes(
    vi.mocked(canvas.restore).mock.calls.length,
  );
});

test("horizontal swipe turns one group, vertical gesture leaves the page scrollable", () => {
  const turn = vi.fn();
  render(<Folio turn={turn} />);
  const book = screen.getByRole("button");
  // Synthetic pointers have no native capture table in jsdom.
  const capture = vi
    .spyOn(book, "setPointerCapture")
    .mockImplementation(() => {});
  const swipe = (x: number, y: number) => {
    const opts = {
      isPrimary: true,
      pointerType: "touch",
      pointerId: 8,
      button: 0,
    };
    fireEvent.pointerDown(book, { ...opts, clientX: 120, clientY: 80 });
    fireEvent.pointerUp(book, { ...opts, clientX: x, clientY: y });
  };
  swipe(54, 77);
  fireEvent.click(book, { detail: 1 });
  swipe(168, 83);
  swipe(72, 182);
  expect(capture).toHaveBeenCalledTimes(3);
  expect(turn.mock.calls).toEqual([[1], [-1]]);
});

function setupCanvas() {
  const { canvas } = context();
  vi.stubGlobal("CanvasRenderingContext2D", class {});
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(canvas);
  const observe = vi.fn(),
    disconnect = vi.fn();
  for (const name of ["ResizeObserver", "IntersectionObserver"])
    vi.stubGlobal(
      name,
      class {
        observe = observe;
        disconnect = disconnect;
      },
    );
  return { canvas, disconnect };
}

test("two lights trace the ribbon before every glass sheet opens, in either palette", () => {
  for (const dark of [true, false]) {
    const counts = [0, 0.18, 0.32, 0.48, 0.86, 1].map((entrance) => {
      const { canvas, points } = context();
      const scene = createScene();
      scene.height = dark ? 188 : 680;
      scene.entrance = entrance;
      paintBook(canvas, 2.1 * entrance, [0, 0], 0, dark, scene);
      expect(points.every(Number.isFinite)).toBe(true);
      expect(canvas.save).toHaveBeenCalledTimes(entrance < 0.5 ? 1 : 0);
      expect(canvas.restore).toHaveBeenCalledTimes(
        vi.mocked(canvas.save).mock.calls.length,
      );
      return vi.mocked(canvas.closePath).mock.calls.length;
    });
    expect(counts[0]).toBe(0);
    expect(counts[1]).toBeGreaterThan(0);
    expect(counts[2]).toBeGreaterThan(counts[1]);
    expect(counts[3]).toBeGreaterThan(counts[2]);
    expect(counts.slice(-2)).toEqual([306, 306]);
  }
});

test("paused motion gives the complete stage immediately without requesting animation frames", () => {
  const { canvas } = setupCanvas();
  const schedule = vi.fn();
  vi.stubGlobal("requestAnimationFrame", schedule);
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  render(
    <Appearance.Provider value={{ dark: true, motion: false }}>
      <Folio stage turn={() => {}} />
    </Appearance.Provider>,
  );
  expect(canvas.closePath).toHaveBeenCalledTimes(306);
  expect(document.querySelector("canvas[data-arriving]")).toBeNull();
  expect(schedule).not.toHaveBeenCalled();
});

test("late recommendations replace a static cover with a painted interactive canvas, respecting paused motion", () => {
  const { disconnect } = setupCanvas();
  const schedule = vi.fn();
  vi.stubGlobal("requestAnimationFrame", schedule);
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  const page = (interactive: boolean) => (
    <Appearance.Provider value={{ dark: false, motion: false }}>
      <Folio turn={interactive ? () => {} : undefined} />
    </Appearance.Provider>
  );
  const { rerender, unmount } = render(page(false));
  expect(document.querySelector("canvas")?.dataset.painted).toBe("true");
  rerender(page(true));
  expect(
    screen.getByRole("button").querySelector("canvas")?.dataset.painted,
  ).toBe("true");
  expect(schedule).not.toHaveBeenCalled();
  unmount();
  expect(disconnect).toHaveBeenCalledTimes(4);
});

test("dragging rotates the stage without also changing its shape", () => {
  const turn = vi.fn();
  render(<Folio turn={turn} stage />);
  const art = screen.getByRole("button");
  vi.spyOn(art, "setPointerCapture").mockImplementation(() => {});
  const pointer = {
    pointerType: "mouse",
    pointerId: 2,
    button: 0,
    isPrimary: true,
  };
  fireEvent.pointerDown(art, { ...pointer, clientX: 100, clientY: 100 });
  fireEvent.pointerUp(art, { ...pointer, clientX: 360, clientY: 130 });
  fireEvent.click(art, { detail: 1 });
  expect(turn).not.toHaveBeenCalled();
  fireEvent.click(art, { detail: 1 });
  expect(turn).toHaveBeenCalledExactlyOnceWith(1);
});

test("hover displaces nearby sheets, fades on leave, and keeps projected geometry on screen", () => {
  const { canvas, points } = context();
  const model = createScene();
  model.pointer = [0, 0];
  for (let i = 0; i < 7; i++)
    paintBook(canvas, i / 30, [0, 0], 0, true, model, 1 / 30);
  expect(Math.max(...model.lift)).toBeGreaterThan(0.6);
  expect(Math.abs(model.lift[76])).toBeLessThan(0.05);
  model.pointer = null;
  for (let i = 0; i < 48; i++) {
    model.height = i % 2 ? 530 : 131;
    model.pitch = Math.sin(i * 0.24) * 1.5;
    model.yaw = i * 0.38;
    model.weights = forms.map((_, k) =>
      k === i % forms.length || k === (i + 1) % forms.length ? 0.5 : 0,
    );
    points.length = 0;
    paintBook(canvas, i / 30, [1, -1], 0.5, true, model, 1 / 30);
    expect(
      points.every((n, j) => n >= 0 && n <= (j % 2 ? model.height : 440)),
    ).toBe(true);
  }
  expect(Math.max(...model.lift.map(Math.abs))).toBeLessThan(0.01);
});

test("the sculpture can reverse a chat transition and settle without obscuring the heading", () => {
  setupCanvas();
  let now = 0;
  let nextFrame: FrameRequestCallback;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    nextFrame = cb;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  let box = new DOMRect(0, 70, 390, 590);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () => box,
  );
  const model = (stage: boolean) => (
    <Folio stage={stage} page={stage ? 2 : 0} turn={() => {}} />
  );
  const { rerender } = render(model(true));
  const art = () => screen.getByRole("button").querySelector("canvas")!;
  const tick = (ms: number) => nextFrame((now += ms));
  box = new DOMRect(35, 80, 320, 169);
  rerender(model(false));
  tick(160);
  expect(art().dataset.shrinking).toBeDefined();
  expect(art().style.transform).toContain("translate");
  box = new DOMRect(0, 70, 390, 590);
  rerender(model(true));
  expect(art().dataset.shrinking).toBeUndefined();
  expect(art().style.transform).toContain("translate");
  tick(750);
  expect(art().style.transform).toBe("");
  const height = art().height;
  box = new DOMRect(35, 80, 320, 169);
  rerender(model(false));
  tick(780);
  expect(art().dataset.shrinking).toBeUndefined();
  expect(art().style.transform).toBe("");
  expect(art().height).toBeLessThan(height);
});
