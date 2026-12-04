import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { assertLead } from "@/lib/design/dal";
import { reticket } from "@/lib/design/closing";
import { designRoute, jsonBody } from "../route-helpers";

export const dynamic = "force-dynamic";

/** Design Admin (leads) only: re-tickets a closed ticket (DF-0008 → DF-0008R). Answers the new ticket's id and number. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return designRoute(async () => {
    const u = await assertLead();
    const { id } = await params;
    await jsonBody(req);
    const t = await reticket(u, id);
    revalidatePath("/design", "layout");
    return NextResponse.json({ ok: true, id: t.id, number: t.number, message: `${t.number} created. The requester has been asked to add their new requirements.` });
  });
}
