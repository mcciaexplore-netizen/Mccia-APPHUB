"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { HubBackLink } from "@/components/BackLink";
import { REC_NAV } from "@/lib/recruitment/rec.manifest";

const row = (active: boolean) =>
  `flex min-h-10 items-center gap-2 border-l-2 pl-4 pr-3 text-sm font-semibold transition-colors ${active ? "border-primary bg-blue-tint text-primary" : "border-transparent text-ink hover:bg-alt"}`;

/** Recruitment's sidebar: back to the hub, the section's pages; staff see a link to the admin side when they recruit, and the other way. */
export function RecSidebar({ section, global, recruiter }: { section: "staff" | "admin"; global: boolean; recruiter: boolean }) {
  const pathname = usePathname();
  const items = REC_NAV[section].filter((i) => !i.globalOnly || global);
  const home = items[0].href;
  const active = (href: string) => pathname === href || (href !== home && pathname.startsWith(`${href}/`)) || (href === "/recruitment" && pathname.startsWith("/recruitment/jobs"));
  return (
    <nav aria-label="Recruitment" className="rounded-[12px] border border-line bg-white py-3">
      <HubBackLink />
      <p className="px-4 pb-2 text-[0.66rem] font-bold uppercase tracking-widest text-subtle">{section === "admin" ? "Recruitment Admin" : "Recruitment"}</p>
      <ul>
        {items.map((i) => (
          <li key={i.href}>
            <Link href={i.href} aria-current={active(i.href) ? "page" : undefined} className={row(active(i.href))}>
              <span className="flex-1 py-2">{i.label}</span>
            </Link>
          </li>
        ))}
        {section === "staff" && recruiter && <li><Link href="/recruitment/admin" className={row(false)}><span className="flex-1 py-2">Recruitment Admin</span></Link></li>}
        {section === "admin" && <li><Link href="/recruitment" className={row(false)}><span className="flex-1 py-2">Jobs board (staff view)</span></Link></li>}
      </ul>
    </nav>
  );
}
