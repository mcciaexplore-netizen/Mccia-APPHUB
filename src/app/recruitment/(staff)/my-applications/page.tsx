import Link from "next/link";
import { Empty, PageTitle, dateIST, dateTimeIST } from "@/components/recruitment/ui";
import { requireStaff } from "@/lib/recruitment/dal";
import { myApplications } from "@/lib/recruitment/candidates";
import { APPLICANT_STEPS, applicantStep } from "@/lib/recruitment/rec.manifest";

export const metadata = { title: "My applications · Recruitment · MCCIA App Hub" };

/** A staff member's own applications and where each stands: Applied → Screening → Interview → Offer → Hired or not selected. */
export default async function MyApplications() {
  const user = await requireStaff();
  const apps = await myApplications(user.id);
  return (
    <div className="page-enter space-y-5">
      <PageTitle title="My applications" subtitle="Positions you applied for while signed in, and where each one stands." />
      {apps.length === 0 ? (
        <Empty>You have not applied for anything yet. <Link href="/recruitment" className="text-primary underline">See open jobs</Link>.</Empty>
      ) : (
        <ul className="space-y-3">
          {apps.map((a) => {
            const at = applicantStep(a.status);
            const final = a.status === "hired" ? "Hired" : a.status === "rejected" ? "Not selected" : "Decision";
            return (
              <li key={a.id} className="glass space-y-4 p-5" data-application={a.id}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div><p className="font-bold text-ink">{a.jobTitle}</p><p className="text-sm text-muted">{a.department} · applied {dateIST(a.createdAt)}</p></div>
                  {a.nextInterview && <p className="text-sm font-semibold text-primary">Interview: {dateTimeIST(a.nextInterview)}</p>}
                </div>
                <ol className="grid grid-cols-5 gap-1.5" aria-label="Progress">
                  {APPLICANT_STEPS.map((s, i) => {
                    const label = i === 4 ? final : s;
                    const reached = i <= at;
                    const bad = i === 4 && a.status === "rejected";
                    return (
                      <li key={s} aria-current={i === at ? "step" : undefined}>
                        <span className={`block h-1.5 rounded-full ${reached ? (bad ? "bg-brand-red" : "bg-primary") : "bg-alt"}`} />
                        <span className={`mt-1 block text-[0.7rem] ${i === at ? "font-bold text-ink" : "text-subtle"}`}>{label}</span>
                      </li>
                    );
                  })}
                </ol>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
