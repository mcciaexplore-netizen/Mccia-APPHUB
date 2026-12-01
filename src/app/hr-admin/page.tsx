import { redirect } from "next/navigation";

export default function HrAdminHome() {
  redirect("/hr-admin/employees");
}
