import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  type PointerEvent,
} from "react";
import { Moon, Sun, Pause, Play } from "lucide-react";

export const Appearance = createContext({ dark: true, motion: true });

// Update the reflection on just the hovered piece of glass. No React state or
// animation loop is needed, and touch scrolling never forces a layout read.
export function lightGlass(event: PointerEvent<HTMLElement>) {
  if (event.pointerType === "touch") return;
  const target = event.target as Element;
  const pass = target
    .closest(".entry")
    ?.querySelector<HTMLElement>(".reader-pass");
  if (pass) {
    pass.style.setProperty(
      "--tilt-y",
      `${7 + (14 * event.clientX) / window.innerWidth}deg`,
    );
    pass.style.setProperty(
      "--tilt-x",
      `${11 - (10 * event.clientY) / window.innerHeight}deg`,
    );
  }
  const surface = target.closest<HTMLElement>(
    ".sections, .composer, .suggestions button, .entry .identity-main, .preferences, .account-top, .launch",
  );
  if (!surface) return;
  const bounds = surface.getBoundingClientRect();
  surface.style.setProperty("--specular-x", `${event.clientX - bounds.left}px`);
  surface.style.setProperty("--specular-y", `${event.clientY - bounds.top}px`);
}

function readFlag(name: string, fallback = false) {
  try {
    const saved = localStorage.getItem("folio." + name);
    return saved === null ? fallback : saved === "on";
  } catch {
    return fallback;
  }
}

function writeFlag(name: string, value: boolean) {
  try {
    localStorage.setItem("folio." + name, value ? "on" : "off");
  } catch {
    // Preferences still apply to this tab if persistent storage is unavailable.
  }
}

export function useAppearance() {
  const [dark, chooseDark] = useState(() => readFlag("dark", true));
  const [paused, pause] = useState(() => readFlag("paused"));
  const [reduced, reduce] = useState(
    () =>
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false,
  );
  const motion = !reduced && !paused;

  useEffect(() => {
    const preference = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const sync = () => reduce(!!preference?.matches);
    preference?.addEventListener?.("change", sync);
    return () => preference?.removeEventListener?.("change", sync);
  }, []);
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = dark ? "night" : "day";
    root.dataset.motion = motion ? "live" : "still";
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", dark ? "#000000" : "#edf3fc");
  }, [dark, motion]);

  const controls = (
    <div className="preferences" role="group" aria-label="界面偏好">
      <button
        className="icon"
        title={dark ? "切换浅色模式" : "切换深色模式"}
        aria-label={dark ? "切换浅色模式" : "切换深色模式"}
        onClick={() => {
          writeFlag("dark", !dark);
          chooseDark(!dark);
        }}
      >
        {dark ? <Sun /> : <Moon />}
      </button>
      {!reduced && (
        <button
          className="icon"
          title={motion ? "暂停界面动效" : "开启界面动效"}
          aria-label={motion ? "暂停界面动效" : "开启界面动效"}
          onClick={() => {
            writeFlag("paused", !paused);
            pause(!paused);
          }}
        >
          {motion ? <Pause /> : <Play />}
        </button>
      )}
    </div>
  );
  return { dark, motion, controls };
}

export const useScene = () => useContext(Appearance);
