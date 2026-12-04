import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { DesignError, HttpError } from "@/lib/design/dal";
import { logError } from "@/lib/log-error";

/**
 * The ticket routes' shared parts. They take JSON only: a form on another site cannot send it without the browser asking first, so the
 * sign-in cookie alone cannot be used to close or re-ticket from elsewhere.
 */
export async function jsonBody<T = Record<string, unknown>>(req: NextRequest): Promise<T> {
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) throw new HttpError(415, "Send JSON.");
  try {
    const b = await req.json();
    return (b && typeof b === "object" ? b : {}) as T;
  } catch {
    throw new HttpError(400, "Send JSON.");
  }
}

/** Errors as { ok: false, error } with the right status; unknown errors are logged, not shown. */
export async function designRoute(fn: () => Promise<NextResponse>): Promise<NextResponse> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof HttpError) return NextResponse.json({ ok: false, error: e.message }, { status: e.status });
    if (e instanceof DesignError) return NextResponse.json({ ok: false, error: e.message }, { status: 400 });
    logError("[design] ticket route failed", e);
    return NextResponse.json({ ok: false, error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
