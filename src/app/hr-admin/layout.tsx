import { HubShell } from "@/components/HubShell";
import { getCurrentUser } from "@/lib/permissions";
import { noticeUnread } from "@/lib/notice-feed";

export const metadata = { title: "HR Admin · MCCIA App Hub" };

/** HR Admin's employee profiles inside the hub's frame. Each page checks who may see it (src/lib/hr/dal.ts). */
export default async function Layout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const unread = user ? await noticeUnread(user.id) : 0;
  return (
    <HubShell user={user ? { name: user.name, role: user.role } : null} unread={unread}>
      <div className="page-slot min-w-0">{children}</div>
    </HubShell>
  );
}
