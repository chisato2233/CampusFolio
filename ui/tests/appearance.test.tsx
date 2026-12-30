// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { useAppearance } from "../src/appearance";

function Preferences() {
  return useAppearance().controls;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

test("respects previously selected daylight and the system motion preference", () => {
  localStorage.setItem("folio.dark", "off");
  const media = Object.assign(new EventTarget(), { matches: true });
  vi.stubGlobal("matchMedia", () => media);
  render(<Preferences />);
  const root = document.documentElement;
  expect(root.dataset.theme).toBe("day");
  expect(root.dataset.motion).toBe("still");
  expect(screen.queryByLabelText("开启界面动效")).toBeNull();
  expect(screen.queryByLabelText("暂停界面动效")).toBeNull();
  media.matches = false;
  act(() => {
    media.dispatchEvent(new Event("change"));
  });
  expect(root.dataset.motion).toBe("live");
  fireEvent.click(screen.getByLabelText("暂停界面动效"));
  expect(localStorage.getItem("folio.paused")).toBe("on");
  expect(root.dataset.motion).toBe("still");
});

test("dark mode works by default and both controls remain usable without storage", () => {
  const blocked = () => {
    throw new DOMException("Storage unavailable", "SecurityError");
  };
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
  render(<Preferences />);
  expect(document.documentElement.dataset.theme).toBe("night");
  fireEvent.click(screen.getByLabelText("切换浅色模式"));
  fireEvent.click(screen.getByLabelText("暂停界面动效"));
  expect(document.documentElement.dataset.theme).toBe("day");
  expect(document.documentElement.dataset.motion).toBe("still");
});
