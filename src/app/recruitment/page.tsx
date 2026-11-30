import { redirect } from "next/navigation";
import { requireRecruiter } from "@/lib/recruitment/dal";

/** /recruitment opens the dashboard (anyone else is sent to the hub's home by requireRecruiter). */
export default async function RecruitmentHome() {
  await requireRecruiter();
  redirect("/recruitment/admin");
}
