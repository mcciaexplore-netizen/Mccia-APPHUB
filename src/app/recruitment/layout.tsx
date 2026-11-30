import { notFound } from "next/navigation";
import { ConfirmProvider } from "@/components/ConfirmDialog";
import { recEnabled } from "@/lib/recruitment/flags";

export const dynamic = "force-dynamic";

/** Recruitment is two sections: (staff) at /recruitment (every signed-in staff member) and admin/ (recruiters). Off (REC_ENABLED) answers 404. */
export default function RecruitmentRootLayout({ children }: { children: React.ReactNode }) {
  if (!recEnabled()) notFound();
  return <ConfirmProvider>{children}</ConfirmProvider>;
}
