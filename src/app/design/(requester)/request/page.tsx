import { requireRequester } from "@/lib/design/dal";
import { reticketToFill } from "@/lib/design/closing";
import { getHolidays, listTypes, minDelivery } from "@/lib/design/config";
import { RETIRED_TYPE_KEYS } from "@/lib/design/form";
import { listDepartmentNames } from "@/lib/design/host-adapter";
import { istDate } from "@/lib/design/rules";
import { PageHeader } from "@/components/design/ui";
import { RequestForm } from "@/components/design/request/request-form";
import { DesignTeamIllustration } from "@/components/mascot/DesignTeamIllustration";

/**
 * Request a design: open to every signed-in hub user. The request lands in Pending Review for a design lead. The earliest delivery date is
 * worked out as the page opens (48 working hours on); the holidays ahead go to the form so it can count working days for the priority.
 */
export default async function RequestPage({ searchParams }: { searchParams: Promise<{ reticket?: string }> }) {
  const user = await requireRequester();
  const today = istDate();
  const { reticket: reticketId } = await searchParams;
  const [types, departments, earliest, holidays, reticket] = await Promise.all([
    listTypes(),
    listDepartmentNames(),
    minDelivery(new Date()),
    getHolidays(),
    // ?reticket=: filling in a re-ticket a design lead reopened (theirs, not yet filled in), instead of a new request.
    reticketId ? reticketToFill(user, reticketId) : Promise.resolve(null),
  ]);
  return (
    // relative: the Design Team's mascot illustration is placed within this page's box, so it scrolls with it.
    <div className="ds-request-page relative">
      <PageHeader title="Request a Design" subtitle="Fill in the details and our design team will get back to you." />
      {reticketId && !reticket && (
        <p className="mb-4 rounded-[10px] bg-[var(--ds-amber-tint)] px-4 py-3 text-sm text-[#92400e]">
          That re-ticket was not found, or its requirements were already added. You can still make a new request below.
        </p>
      )}
      <RequestForm
        types={types.filter((t) => !RETIRED_TYPE_KEYS.includes(t.key)).map((t) => ({ key: t.key, name: t.name, questions: t.questions }))}
        departments={departments}
        defaultDepartment={reticket?.department ?? user.department ?? ""}
        reticket={reticket ? { id: reticket.id, number: reticket.number, parentNumber: reticket.parentNumber } : null}
        minDelivery={earliest}
        today={today}
        holidays={[...holidays].filter((d) => d >= today)}
      />
      {/* The Design Team's mascot illustration, top right, its bottom on the "What do you need?" card's top edge. */}
      <DesignTeamIllustration />
    </div>
  );
}
