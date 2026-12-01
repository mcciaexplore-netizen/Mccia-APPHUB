import Link from "next/link";
import { Card, PageHeader } from "@/components/attendance/ui";
import { PeopleTable } from "@/components/attendance/admin/PeopleTable";
import { IpEditor } from "@/components/attendance/admin/SettingsView";
import { requireAdmin } from "@/lib/attendance/dal";
import { peopleList } from "@/lib/attendance/admin";
import { getSettings } from "@/lib/attendance/config";
import { hrEnabled } from "@/lib/hr/dal";

export const metadata = { title: "People · Attendance Admin" };

/** Everyone with the Attendance application: shift, reporting manager, employment type and dates; and the office IPs for laptop check-in. */
export default async function AdminPeoplePage() {
  const user = await requireAdmin();
  // HR profiles (/hr-admin): the HR Admin, and the Super / Support Admin (read only).
  const profiles = hrEnabled() && ["hr_admin", "super_admin", "head_admin"].includes(user.hubRole);
  const [{ people, shifts }, settings] = await Promise.all([peopleList(), getSettings()]);
  return (
    <>
      <PageHeader title="People" subtitle={<>Everyone given the Attendance application. To add someone, give them the application in Administrator → Users. Shifts are set up in <Link href="/attendance/admin/settings" className="font-semibold text-[var(--att-primary)]">Settings</Link>.{profiles && <> Click a name for the person&apos;s HR profile, or see <Link href="/hr-admin/employees" className="font-semibold text-[var(--att-primary)]">all employee profiles</Link>.</>}</>} />
      <div className="flex flex-col gap-5">
        <Card pad={false}>
          <PeopleTable people={people} shifts={shifts} profiles={profiles} />
        </Card>
        <IpEditor settings={settings} />
      </div>
    </>
  );
}
