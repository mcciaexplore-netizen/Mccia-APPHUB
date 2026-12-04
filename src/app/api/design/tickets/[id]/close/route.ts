import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { assertLead } from "@/lib/design/dal";
import { closeTicket, type CloseKind } from "@/lib/design/closing";
import { designRoute, jsonBody } from "../route-helpers";

export const dynamic = "force-dynamic";

/** Design Admin (leads) only: closes a ticket with or without review. Body: { kind: "with_review" | "without_review", note?: string }. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return designRoute(async () => {
    const u = await assertLead();
    const { id } = await params;
    const b = await jsonBody<{ kind?: CloseKind; note?: string }>(req);
    const t = await closeTicket(u, id, b.kind as CloseKind, typeof b.note === "string" ? b.note : "");
    revalidatePath("/design", "layout");
    return NextResponse.json({ ok: true, number: t.number, message: `${t.number} closed. The requester has been told.` });
  });
}
