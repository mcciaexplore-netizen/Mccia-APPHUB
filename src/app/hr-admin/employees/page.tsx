import { BackLink } from "@/components/BackLink";
import { EmployeeList } from "@/components/hr/EmployeeList";
import { requireHrViewer } from "@/lib/hr/dal";
import { employeeList } from "@/lib/hr/profile";

export const metadata = { title: "Employees · HR Admin" };

/** Everyone in the App Hub, for HR (and the Super / Support Admin, read only): search, filter, and open a profile. */
export default async function EmployeesPage() {
  const viewer = await requireHrViewer();
  const rows = await employeeList();
  return (
    <div className="space-y-5">
      <BackLink href="/" label="App Hub" />
      <div>
        <h1 className="text-2xl font-bold text-ink">Employees</h1>
        <p className="mt-1 text-sm text-muted">
          Everyone approved in the App Hub. Open a person for their full HR profile.{!viewer.canEdit && " You can view profiles; only the HR Admin can change them."}
        </p>
      </div>
      <EmployeeList rows={rows.map((r) => ({ id: r.id, name: r.name, email: r.email, avatarUrl: r.avatarUrl, code: r.code, department: r.department, designation: r.designation, type: r.type, status: r.status, joiningDate: r.joiningDate, badge: r.badge }))} />
    </div>
  );
}
