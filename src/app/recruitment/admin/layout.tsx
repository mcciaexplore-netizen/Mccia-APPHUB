import { HubShell } from "@/components/HubShell";
import { MobileMenu } from "@/components/MobileMenu";
import { RecSidebar } from "@/components/recruitment/RecSidebar";
import { requireRecruiter } from "@/lib/recruitment/dal";
import { noticeUnread } from "@/lib/notice-feed";

export const metadata = { title: "Recruitment Admin · MCCIA App Hub" };

/** Recruitment Admin (recruiters) inside the hub's frame. */
export default async function Layout({ children }: { children: React.ReactNode }) {
  const user = await requireRecruiter();
  const unread = await noticeUnread(user.id);
  return (
    <HubShell user={{ name: user.name, role: user.hubRole }} unread={unread}>
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <aside className="w-full shrink-0 lg:sticky lg:top-20 lg:w-60">
          <MobileMenu label="Recruitment Admin menu"><RecSidebar section="admin" global={user.global} recruiter /></MobileMenu>
        </aside>
        <div className="page-slot min-w-0 flex-1">{children}</div>
      </div>
    </HubShell>
  );
}
