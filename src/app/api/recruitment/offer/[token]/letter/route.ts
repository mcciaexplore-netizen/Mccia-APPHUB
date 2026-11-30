import { NextResponse } from "next/server";
import { recEnabled } from "@/lib/recruitment/flags";
import { letterBytes, offerByToken } from "@/lib/recruitment/offers";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** The candidate's own offer letter, from the link in their email (no sign-in: the token is the key). Only once the offer was sent. */
export async function GET(_req: Request, ctx: RouteContext<"/api/recruitment/offer/[token]/letter">) {
  if (!recEnabled()) return new NextResponse("Not found", { status: 404 });
  try {
    const { token } = await ctx.params;
    const o = await offerByToken(token);
    if (!o || o.status === "draft") return new NextResponse("Not found", { status: 404 });
    const bytes = await letterBytes(o, null);
    return new NextResponse(new Uint8Array(bytes), {
      headers: { "content-type": "application/pdf", "content-disposition": 'inline; filename="MCCIA offer letter.pdf"', "cache-control": "private, no-store", "x-robots-tag": "noindex" },
    });
  } catch {
    return new NextResponse("The offer letter is not available right now.", { status: 502 });
  }
}
