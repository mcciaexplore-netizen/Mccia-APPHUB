"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { ArrowLeft } from "lucide-react";

/**
 * "← Back" at the top of every DesignDesk page. It goes back to the page the person came from inside the hub; opened directly (a link in an
 * email, a refresh), it goes up instead: a ticket → its list, a page → the section's home, the section's home → the App Hub.
 */

declare global {
  interface Window {
    /** How many hub pages this tab has shown since it was loaded (client-side navigations included). */
    __dsPages?: number;
  }
}

/** Where "up" is from a page. */
export function parentOf(path: string): string {
  const p = path.replace(/\/+$/, "") || "/";
  if (p === "/design/admin") return "/";
  if (p.startsWith("/design/admin/tickets/")) return "/design/admin/tickets";
  if (p.startsWith("/design/admin/")) return "/design/admin";
  if (p.startsWith("/design/tickets/")) return "/design/my-requests";
  if (p === "/design") return "/";
  if (p.startsWith("/design/")) return "/design";
  return "/";
}

export function BackLink() {
  const router = useRouter();
  const path = usePathname();
  // Count the pages this tab has shown, so Back only goes back when there is a hub page to go back to.
  useEffect(() => {
    window.__dsPages = (window.__dsPages ?? 0) + 1;
  }, [path]);
  const back = () => {
    if ((window.__dsPages ?? 0) > 1 && window.history.length > 1) router.back();
    else router.push(parentOf(path));
  };
  return (
    <button type="button" onClick={back} className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ds-navy)] hover:underline">
      <ArrowLeft size={15} aria-hidden /> Back
    </button>
  );
}
