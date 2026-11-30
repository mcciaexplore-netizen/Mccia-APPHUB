"use client";

import { useLayoutEffect, useSyncExternalStore } from "react";
import { isDarkTheme, parseThemePref, themeColorFor, type ThemePref } from "@/lib/attendance/pwa-rules";
import { HUB_THEME_KEY } from "@/lib/hub-theme-rules";
import { setHubThemePref } from "@/components/HubTheme";

/**
 * Dark mode for Attendance (MCCIA People). It is the SAME choice as the hub's dark mode (localStorage "hub-theme", HubTheme.tsx): the
 * switch here (Profile > Appearance) and the one in the hub's menu change one setting, and every module follows it at once. Without a
 * choice it follows the device (prefers-color-scheme). Attendance draws it with its own palette, the class att-dark on <html>, set:
 *   - before the first paint, by THEME_SCRIPT (in the Attendance layout), so a dark page never flashes white;
 *   - then by ThemeController, which follows the choice and the device setting as they change, and removes the class when the person leaves
 *     Attendance (the hub then puts its own hub-dark back: HubTheme.tsx).
 * A choice saved before the two were joined ("att-theme") is carried over once, when the person has not chosen in the hub.
 */

export const THEME_KEY = HUB_THEME_KEY;
const OLD_KEY = "att-theme";
const EVENT = "hub-theme-change";
const DARK_QUERY = "(prefers-color-scheme: dark)";

export const THEME_SCRIPT = `(function(){try{var o=localStorage.getItem("${OLD_KEY}");if(o){if(!localStorage.getItem("${HUB_THEME_KEY}"))localStorage.setItem("${HUB_THEME_KEY}",o);localStorage.removeItem("${OLD_KEY}")}var p=localStorage.getItem("${HUB_THEME_KEY}");var d=p==="dark"||(p!=="light"&&window.matchMedia("${DARK_QUERY}").matches);if(d)document.documentElement.classList.add("att-dark")}catch(e){}})();`;

const readPref = (): ThemePref => {
  try {
    return parseThemePref(localStorage.getItem(THEME_KEY));
  } catch {
    return null;
  }
};

/** Saves the choice for every module (null: follow the device again) and applies it at once. */
export function setThemePref(pref: ThemePref): void {
  setHubThemePref(pref);
}

function subscribe(cb: () => void) {
  const mq = window.matchMedia(DARK_QUERY);
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  mq.addEventListener("change", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
    mq.removeEventListener("change", cb);
  };
}

/** The choice and whether the page is dark, kept up to date (light on the server: the first-paint script corrects it). */
export function useTheme(): { pref: ThemePref; dark: boolean; systemDark: boolean } {
  const snap = useSyncExternalStore(
    subscribe,
    () => `${readPref() ?? "system"}|${window.matchMedia(DARK_QUERY).matches ? 1 : 0}`,
    () => "system|0",
  );
  const [p, sys] = snap.split("|");
  const pref = parseThemePref(p);
  const systemDark = sys === "1";
  return { pref, dark: isDarkTheme(pref, systemDark), systemDark };
}

/** Keeps <html class="att-dark"> and the browser bar's colour in step; undoes both when Attendance is left. */
export function ThemeController() {
  const { pref, dark } = useTheme();
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("att-dark", dark);
    const metas = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
    for (const m of metas) {
      if (!m.dataset.attOriginal) m.dataset.attOriginal = m.content;
      // A choice made in Profile wins over the device's setting (which the metas' media queries already follow).
      m.content = pref ? themeColorFor(dark) : m.dataset.attOriginal;
    }
    return () => {
      root.classList.remove("att-dark");
      for (const m of metas) if (m.dataset.attOriginal) m.content = m.dataset.attOriginal;
    };
  }, [pref, dark]);
  return null;
}
