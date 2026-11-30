/**
 * Dark mode for the App Hub, the rules (no server-only imports: the page's first-paint script, the controller and the unit tests share them).
 *
 * The person's choice is kept on this device (localStorage "hub-theme": "light" or "dark"); without one, the device's own setting is followed
 * (prefers-color-scheme). Dark mode is the class hub-dark on <html>; src/app/globals.css swaps the hub's colour tokens under it.
 */

export type HubThemePref = "light" | "dark" | null;
export const HUB_THEME_KEY = "hub-theme";
export const parseHubThemePref = (raw: unknown): HubThemePref => (raw === "light" || raw === "dark" ? raw : null);
/** Dark when the person chose it, or has chosen nothing and the device is dark. */
export const isHubDark = (pref: HubThemePref, systemDark: boolean) => (pref ? pref === "dark" : systemDark);

/**
 * One choice for every module: the switch in the hub's menu and the one in MCCIA People (Profile > Appearance) both save this same
 * preference, and every page follows it at once.
 *
 * How it is drawn differs in one place only: /attendance has its own dark palette (html.att-dark, src/app/attendance/attendance.css), so
 * the hub's class is not put on its pages; the same choice turns its own dark mode on (components/attendance/pwa/Theme.tsx). Every other
 * page gets html.hub-dark: the hub's tokens (src/app/globals.css), and for AI Studio, DesignDesk (with its public /review and /track pages),
 * ERU and Cab Booking, their own dark colours at the end of each module's stylesheet and the shared overrides in globals.css.
 */
export const HUB_DARK_EXCLUDED = ["/attendance"] as const;

export const HUB_DARK_QUERY = "(prefers-color-scheme: dark)";

/**
 * Runs in the page's head before anything is painted (the root layout puts it there): dark mode is on from the first frame, so a dark page
 * never flashes white. It does what HubThemeController does, once: nothing on the pages that keep their own look, else dark when the choice
 * is dark, or when there is no choice and the device is dark.
 */
export const HUB_THEME_SCRIPT = `(function(){try{var x=${JSON.stringify(HUB_DARK_EXCLUDED)},p=location.pathname;for(var i=0;i<x.length;i++)if(p===x[i]||p.indexOf(x[i]+"/")===0)return;var t=localStorage.getItem("${HUB_THEME_KEY}");if(t==="dark"||(t!=="light"&&window.matchMedia("${HUB_DARK_QUERY}").matches))document.documentElement.classList.add("hub-dark")}catch(e){}})();`;

/** Whether the hub's dark mode applies on this page (an address, with or without a query). */
export function hubDarkAllowed(pathname: string): boolean {
  const p = pathname.split(/[?#]/)[0];
  return !HUB_DARK_EXCLUDED.some((x) => p === x || p.startsWith(`${x}/`));
}
