import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { assertRequesterOrTeam } from "@/lib/design/dal";
import { reticket } from "@/lib/design/closing";
import { designRoute, jsonBody } from "../route-helpers";

export const dynamic = "force-dynamic";

/**
 * Re-tickets a closed ticket (DF-0008 → DF-0008R): Design Admin (leads), or the ticket's own requester (Request Changes; checked in
 * reticket()). Answers the new ticket's id and number; the requester goes on to the request form to add the new requirements.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return designRoute(async () => {
    const u = await assertRequesterOrTeam();
    const { id } = await params;
    await jsonBody(req);
    const t = await reticket(u, id);
    revalidatePath("/design", "layout");
    return NextResponse.json({
      ok: true,
      id: t.id,
      number: t.number,
      message: u.lead ? `${t.number} created. The requester has been asked to add their new requirements.` : `${t.number} created. Add your new requirements.`,
    });
  });
}
