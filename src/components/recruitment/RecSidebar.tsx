"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { HubBackLink } from "@/components/BackLink";
import { REC_NAV, type RecNavItem } from "@/lib/recruitment/rec.manifest";

const row = (active: boolean) =>
  `flex min-h-10 items-center gap-2 border-l-2 pl-6 pr-3 text-sm font-semibold transition-colors ${active ? "border-primary bg-blue-tint text-primary" : "border-transparent text-ink hover:bg-alt"}`;

/** The current page: an exact match, or a page under it (a job under Open Jobs, a candidate under Candidates). Home pages match exactly. */
function isActive(pathname: string, href: string): boolean {
  if (href === "/recruitment") return pathname === "/recruitment" || pathname.startsWith("/recruitment/jobs/");
  if (href === "/recruitment/admin") return pathname === "/recruitment/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function Group({ title, items, pathname }: { title: string; items: RecNavItem[]; pathname: string }) {
  return (
    <div className="pt-2">
      <p className="px-4 pb-1 text-[0.62rem] font-bold uppercase tracking-widest text-subtle">{title}</p>
      <ul>
        {items.map((i) => {
          const on = isActive(pathname, i.href);
          return (
            <li key={i.href}>
              <Link href={i.href} aria-current={on ? "page" : undefined} className={row(on)}>
                <span className="flex-1 py-2">{i.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Recruitment's one sidebar, the same on every /recruitment page: Staff (Open Jobs, My Applications) for everyone, and Admin (Dashboard to
 * Settings) under it for recruiters; Settings for global admins only.
 */
export function RecSidebar({ global, recruiter }: { global: boolean; recruiter: boolean }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Recruitment" className="rounded-[12px] border border-line bg-white py-3">
      <HubBackLink />
      <p className="px-4 pt-1 text-[0.7rem] font-bold uppercase tracking-widest text-ink">Recruitment</p>
      <Group title="Staff" items={REC_NAV.staff} pathname={pathname} />
      {recruiter && <Group title="Admin" items={REC_NAV.admin.filter((i) => !i.globalOnly || global)} pathname={pathname} />}
    </nav>
  );
}
