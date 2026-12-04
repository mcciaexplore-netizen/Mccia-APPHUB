import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { assertLead } from "@/lib/design/dal";
import { markReviewed } from "@/lib/design/closing";
import { designRoute, jsonBody } from "../route-helpers";

export const dynamic = "force-dynamic";

/** Design Admin (leads) only: marks a ticket as reviewed (before closing it). */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return designRoute(async () => {
    const u = await assertLead();
    const { id } = await params;
    await jsonBody(req);
    await markReviewed(u, id);
    revalidatePath("/design", "layout");
    return NextResponse.json({ ok: true, message: "Marked as reviewed" });
  });
}
