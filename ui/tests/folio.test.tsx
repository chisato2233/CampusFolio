// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { Appearance } from "../src/appearance";
import { Folio } from "../src/folio";
import { paintBook } from "../src/book";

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
  for (const step of [0, 0.2, 0.5, 0.85, 1]) {
    for (const tilt of [-1, 0, 1])
      paintBook(canvas, 2.3, [tilt, -tilt], step, !!tilt);
  }
  expect(points.length).toBeGreaterThan(1000);
  expect(points.every(Number.isFinite)).toBe(true);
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

test("late recommendations replace a static cover with a painted interactive canvas, respecting paused motion", () => {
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
