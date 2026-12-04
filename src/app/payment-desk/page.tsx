import { HubShell } from "@/components/HubShell";
import { PaymentDeskFrame } from "@/components/paymentdesk/PaymentDeskFrame";
import { noticeUnread } from "@/lib/notice-feed";
import { paymentDeskEmbedUrl } from "@/lib/paymentdesk/paymentdesk.manifest";
import { requireUser } from "@/lib/permissions";
import { getAccessibleApps } from "@/lib/access";
import { isSuper } from "@/lib/rbac";
import { PAYMENT_DESK_PATH } from "@/lib/paymentdesk/paymentdesk.manifest";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata = { title: "Payment Desk · MCCIA App Hub" };

/**
 * Payment Desk inside the hub (see src/lib/paymentdesk/paymentdesk.manifest.ts), for the people it is given to in Administrator (and the
 * Support / Super Admin), checked on every visit: taking it away from someone closes it for them at their next page load, not only the
 * tile. The proxy sends anyone not signed in to /login, and requireUser checks again (and sends someone on a temporary password to choose
 * their own first).
 * Payment Desk has its own sign-in; the hub only passes the person's email so they need not type it.
 */
export default async function PaymentDeskPage() {
  const user = await requireUser();
  if (!isSuper(user) && !(await getAccessibleApps(user)).some((a) => a.path === PAYMENT_DESK_PATH)) redirect("/");
  const unread = await noticeUnread(user.id);
  return (
    <HubShell user={{ name: user.name, role: user.role }} unread={unread} bleed>
      <PaymentDeskFrame src={paymentDeskEmbedUrl(user.email)} />
    </HubShell>
  );
}
