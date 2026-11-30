import { NextResponse, type NextRequest } from "next/server";
import { getCandidate } from "@/lib/recruitment/candidates";
import { assertRecruiter, checkDepartment, HttpError, UUID_RE } from "@/lib/recruitment/dal";
import { signedDownloadUrl, StorageError } from "@/lib/recruitment/storage";

export const dynamic = "force-dynamic";

/** A candidate's resume, for recruiters of its department: a 60-second link to the private file (?view=1 opens it in the browser). */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/recruitment/resume/[id]">) {
  try {
    const u = await assertRecruiter();
    const { id } = await ctx.params;
    if (!UUID_RE.test(id)) return new NextResponse("Not found", { status: 404 });
    const c = await getCandidate(id);
    if (!c) return new NextResponse("Not found", { status: 404 });
    checkDepartment(u, c.departmentId);
    const inline = req.nextUrl.searchParams.get("view") === "1";
    // ?field=<question id>: a file attached to one of the form's questions.
    const field = req.nextUrl.searchParams.get("field");
    if (field) {
      const a = c.responses[field];
      if (!a?.file) return new NextResponse("No file", { status: 404 });
      return NextResponse.redirect(await signedDownloadUrl(a.file, a.value, inline), 302);
    }
    if (!c.resumeUrl) return new NextResponse("No resume", { status: 404 });
    const ext = c.resumeUrl.split(".").pop();
    return NextResponse.redirect(await signedDownloadUrl(c.resumeUrl, `${c.name} - resume.${ext}`, inline), 302);
  } catch (e) {
    if (e instanceof HttpError) return new NextResponse(e.message, { status: e.status });
    if (e instanceof StorageError) return new NextResponse(e.message, { status: 502 });
    return new NextResponse("Error", { status: 500 });
  }
}
