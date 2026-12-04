import { SettingsView } from "@/components/recruitment/SettingsView";
import { PageTitle } from "@/components/recruitment/ui";
import { requireGlobal } from "@/lib/recruitment/dal";
import { listDepartments, listRecruiters } from "@/lib/recruitment/departments";
import { EMAIL_KEYS, EMAIL_LABEL, getEmailTemplates, getRoundNames } from "@/lib/recruitment/settings";
import { recruitmentAppListed } from "@/lib/recruitment/tile";

export const metadata = { title: "Settings · Recruitment Admin · MCCIA App Hub" };

/** Departments, department managers, interview round names and candidate email templates. HR Admin (and the Support / Super Admin) only. */
export default async function Settings() {
  await requireGlobal();
  const [departments, recruiters, rounds, emails, listed] = await Promise.all([listDepartments(), listRecruiters(), getRoundNames(), getEmailTemplates(), recruitmentAppListed()]);
  return (
    <div className="page-enter space-y-5">
      <PageTitle title="Settings" />
      {!listed && (
        // Department managers get the Recruitment tile only through this application: without it they cannot find Recruitment.
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Department managers will not see a Recruitment tile on the App Hub yet: no active application with the address <b>/recruitment</b> exists. Add it once in
          Administrator → Applications (in an active department). You do not need to tick it for anyone: HR Admin, the Support / Super Admin and the department managers
          below see it automatically.
        </p>
      )}
      <SettingsView departments={departments} recruiters={recruiters} rounds={rounds} emails={EMAIL_KEYS.map((k) => ({ key: k, label: EMAIL_LABEL[k], ...emails[k] }))} />
    </div>
  );
}
