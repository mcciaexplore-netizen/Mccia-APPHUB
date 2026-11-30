import { HubShell } from "@/components/HubShell";
import { MobileMenu } from "@/components/MobileMenu";
import { RecSidebar } from "@/components/recruitment/RecSidebar";
import { requireStaff } from "@/lib/recruitment/dal";
import { noticeUnread } from "@/lib/notice-feed";

export const metadata = { title: "Recruitment · MCCIA App Hub" };

/** The staff side of Recruitment inside the hub's frame. */
export default async function Layout({ children }: { children: React.ReactNode }) {
  const user = await requireStaff();
  const unread = await noticeUnread(user.id);
  return (
    <HubShell user={{ name: user.name, role: user.hubRole }} unread={unread}>
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <aside className="w-full shrink-0 lg:sticky lg:top-20 lg:w-60">
          <MobileMenu label="Recruitment menu"><RecSidebar section="staff" global={user.global} recruiter={user.recruiter} /></MobileMenu>
        </aside>
        <div className="page-slot min-w-0 flex-1">{children}</div>
      </div>
    </HubShell>
  );
}
