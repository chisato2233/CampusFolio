import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
} from "react";
import { Moon, Sun, Pause, Play } from "lucide-react";

export const Appearance = createContext({ dark: false, motion: true });

function readFlag(name: string) {
  try {
    return localStorage.getItem("folio." + name) === "on";
  } catch {
    return false;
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
  const [dark, chooseDark] = useState(() => readFlag("dark"));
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
      ?.setAttribute("content", dark ? "#171a31" : "#edf2ff");
    writeFlag("dark", dark);
    writeFlag("paused", paused);
  }, [dark, paused, motion]);

  const controls = (
    <div className="preferences" role="group" aria-label="界面偏好">
      <button
        className="icon"
        title={dark ? "切换浅色模式" : "切换深色模式"}
        aria-label={dark ? "切换浅色模式" : "切换深色模式"}
        onClick={() => chooseDark(!dark)}
      >
        {dark ? <Sun /> : <Moon />}
      </button>
      {!reduced && (
        <button
          className="icon"
          title={motion ? "暂停界面动效" : "开启界面动效"}
          aria-label={motion ? "暂停界面动效" : "开启界面动效"}
          onClick={() => pause(!paused)}
        >
          {motion ? <Pause /> : <Play />}
        </button>
      )}
    </div>
  );
  return { dark, motion, controls };
}

export const useScene = () => useContext(Appearance);
