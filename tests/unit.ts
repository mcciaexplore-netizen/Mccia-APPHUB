/** Fast checks for the pure helpers: CSV parsing/exporting, the email-domain rule and the Approvals money, date and menu rules. Run: npm run test:unit */
import { readdirSync, readFileSync } from "node:fs";
import { attendanceUnit, attendanceUnitAsync } from "./attendance-unit";
import { hubProfileUnit } from "./hub-profile-unit";
import { cabsRideFormatUnit } from "./cabs-ride-format-unit";
import { cabsRideOrderUnit } from "./cabs-ride-order-unit";
import { strToU8, zipSync } from "fflate";
import { parseCsv, toCsv } from "../src/lib/csv";
import { accountStatus } from "../src/lib/account-status";
import { COLUMNS, MAX_IMPORT_ROWS, TEMPLATE_CSV, tableToRows } from "../src/lib/import-parse";
import {
  ADMIN_AREAS, ASSIGNABLE_ROLES, PROMOTABLE_ROLES, SINGLE_HOLDER_ROLES, canAdminister, canChangeRole, canDeactivate, canEditPerson, canImportUsers, canManageAccess, canUpdateByImport, canViewPerson, capabilities,
  firstUngrantable, grantableApps, hasArea, isStaff, wouldCreateCycle,
  type Actor, type Target,
} from "../src/lib/rbac";
import { isPublicAddress } from "../src/lib/net-guard";
import { clientIp } from "../src/lib/ip";
import { isAdminPath } from "../src/lib/admin-paths";
import { errorSummary } from "../src/lib/log-error";
import { sitePath, siteUrl } from "../src/lib/site-url";
import * as HI from "../src/lib/approvals/historical/rules";
import { PASSWORD_RULES, RESET_LIMITS, RESET_SUBJECT, RESET_TTL_MS, isResetToken, overResetLimit, resetEmailHtml, resetLink, resetPasswordSchema } from "../src/lib/password-reset-rules";
import { PAYMENT_DESK_PATH, embeddedHubPath, paymentDeskEmbedUrl } from "../src/lib/paymentdesk/paymentdesk.manifest";
import { WINDOW_MS as SIR_WINDOW, refusedUntil as sirRefusedUntil, slowDownMs as sirSlowDownMs } from "../src/lib/sign-in-rules";
import { adminTabsFor } from "../src/lib/admin-tabs";
import { scrub } from "../src/lib/scrub";
import { xlsxToTable } from "../src/lib/xlsx-read";
import { createPublicKey, generateKeyPairSync, randomBytes } from "node:crypto";
import { SSO_ISSUER, SSO_KID, SsoConfigError, buildClaims, loadSigningKey, signSsoToken, verifySsoToken } from "../src/lib/sso";
import { SSO_ROLES, callbackProblem, slugProblem, ssoTokenRole } from "../src/lib/sso-rules";
import { autoPostHtml, launchHeaders, messageHtml } from "../src/lib/sso-page";
import { appInput } from "../src/lib/validation";
import { safeNext } from "../src/lib/session";
import { isEmailAllowed } from "../src/lib/domains";
import {
  FULL_ACCESS_ROLES, approvalsApps, appForType, canSee, decidesIn, parseRecommendationPath, parseReviewPath, reviewHref, hasFullAccess, isApprovalsUrl, isGroup, isModuleEnabled, isDgOnly, pageHeading, typeHeading, type ApprovalsRole } from "../src/lib/approvals/approvals.manifest";
import * as W from "../src/lib/approvals/watching";
import * as XB from "../src/lib/approvals/expense-branch";
import { activeVersion, budgetBalance, budgetIdOf, compareVersions, comparisonPairs, deleteConfirmed, diffLines, nextBudgetSerial, budgetIdView, budgetRequestNo, requestNoText, cleanVendors, expenseLinesOf, incomeLinesOf, linesTotal, nextRevisionNo, revisionBase, revisionBlocker, revisionRequestNo, versionLabel, waitingRevision } from "../src/lib/approvals/budget";
import { budgetRequestInput, budgetRevisionInput } from "../src/lib/approvals/request-schemas";
import { recommendationScreen, resolveScreen, reviewScreen, screenFor } from "../src/lib/approvals/screens";
import { BUILTIN, FORM_KEYS, checkCustomAnswers, mergeFields, type FormField, type FormFieldRow } from "../src/lib/approvals/form-fields";
import { AMC_PATH, INVENTORY_URL_PATTERN, inventoryRoleFor, isNavGroup, navFor } from "../src/lib/inventory/inventory.manifest";
import { AMC_GROUP_ORDER, AMC_TYPES, AMC_TYPE_LABEL, amcTotals, amountInFy, fyChoices, fyLabel, fyPairLabel, fyStartOf, groupAmc, pickFy } from "../src/lib/inventory/amc-shared";
import { IVR_ADMIN_URL_PATTERN, IVR_NAV, IVR_USER_URL_PATTERN, SECTION_ROLES as IVR_SECTION_ROLES, effectiveRole as ivrEffectiveRole, ivrRolesFor, navFor as ivrNavFor } from "../src/lib/ivr/ivr.manifest";
import { formatPhone as ivrFormatPhone, maskPhone as ivrMaskPhone, normalizePhone as ivrPhone } from "../src/lib/ivr/phone";
import { deriveOutcome as ivrOutcome } from "../src/lib/ivr/outcome";
import { nextStage as ivrNextStage, OPEN_STAGES as IVR_OPEN_STAGES } from "../src/lib/ivr/stage";
import { normalizeCdr as ivrCdr, normalizeLive as ivrLive, normalizeUserAsAgent as ivrSfAgent, normalizeWebhook as ivrWebhook, parseSfTime as ivrSfTime, webhookEvent as ivrEvent } from "../src/lib/ivr/smartflo/normalize";
import { buildAgentCtx as ivrAgentCtx, resolveAgent as ivrResolveAgent } from "../src/lib/ivr/smartflo/agent-match";
import { detectColumns as ivrDetect, sanitizeMapping as ivrSanitize } from "../src/lib/ivr/import/detect";
import { buildAgentIndex as ivrAgentIndex, matchAgent as ivrMatch } from "../src/lib/ivr/import/match";
import { addDays as ivrAddDays, formatDuration as ivrDuration, istDayStart as ivrDayStart, resolveRange as ivrRange, toIstDateString as ivrDateStr } from "../src/lib/ivr/time";
import { qs as ivrQs } from "../src/lib/ivr/lead-params";
import { cx as ivrCx } from "../src/lib/ivr/cx";
import { CABS_ADMIN_URL_PATTERN, CABS_DRIVER_URL_PATTERN, CABS_USER_URL_PATTERN, CAB_NAV, cabRolesFor, navFor as cabNavFor } from "../src/lib/cabs/cabs.manifest";
import { assignInput, costInput, driverInput, fuelInput, invoiceInput, istLocalToDate, locationInput, maintenanceInput, otpInput, rideInput, rupeesToPaise as cabRupees, scheduleProblem, vehicleInput } from "../src/lib/cabs/validation";
import { OTP_MAX_ATTEMPTS, mapsLink, otpExpiry } from "../src/lib/cabs/otp-rules";
import { DRIVER_SESSION_HOURS, LOGIN_MAX_ATTEMPTS, LOGIN_OTP_HOURS, driverLoginInput, loginPhone, pickDriver } from "../src/lib/cabs/driver-login-rules";
import { MCCIA_OFFICES, officeText, officesFor } from "../src/components/cabs/offices";
import { issueInput, poInput, receiveInput, ticketInput, ticketUpdate, requestDecision, requestInput, returnInput, rupeesToPaise, transferInput, vendorInput, amcInput } from "../src/lib/inventory/validation";
import { financialYear, nextPoNo, poPrefix } from "../src/lib/inventory/po-number";
import { MAX_PHOTO_BYTES, checkPhoto, sniffPhoto } from "../src/lib/inventory/photos";
import {
  commentRequired, decisionMode, escalationApprover, MODE_WORDS, formFor, formatRequestNo, planProblemMessage, planSteps, STATUS_LABEL, wrongFormMessage,
  type RuleLike,
} from "../src/lib/approvals/calc";
import { decisionInput, fileUploadStart, hrRequestInput, isAllowedFileName, largeExpenditureInput, mimeFor, safeFileName, smallExpenditureInput } from "../src/lib/approvals/request-schemas";
import {
  financialYearOf, formatDate, formatDateTime, formatINR, fromDateTimeLocal, isFinancialYear, isoToDisplay, parseDisplayDate, parseDisplayDateTime, parseINR,
  recentFinancialYears, todayIST, toDateTimeLocal,
} from "../src/lib/approvals/format";

import { DESIGN_ADMIN_URL_PATTERN, DESIGN_TEAM_URL_PATTERN, designRolesFor, isLead as designIsLead, navFor as designNavFor } from "../src/lib/design/design.manifest";
import {
  baseNumber as designBase, changeCutoff as designCutoff, dueHealth as designDueHealth, formatTicketNumber as designNumber, istMoment as designIst,
  isSlackWebhook as designSlack, figmaEmbedUrl as designFigma, requesterTabOf as designTab, revisionTags as designRevTags,
  stepOf as designStep, versionNumber as designVersion,
} from "../src/lib/design/rules";
import {
  DEFAULT_SCHEDULE as DESIGN_SCHEDULE, earliestDelivery as designEarliest, isWorkingDay as designIsWorking, minDeliveryDate as designMinDelivery, priorityFor as designPriority,
  priorityText as designPriorityText, slaHoursFor as designSla, workingDaysUntil as designDaysUntil, workingDue as designWorkingDue,
} from "../src/lib/design/sla";
import { MAX_FILES as DESIGN_MAX_FILES, RETIRED_TYPE_KEYS as DESIGN_RETIRED, contentOf as designContentOf, languagesOf as designLanguagesOf, SEED_TYPES as DESIGN_SEED, checkRequest as designCheck, cleanLinks as designLinks, ticketTitle as designTitle } from "../src/lib/design/form";
import { itemState as designItemState, itemStates as designItemStates, progressLabel as designProgressLabel, progressOf as designProgress, statusAfterDecision as designAfter } from "../src/lib/design/deliverables";
import { loadTone as designTone, suggestAssignee as designSuggest, workingDays as designDays, workloadGrid as designGrid } from "../src/lib/design/capacity";
import { mimeFor as designMime, safeFileName as designSafeName } from "../src/lib/design/file-types";
import { aiRolesFor, navFor as aiNavFor, canMove as aiCanMove, checkRequest as aiCheck, formatRequestNumber as aiNumber, stepOf as aiStepOf, uploadLimit as aiUploadLimit, AISTUDIO_ADMIN_URL_PATTERN, AISTUDIO_USER_URL_PATTERN } from "../src/lib/aistudio/aistudio.manifest";
import { mimeFor as aiMime, safeFileName as aiSafeName } from "../src/lib/aistudio/file-types";
import { readListQuery as aiReadList, listHref as aiListHref } from "../src/lib/aistudio/list-query";
import { createHash } from "node:crypto";
import { EditorState, Plugin, TextSelection } from "@tiptap/pm/state";
import { history as pmHistory, undo as pmUndo } from "@tiptap/pm/history";
import { joinBackward as pmJoinBackward } from "@tiptap/pm/commands";
import { unzipSync, strFromU8 } from "fflate";
import { DEFAULT_DOMAINS as ERU_DOMAINS, ERU_ADMIN_URL_PATTERN, ERU_USER_URL_PATTERN, can as eruCan, checkProject as eruCheck, cleanDocumentTitle as eruTitle, cleanTags as eruTags, commentRecipients as eruRecipients, eruRolesFor, formatProjectNumber as eruNumber, initials as eruInitials, istMonthStart as eruMonthStart, navFor as eruNavFor } from "../src/lib/eru/eru.manifest";
import { eruSchema, plainContent as eruPlain } from "../src/lib/eru/editor/extensions";
import { collectChanges as eruChanges, decidedDoc as eruDecided, editsCodeBlock as eruEditsCode, SKIP_TRACKING as ERU_SKIP, touchesCodeBlock as eruTouchesCode, trackTransactions as eruTrack } from "../src/lib/eru/editor/track-changes";
import { commentAnchors as eruAnchors } from "../src/lib/eru/editor/comments";
import { exportDocx as eruExport, halfPoints as eruHalfPoints, hexColor as eruHex } from "../src/lib/eru/docx-export";
import { convertedName as eruConvertedName, fileActions as eruFileActions, fileKind as eruFileKind, mimeFor as eruMime, safeFileName as eruSafeName } from "../src/lib/eru/file-types";
import { ConvertError as EruConvertError, parseSlideXml as eruParseSlide, pdfToDoc as eruPdfToDoc, readPdf as eruReadPdf, readPptx as eruReadPptx, slideOrder as eruSlideOrder, slidesToDoc as eruSlidesToDoc, type PdfItem as EruPdfItem } from "../src/lib/eru/convert";
import { addColumnAfter as pmAddColumnAfter, addRowAfter as pmAddRowAfter, deleteRow as pmDeleteRow } from "@tiptap/pm/tables";
import { samplePdf as eruSamplePdf, samplePptx as eruSamplePptx, tableDocx as eruTableDocx } from "./eru-fixtures.mjs";

let ok = 0, bad = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const pass = JSON.stringify(got) === JSON.stringify(want);
  if (pass) ok++; else bad++;
  console.log(pass ? "PASS" : "FAIL", name, pass ? "" : `\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
};

eq("simple rows", parseCsv("a,b\n1,2"), [["a", "b"], ["1", "2"]]);
eq("CRLF line endings", parseCsv("a,b\r\n1,2\r\n"), [["a", "b"], ["1", "2"]]);
eq("quoted comma", parseCsv('n,apps\nAsha,"Tally, CRM"'), [["n", "apps"], ["Asha", "Tally, CRM"]]);
eq("doubled quote", parseCsv('a\n"say ""hi"""'), [["a"], ['say "hi"']]);
eq("newline inside quotes", parseCsv('a,b\n"x\ny",z'), [["a", "b"], ["x\ny", "z"]]);
eq("BOM stripped", parseCsv("﻿email,name\nx,y"), [["email", "name"], ["x", "y"]]);
eq("blank lines dropped", parseCsv("a\n\n\nb\n"), [["a"], ["b"]]);
eq("no trailing newline", parseCsv("a,b\n1,2"), [["a", "b"], ["1", "2"]]);
eq("empty string", parseCsv(""), []);
eq("empty cells kept", parseCsv("a,b,c\n1,,3"), [["a", "b", "c"], ["1", "", "3"]]);
eq("export: '=' cell is prefixed against formula injection", toCsv([["=cmd|' /C calc'!A0"]]), "'=cmd|' /C calc'!A0");
eq("export: '+', '-', '@' cells are prefixed", toCsv([["+1", "-1", "@x"]]), "'+1,'-1,'@x");
eq("export: quotes and commas are escaped", toCsv([['a,"b"']]), '"a,""b"""');
eq("export: null/undefined become empty", toCsv([[null, undefined, 0]]), ",,0");
eq("round trip", parseCsv(toCsv([["a,b", "c\nd", 'e"f']])), [["a,b", "c\nd", 'e"f']]);

process.env.ALLOWED_EMAIL_DOMAIN = "mcciapune.com, @gmail.com";
eq("domain: listed domains allowed (case, spaces, @)", [isEmailAllowed("a@mcciapune.com"), isEmailAllowed("A@GMAIL.COM")], [true, true]);
eq("domain: others refused (lookalike, no domain, no name)", [isEmailAllowed("a@yahoo.com"), isEmailAllowed("a@evilmcciapune.com"), isEmailAllowed("nodomain"), isEmailAllowed("@gmail.com")], [false, false, false, false]);
process.env.ALLOWED_EMAIL_DOMAIN = "";
eq("domain: empty setting allows any domain", isEmailAllowed("a@anything.org"), true);

// Approvals: money is paise, shown with Indian grouping.
eq("money: Indian grouping", formatINR(123456700), "12,34,567.00");
eq("money: crore", formatINR(1000000000), "1,00,00,000.00");
eq("money: zero and single paise", [formatINR(0), formatINR(5), formatINR(99)], ["0.00", "0.05", "0.99"]);
eq("money: negative keeps its sign", formatINR(-50000), "-500.00");
eq("money: rupee symbol on request", formatINR(1000000, { symbol: true }), "₹10,000.00");
eq("money: empty for null/undefined", [formatINR(null), formatINR(undefined)], ["", ""]);
eq("money: parses grouped input", parseINR("12,34,567.00"), 123456700);
eq("money: parses plain, symbol and one decimal", [parseINR("10000"), parseINR("₹ 1,000.5"), parseINR("0")], [1000000, 100050, 0]);
eq("money: rejects junk, a third decimal, negatives and a bare point", [parseINR(""), parseINR("abc"), parseINR("100.555"), parseINR("-5"), parseINR(".5")], [null, null, null, null, null]);
eq("money: format then parse round trip", parseINR(formatINR(98765432)), 98765432);

// Approvals: dates show in IST, the financial year runs April to March in IST.
eq("date: dd-MMM-yyyy", formatDate(new Date("2026-10-13T00:00:00Z")), "13-Oct-2026");
eq("date: late evening UTC is already tomorrow in IST", formatDate(new Date("2026-03-31T20:00:00Z")), "01-Apr-2026");
eq("date: datetime", formatDateTime(new Date("2026-10-13T08:35:09Z")), "13-Oct-2026 14:05:09");
eq("date: empty for null", [formatDate(null), formatDateTime(undefined)], ["", ""]);
eq("financial year: October is in the year that began in April", financialYearOf(new Date("2026-10-13T00:00:00Z")), "2026-27");
eq("financial year: 31 March IST is still the old year", financialYearOf(new Date("2027-03-31T10:00:00Z")), "2026-27");
eq("financial year: 1 April IST starts the new year even while UTC is 31 March", [financialYearOf(new Date("2027-03-31T20:00:00Z")), financialYearOf(new Date("2026-03-31T19:00:00Z"))], ["2027-28", "2026-27"]);
eq("financial year: validation", [isFinancialYear("2026-27"), isFinancialYear("2026-28"), isFinancialYear("26-27"), isFinancialYear("2099-00")], [true, false, false, true]);
eq("financial year: picker lists next year first", recentFinancialYears(3, new Date("2026-10-13T00:00:00Z")), ["2027-28", "2026-27", "2025-26"]);

// Approvals: dates as typed on the forms.
eq("date input: shows dd-MMM-yyyy", [isoToDisplay("2026-10-14"), isoToDisplay("2026-02-30"), isoToDisplay(""), isoToDisplay(null)], ["14-Oct-2026", "", "", ""]);
eq("date input: reads the shown format and common typed ones", [parseDisplayDate("14-Oct-2026"), parseDisplayDate("14/10/2026"), parseDisplayDate("4-oct-2026"), parseDisplayDate(" 05-12-2026 ")], ["2026-10-14", "2026-10-14", "2026-10-04", "2026-12-05"]);
eq("date input: refuses things that are not dates", [parseDisplayDate("31-Feb-2026"), parseDisplayDate("14-Foo-2026"), parseDisplayDate("2026-10-14"), parseDisplayDate("")], [null, null, null, null]);
eq("datetime input: typed text is Indian time", parseDisplayDateTime("14-Oct-2026 10:33:55")?.toISOString(), "2026-10-14T05:03:55.000Z");
eq("datetime input: seconds optional, bad times refused", [parseDisplayDateTime("14-Oct-2026 10:33")?.toISOString(), parseDisplayDateTime("14-Oct-2026 25:00"), parseDisplayDateTime("14-Oct-2026")], ["2026-10-14T05:03:00.000Z", null, null]);
eq("datetime input: shown text reads back to the same moment", parseDisplayDateTime(formatDateTime(new Date("2026-10-14T05:03:55Z")))?.toISOString(), "2026-10-14T05:03:55.000Z");
eq("datetime picker value round trip, in Indian time", [toDateTimeLocal(new Date("2026-10-14T05:03:55Z")), fromDateTimeLocal("2026-10-14T10:33")?.toISOString(), fromDateTimeLocal("nonsense")], ["2026-10-14T10:33", "2026-10-14T05:03:00.000Z", null]);
eq("today in IST: late evening UTC is already tomorrow", [todayIST(new Date("2026-10-14T20:00:00Z")), todayIST(new Date("2026-10-14T10:00:00Z"))], ["2026-10-15", "2026-10-14"]);

// Approvals: which hub card is the module, and who sees which menu item.
eq("card url: path, full address and trailing slash match", [isApprovalsUrl("/approvals"), isApprovalsUrl("https://hub.mccia.org/approvals"), isApprovalsUrl("https://hub.mccia.org/approvals/")], [true, true, true]);
eq("card url: other paths do not", [isApprovalsUrl("https://x.org/approvals/admin"), isApprovalsUrl("https://x.org/other"), isApprovalsUrl("/approvals-old")], [false, false, false]);
eq("card url: the entry pages of HR Approval and Expenditure Approval match when written without a domain, other approvals pages and other sites do not", [isApprovalsUrl("/approvals/hr/new"), isApprovalsUrl("/approvals/expenses/new"), isApprovalsUrl("https://x.org/approvals/hr/new"), isApprovalsUrl("/approvals/hr/all"), isApprovalsUrl("/approvals/hr/new/x")], [true, true, false, false, false]);
eq("apps: which application raises each kind of request (HR and large expenditure: HR Approval; a small expense: Expenditure)", [appForType("hr"), appForType("expenditure_large"), appForType("expenditure_small")], ["hr", "hr", "exp"]);
eq("menu: a form is for everyone", canSee({ label: "F", href: "/f", form: true }, ["requester"]), true);
eq("menu: any other page without a role list needs full access, which the Director General alone does not have (their menu is the Recommended Queue)", [canSee({ label: "L", href: "/l" }, ["requester"]), ...FULL_ACCESS_ROLES.map((r) => canSee({ label: "L", href: "/l" }, ["requester", r]))], [false, true, false, true, true]);
eq("menu: the DG alone is told apart from a DG who also reviews or oversees", [isDgOnly(["requester", "dg"]), isDgOnly(["requester", "dg", "approver"]), isDgOnly(["requester", "dg", "viewer"]), isDgOnly(["requester", "approver"])], [true, false, false, false]);
eq("menu: reports and budgets are not for the Director General", [canSee({ label: "R", href: "/r", roles: ["viewer", "approvals_admin"] }, ["requester", "dg"]), canSee({ label: "Q", href: "/q", roles: ["dg"] }, ["requester", "dg"])], [false, true]);
eq("menu: a section is kept for everyone (its pages decide what is left in it)", canSee({ label: "S", items: [] }, ["requester"]), true);
eq("menu: admin-only item is hidden from a requester and shown to an admin", [canSee({ label: "A", href: "/a", roles: ["approvals_admin"] }, ["requester"]), canSee({ label: "A", href: "/a", roles: ["approvals_admin"] }, ["requester", "approvals_admin"])], [false, true]);
eq("full access: a plain requester has none, each of the four roles has it", [hasFullAccess(["requester"]), ...FULL_ACCESS_ROLES.map((r) => hasFullAccess(["requester", r]))], [false, true, true, true, true]);
const pagesOf = (roles: ApprovalsRole[], app: "hr" | "exp") =>
  approvalsApps.find((a) => a.key === app)!.nav.flatMap((e) => (isGroup(e) ? e.items : [e])).filter((i) => canSee(i, roles)).map((i) => i.label);
eq("a plain requester sees the forms and their own Approved Forms: HR, Expenditure, Budget Approval and Approved Forms in HR Approval, Expenses in Expenditure", [pagesOf(["requester"], "hr"), pagesOf(["requester"], "exp")], [["HR", "Expenditure", "Budget Approval", "Approved Forms"], ["Expenses"]]);
eq("menu: the budget lists (All, Approved, Pending, Rejected Budgets) are for full access, not a plain requester", [pagesOf(["requester"], "hr").some((l) => /Budgets$/.test(l)), ["All Budgets", "Approved Budgets", "Pending Budgets", "Rejected Budgets"].every((l) => pagesOf(["requester", "viewer"], "hr").includes(l))], [false, true]);
eq("menu: in Expenditure an approver is offered 'Waiting for Me', an oversight role 'All Pending', and nobody gets the old 'Pending' that showed everything to everyone", [pagesOf(["requester", "approver"], "exp").includes("Waiting for Me"), pagesOf(["requester", "approver"], "exp").includes("All Pending"), pagesOf(["requester", "viewer"], "exp").includes("All Pending"), pagesOf(["requester", "viewer"], "exp").includes("Waiting for Me"), pagesOf(["requester", "approvals_admin"], "exp").includes("Pending")], [true, false, true, false, false]);
eq("screens: 'expenses/pending' is each approver's own list (only what waits for them, decided in place) and 'expenses/waiting' is the list of every pending small expense", [screenFor(["expenses", "pending"])?.waitingForMe, screenFor(["expenses", "pending"])?.quickDecide, screenFor(["expenses", "waiting"])?.waitingForMe, screenFor(["expenses", "waiting"])?.statuses, screenFor(["expenses", "waiting"])?.types], [true, true, undefined, ["pending"], ["expenditure_small"]]);
eq("full access still has the forms, and more", [FULL_ACCESS_ROLES.every((r) => pagesOf(["requester", r], "hr").includes("HR") && pagesOf(["requester", r], "exp").includes("Expenses")), pagesOf(["requester", "viewer"], "hr").length > 2], [true, true]);

// Approvals: the HR and Expenditure places under Approval System, each with Pending, Approved and Rejected.
eq("review: the path names a place and a list, and nothing else is one", [parseReviewPath(["review", "hr", "pending"]), parseReviewPath(["review", "expenditure", "rejected"]), parseReviewPath(["review", "hr"]), parseReviewPath(["review", "events", "pending"]), parseReviewPath(["review", "hr", "pending", "x"]), parseReviewPath(["hr", "pending"])], [{ key: "hr", tab: "pending" }, { key: "expenditure", tab: "rejected" }, null, null, null, null]);
eq("review: for an approver, Pending is what waits for them, with Approve and Reject on each row", [reviewScreen("hr", "pending", true).waitingForMe, reviewScreen("hr", "pending", true).quickDecide, reviewScreen("hr", "pending", true).types, reviewScreen("expenditure", "pending", true).types], [true, true, ["hr"], ["expenditure_large", "expenditure_small"]]);
eq("review: for an approver, Approved and Rejected are what they approved and what they rejected", [reviewScreen("hr", "approved", true).approvedByMe, reviewScreen("hr", "rejected", true).rejectedByMe, reviewScreen("hr", "approved", true).statuses], [true, true, undefined]);
eq("review: for someone who only oversees, the three lists are every request of that kind by its status, with no buttons", [reviewScreen("expenditure", "pending", false).statuses, reviewScreen("expenditure", "approved", false).statuses, reviewScreen("expenditure", "rejected", false).statuses, reviewScreen("expenditure", "pending", false).quickDecide ?? false, reviewScreen("expenditure", "pending", false).waitingForMe ?? false], [["pending"], ["approved"], ["rejected"], false, false]);
eq("review: a path resolves to its list, and the fixed lists still resolve", [resolveScreen(["review", "hr", "approved"], true)?.title, resolveScreen(["inbox"], true)?.title, resolveScreen(["review", "nope", "approved"], true)], ["Approved", "Recommended Queue", undefined]);

eq("review: the Director General's Recommended place has a tab each for HR and Expenditure, and nothing else is one", [parseRecommendationPath(["review", "recommendation", "hr"]), parseRecommendationPath(["review", "recommendation", "expenditure"]), parseRecommendationPath(["review", "recommendation"]), parseRecommendationPath(["review", "recommendation", "events"]), parseRecommendationPath(["review", "hr", "pending"])], ["hr", "expenditure", null, null, null]);
eq("review: what was recommended to the DG is everything that reached their step, with the buttons on what waits", [recommendationScreen("hr").reachedMe, recommendationScreen("hr").quickDecide, recommendationScreen("hr").statuses, recommendationScreen("hr").types, recommendationScreen("expenditure").types, resolveScreen(["review", "recommendation", "expenditure"], true)?.reachedMe], [true, true, undefined, ["hr"], ["expenditure_large", "expenditure_small"], true]);
eq("review: where each place opens", [reviewHref("hr"), reviewHref("expenditure"), reviewHref("recommendation")], ["/approvals/review/hr/pending", "/approvals/review/expenditure/pending", "/approvals/review/recommendation/hr"]);
// Approvals: Budget, the third place, decided by whoever the requester picked, and never recommended on to the DG.
eq("review: Budget is a place with Pending, Approved and Rejected; the DG's Recommended tabs stay HR and Expenditure", [parseReviewPath(["review", "budget", "pending"]), parseRecommendationPath(["review", "recommendation", "budget"]), reviewScreen("budget", "pending", true).types, reviewScreen("budget", "pending", true).quickDecide, reviewScreen("budget", "pending", true).categories], [{ key: "budget", tab: "pending" }, null, ["budget"], true, "none"]);
eq("review: anyone in the hub works Budget as their own queue (they may be picked); someone who only oversees sees every budget by status", [decidesIn("budget", ["requester"]), decidesIn("budget", ["requester", "viewer"]), decidesIn("budget", ["requester", "approvals_admin", "viewer"]), decidesIn("budget", ["requester", "dg"]), decidesIn("hr", ["requester"]), decidesIn("hr", ["requester", "approver"])], [true, false, false, true, false, true]);
eq("budget: a budget belongs to HR Approval, and its lists resolve (with no category filter)", [appForType("budget"), screenFor(["budget", "all"])?.types, screenFor(["budget", "pending"])?.statuses, screenFor(["budget", "all"])?.categories], ["hr", ["budget"], ["pending"], "none"]);

// Approvals: the Budget form's money and its revisions.
const L = (name: string, amountPaise: number) => ({ name, amountPaise });
eq("budget: totals add the rows; more income is a surplus, more expense a deficit (by how much), the same is balanced ₹0", [linesTotal([L("Sponsor", 500000), L("Stalls", 250000)]), linesTotal([]), budgetBalance(750000, 500000), budgetBalance(300000, 500000), budgetBalance(400000, 400000)], [750000, 0, { kind: "surplus", amountPaise: 250000 }, { kind: "deficit", amountPaise: 200000 }, { kind: "balanced", amountPaise: 0 }]);
eq("budget: an older budget's four fixed income lines read back as rows (empty ones left out); new budgets keep their own rows; no expenses on old ones", [incomeLinesOf({ income: { sponsorshipPaise: 500000, stallPaise: null, participantsPaise: 250000, otherPaise: 0 } }), incomeLinesOf({ incomeLines: [L("Grant", 100)], income: { sponsorshipPaise: 9, stallPaise: null, participantsPaise: null, otherPaise: null } }), expenseLinesOf({}), incomeLinesOf({})], [[L("Sponsorship income", 500000), L("Participants income", 250000), L("Other income", 0)], [L("Grant", 100)], [], []]);
eq("headings: each page names its kind (HR, Expenditure, Budget), personal lists their own name over Approval System, mixed and set-up pages Approval System; a request's own page heads itself", [
  "/approvals/hr/new", "/approvals/hr/all", "/approvals/expenditures/new", "/approvals/expenses/approved", "/approvals/budget/new", "/approvals/budget/all",
  "/approvals/review/hr/pending", "/approvals/review/expenditure/approved", "/approvals/review/budget/rejected",
  "/approvals/my-requests", "/approvals/my/approved", "/approvals/decided/approved", "/approvals/my-pending-approvals", "/approvals/my-approvals", "/approvals/watching/all",
  "/approvals/timeline", "/approvals/inbox", "/approvals/admin/settings", "/approvals/requests/11111111-1111-4111-8111-111111111111", "/approvals/requests/x/edit", "/approvals/requests/x/revise",
].map((p) => { const h = pageHeading(p); return h ? `${h.title}${h.subtitle ? ` / ${h.subtitle}` : ""}` : null; }), [
  "HR Approval", "HR Approval", "Expenditure Approval", "Expenditure Approval", "Budget Approval", "Budget Approval",
  "HR Approval", "Expenditure Approval", "Budget Approval",
  "My Submitted Requests / Approval System", "My Approved Requests / Approval System", "My Approved Requests / Approval System", "Pending My Approval / Approval System", "My Approval History / Approval System", "All Approvals / Approval System",
  "Approval System", "Approval System", "Approval System", null, null, "Revise Budget",
]);
eq("headings: a request's kind", (["hr", "expenditure_large", "expenditure_small", "budget"] as const).map(typeHeading), ["HR Approval", "Expenditure Approval", "Expenditure Approval", "Budget Approval"]);
{
  eq("watchers: each form covers its request types (Expenditure both expense forms, Budget its budgets and revisions)",
    [W.typesOfForm("hr"), W.typesOfForm("expenditure"), W.typesOfForm("budget"), W.formOfType("expenditure_small"), W.formOfType("expenditure_large"), W.formOfType("hr"), W.formOfType("budget")],
    [["hr"], ["expenditure_large", "expenditure_small"], ["budget"], "expenditure", "expenditure", "hr", "budget"]);
  const HR = { form: "hr", categoryId: null } as const, BUD = { form: "budget", categoryId: null } as const;
  const EXP_ALL = { form: "expenditure", categoryId: null } as const, EXP_ADMIN = { form: "expenditure", categoryId: "cat-admin" } as const, EXP_EVENT = { form: "expenditure", categoryId: "cat-event" } as const;
  eq("watchers: a watcher sees only what their rules match: HR and Budget all of them; Expenditure all, or only the categories named", [
    W.rulesMatch([HR], "hr", null), W.rulesMatch([HR], "budget", null), W.rulesMatch([BUD], "budget", null),
    W.rulesMatch([EXP_ALL], "expenditure_small", "cat-x"), W.rulesMatch([EXP_ALL], "expenditure_large", null),
    W.rulesMatch([EXP_ADMIN, EXP_EVENT], "expenditure_large", "cat-event"), W.rulesMatch([EXP_ADMIN, EXP_EVENT], "expenditure_small", "cat-admin"),
    W.rulesMatch([EXP_ADMIN], "expenditure_large", "cat-other"), W.rulesMatch([EXP_ADMIN], "expenditure_large", null), W.rulesMatch([EXP_ADMIN], "hr", null), W.rulesMatch([], "hr", null),
  ], [true, false, true, true, true, true, true, false, false, false, false]);
  const RAJ = { form: null, categoryId: null, watchedUserId: "u-raj" } as const;
  eq("watchers: a user rule matches every type from that person, and only from them", [
    W.rulesMatch([RAJ], "hr", null, "u-raj"), W.rulesMatch([RAJ], "budget", null, "u-raj"), W.rulesMatch([RAJ], "expenditure_small", "cat-x", "u-raj"),
    W.rulesMatch([RAJ], "hr", null, "u-other"), W.rulesMatch([RAJ], "hr", null), W.rulesMatch([RAJ, EXP_ADMIN], "expenditure_large", "cat-admin", "u-other"),
    W.isUserRule(RAJ), W.isUserRule(HR),
  ], [true, true, true, false, false, true, true, false]);
  eq("watchers: only Expenditure rules have categories", W.WATCH_FORMS.map(W.formHasCategories), [false, true, false]);
  eq("watchers: a new request tells each watcher once, never the person who raised it nor the approver already told", [
    W.watcherRecipients(["a", "b", "a", "r", "x"], "r", ["x"]), W.watcherRecipients([], "r", ["x"]), W.watcherRecipients(["x"], "r", ["x"]),
  ], [["a", "b"], [], []]);
  eq("watchers: the notice names the person and the form", [W.watcherNoticeTitle("Asha Rao", "expenditure_large"), W.watcherNoticeTitle("Asha Rao", "hr"), W.watcherNoticeTitle("Asha Rao", "budget")],
    ["Asha Rao submitted a new Expenditure request", "Asha Rao submitted a new HR request", "Asha Rao submitted a new Budget request"]);
  eq("watchers: All Approvals is one list", [W.isWatchingPath(["watching", "all"]), W.isWatchingPath(["watching", "hr"]), W.isWatchingPath(["watching"]), W.WATCHING_HREF], [true, false, false, "/approvals/watching/all"]);
}
eq("expense branch: asked only for Administrative Expenses (any case or spacing)", [
  XB.needsBranch("Administrative Expenses"), XB.needsBranch("  administrative   EXPENSES "), XB.needsBranch("Event Expenses"), XB.needsBranch("Administrative"), XB.needsBranch(""), XB.needsBranch(null),
], [true, true, false, false, false, false]);
eq("expense branch: kept with the answers by name and id, and split back out of them", [
  XB.branchAnswer({ id: "b1", name: "Pune" }),
  XB.splitBranch([{ key: "c_1a2b3c4d", label: "PO", value: "42" }, XB.branchAnswer({ id: "b1", name: "Pune" })]),
  XB.splitBranch([{ key: "c_1a2b3c4d", label: "PO", value: "42" }]), XB.splitBranch(null),
], [
  { key: "branch", label: "Branch", value: "Pune", ref: "b1" },
  { branch: { id: "b1", name: "Pune" }, rest: [{ key: "c_1a2b3c4d", label: "PO", value: "42" }] },
  { branch: null, rest: [{ key: "c_1a2b3c4d", label: "PO", value: "42" }] }, { branch: null, rest: [] },
]);
eq("expense branch: All Approvals shows the Branch column and filter", [resolveScreen(["watching", "all"], false)?.branch], [true]);
eq("budget: versions read Original, Rev 1, Rev 2; a revision's number is the original's with -R1, -R2", [versionLabel(null), versionLabel(0), versionLabel(1), versionLabel(2), revisionRequestNo("BUD-2026-27-0004", 2)], ["Original", "Original", "Rev 1", "Rev 2", "BUD-2026-27-0004-R2"]);
eq("budget: a budget's ID is BUD-<short year>-<number>, counted per year; a revision adds -R1, -R2; it can never look like an HR or expenditure number", [budgetRequestNo("2026-27", 1), budgetRequestNo("2026-27", 42), budgetRequestNo("2027-28", 1), budgetRequestNo("2099-00", 7), revisionRequestNo(budgetRequestNo("2026-27", 1), 2), /^(HR|EXP|EXB)-/.test(budgetRequestNo("2026-27", 1))], ["BUD-2627-0001", "BUD-2627-0042", "BUD-2728-0001", "BUD-9900-0007", "BUD-2627-0001-R2", false]);
eq("budget: the ID shown: one Budget ID for every version once the budget has it (never with -R1/-R2); Pending approval while none; Not assigned after a rejection or withdrawal", [
  budgetIdView({ requestNo: "BUD-2627-0001", status: "approved" }), budgetIdView({ requestNo: null, status: "pending" }), budgetIdView({ requestNo: "BUD-2627-0001-R2", status: "pending" }),
  budgetIdView({ requestNo: null, status: "rejected" }), budgetIdView({ requestNo: null, status: "withdrawn" }), budgetIdView({ requestNo: "BUD-2627-0001-R1", status: "approved" }),
  budgetIdOf("BUD-2627-0001-R12"), budgetIdOf("BUD-2627-0001"),
], [{ text: "BUD-2627-0001", kind: "assigned" }, { text: "Pending approval", kind: "pending" }, { text: "BUD-2627-0001", kind: "assigned" }, { text: "Not assigned", kind: "none" }, { text: "Not assigned", kind: "none" }, { text: "BUD-2627-0001", kind: "assigned" },
  "BUD-2627-0001", "BUD-2627-0001"]);
eq("budget: lists show a budget's ID that way, and any other request's number as it is", [requestNoText({ type: "budget", requestNo: null, status: "pending" }), requestNoText({ type: "hr", requestNo: "HR-2026-27-0001", status: "pending" }), requestNoText({ type: "hr", requestNo: null, status: "pending" })], ["Pending approval", "HR-2026-27-0001", "—"]);
eq("budget: vendors are trimmed and blank ones dropped", cleanVendors(["  Sai Caterers ", "", "   ", "Pune Sound"]), ["Sai Caterers", "Pune Sound"]);
{
  const v = (id: string, revisionNo: number | null, status: "pending" | "approved" | "rejected" | "withdrawn" | "draft") => ({ id, revisionNo, status });
  eq("budget: the budget in force is the latest approved version; a rejected or pending revision leaves the one before in force; none while nothing is approved", [
    activeVersion([v("o", null, "approved")])?.id, activeVersion([v("o", null, "approved"), v("r1", 1, "approved"), v("r2", 2, "pending")])?.id,
    activeVersion([v("o", null, "approved"), v("r1", 1, "rejected")])?.id, activeVersion([v("o", null, "approved"), v("r1", 1, "approved"), v("r2", 2, "rejected"), v("r3", 3, "approved")])?.id,
    activeVersion([v("o", null, "pending")]),
  ], ["o", "r1", "o", "r3", null]);
  const orig = (status: "pending" | "approved" | "rejected") => ({ status, requesterUserId: "me" });
  eq("budget: only the person who raised it can revise it, at any stage (waiting, approved, rejected, with a revision waiting)", [
    revisionBlocker(orig("approved"), [v("o", null, "approved")], "me"), revisionBlocker(orig("approved"), [v("o", null, "approved")], "someone-else")?.slice(0, 8),
    revisionBlocker(orig("pending"), [v("o", null, "pending")], "me"), revisionBlocker(orig("rejected"), [v("o", null, "rejected")], "me"),
    revisionBlocker(orig("approved"), [v("o", null, "approved"), v("r1", 1, "pending")], "me"),
    revisionBlocker(orig("approved"), [v("o", null, "approved"), v("r1", 1, "rejected"), v("r2", 2, "approved"), v("r3", 3, "withdrawn")], "me"),
  ], [null, "Only the", null, null, null, null]);
  eq("budget: a new revision replaces the one waiting (never the original); it starts from the latest version still standing", [
    waitingRevision([v("o", null, "pending")]), waitingRevision([v("o", null, "pending"), v("r1", 1, "rejected"), v("r2", 2, "pending")])?.id,
    revisionBase([v("o", null, "pending")])?.id, revisionBase([v("o", null, "approved"), v("r1", 1, "pending")])?.id,
    revisionBase([v("o", null, "approved"), v("r1", 1, "rejected")])?.id, revisionBase([v("o", null, "rejected"), v("r1", 1, "withdrawn")])?.id,
  ], [null, "r2", "o", "r1", "o", "r1"]);
  {
    const L = (name: string, amountPaise: number) => ({ name, amountPaise });
    eq("budget compare: rows matched by name (any capitals or spacing): added, removed, changed, the same", diffLines(
      [L("Stall income", 2000000), L("Transport", 500000), L("Venue", 100)],
      [L("Sponsorship", 5000000), L(" stall  INCOME ", 3000000), L("Venue", 100)],
    ).map((c) => `${c.kind}:${c.name}:${c.beforePaise}:${c.afterPaise}`), ["added:Sponsorship:null:5000000", "changed: stall  INCOME :2000000:3000000", "unchanged:Venue:100:100", "removed:Transport:500000:null"]);
    const cmp = compareVersions(
      { incomeLines: [L("A", 1000)], expenseLines: [L("X", 2000)], vendorLines: [], amountPaise: 2000 },
      { incomeLines: [L("A", 1000)], expenseLines: [L("X", 2000), L("Y", 1500)], vendorLines: [L("V", 500)], amountPaise: 3500 },
    );
    eq("budget compare: the total's change, and the Surplus/Deficit before and after (vendors count as going out)", [cmp.total, cmp.balance.before, cmp.balance.after],
      [{ beforePaise: 2000, afterPaise: 3500, changePaise: 1500 }, { kind: "deficit", amountPaise: 1000 }, { kind: "deficit", amountPaise: 3000 }]);
    eq("budget compare: the comparisons offered: each revision with the one before, and from Rev 2 the original too; none without a revision",
      [comparisonPairs(1), comparisonPairs(2), comparisonPairs(4)], [[], [[0, 1]], [[0, 1], [1, 2], [0, 2], [2, 3], [0, 3]]]);
  }
  eq("budget delete: the next ID is one more than the highest given or retired in the year (deleted IDs are never reused); other years and old formats are ignored", [
    nextBudgetSerial("2026-27", [], []), nextBudgetSerial("2026-27", ["BUD-2627-0002"], ["BUD-2627-0001"]), nextBudgetSerial("2026-27", ["BUD-2627-0001"], ["BUD-2627-0002"]),
    nextBudgetSerial("2026-27", ["BUD-2728-0009", "BUD-2026-27-0007", null, "BUD-2627-0003-R1"], []),
  ], [1, 3, 3, 4]);
  eq("budget delete: confirmed only by the exact Budget ID (or the event name when it has none)", [
    deleteConfirmed("BUD-2627-0002", "BUD-2627-0002", "Summit"), deleteConfirmed(" BUD-2627-0002 ", "BUD-2627-0002", "Summit"), deleteConfirmed("bud-2627-0002", "BUD-2627-0002", "Summit"),
    deleteConfirmed("BUD-2627-0001", "BUD-2627-0002", "Summit"), deleteConfirmed("Summit", null, "Summit"), deleteConfirmed("", null, "Summit"),
  ], [true, true, false, false, true, false]);
  eq("budget: the next revision is one more than the highest so far", [nextRevisionNo([v("o", null, "approved")]), nextRevisionNo([v("o", null, "approved"), v("r1", 1, "rejected"), v("r2", 2, "approved")])], [1, 3]);
}
{
  const ok = { eventName: " Annual Summit ", description: "Two days", departmentId: "11111111-1111-4111-8111-111111111111", financialYear: "2026-27", incomeLines: [{ name: " Sponsorship ", amountPaise: 500000 }], expenseLines: [{ name: "Venue", amountPaise: 0 }], vendors: [" A ", ""], budgetPaise: 1000000, approverUserId: "22222222-2222-4222-8222-222222222222" };
  const parsed = budgetRequestInput.safeParse(ok);
  eq("budget form: names trimmed (event and rows), a zero expense allowed, blank vendors dropped", parsed.success ? [parsed.data.eventName, parsed.data.incomeLines, parsed.data.expenseLines, parsed.data.vendors] : parsed.error.issues, ["Annual Summit", [{ name: "Sponsorship", amountPaise: 500000 }], [{ name: "Venue", amountPaise: 0 }], ["A"]]);
  const bad = (patch: object) => budgetRequestInput.safeParse({ ...ok, ...patch }).success;
  eq("budget form: event, description, department, year, budget and approver are required; a year like 2026-28, a negative amount and a row with no name are refused; no rows at all is fine", [bad({ eventName: " " }), bad({ description: "" }), bad({ departmentId: "x" }), bad({ financialYear: "2026-28" }), bad({ budgetPaise: 0 }), bad({ approverUserId: "" }), bad({ incomeLines: [{ name: "Stalls", amountPaise: -1 }] }), bad({ expenseLines: [{ name: " ", amountPaise: 100 }] }), bad({ incomeLines: [], expenseLines: [], vendors: [] })], [false, false, false, false, false, false, false, false, true]);
  eq("budget revision: the new amount and a reason are required; the rows and vendors may be left empty", [budgetRevisionInput.safeParse({ budgetPaise: 1500000, reason: "Venue cost increased", approverUserId: ok.approverUserId }).success, budgetRevisionInput.safeParse({ budgetPaise: 1500000, reason: " ", approverUserId: ok.approverUserId }).success], [true, false]);
}

// Approvals: the form layout the Support Admin sets (names, order, hidden fields, extra fields) and the answers to the extra fields.
const row = (o: Partial<FormFieldRow> & { key: string }): FormFieldRow => ({ form: "hr", label: o.key, builtin: true, kind: "text", required: false, hidden: false, sortOrder: 0, options: [], ...o });
eq("form fields: with nothing set, every form has its own fields in the default order, none hidden", FORM_KEYS.map((f) => [mergeFields(f, []).map((x) => x.key).join(), mergeFields(f, []).some((x) => x.hidden)]), FORM_KEYS.map((f) => [BUILTIN[f].map((d) => d.key).join(), false]));
const hrSet = mergeFields("hr", [
  row({ key: "name", label: "Full name", sortOrder: 10 }), row({ key: "description", label: "Details", sortOrder: 15 }), row({ key: "email", label: "Email", sortOrder: 20, hidden: true }),
  row({ key: "category", sortOrder: 30, hidden: true }), row({ key: "c_aaaa1111", label: "Employee code", builtin: false, kind: "text", required: true, sortOrder: 1000 }),
  row({ key: "c_bbbb2222", label: "Grade", builtin: false, kind: "select", options: ["A", "B"], sortOrder: 1010, hidden: true }),
]);
eq("form fields: a built-in field can be renamed and moved, and an optional one hidden", [hrSet.slice(0, 3).map((f) => f.label), hrSet.find((f) => f.key === "email")?.hidden], [["Full name", "Details", "Email"], true]);
eq("form fields: a field the request cannot do without is never hidden, whatever is stored", hrSet.find((f) => f.key === "category")?.hidden, false);
eq("form fields: the extra fields come with their kind, whether they are required, their choices and their place", hrSet.filter((f) => !f.builtin).map((f) => [f.key, f.label, f.kind, f.required, f.options.join("|"), f.hidden]), [["c_aaaa1111", "Employee code", "text", true, "", false], ["c_bbbb2222", "Grade", "select", false, "A|B", true]]);
const answers = (given: Record<string, string>, fields: FormField[] = hrSet) => checkCustomAnswers(fields, given);
eq("form fields: a required extra field must be answered", [answers({}), answers({ c_aaaa1111: "   " })], [{ ok: false, error: '"Employee code" is required.' }, { ok: false, error: '"Employee code" is required.' }]);
eq("form fields: an answer is kept with the name the field has now, and a hidden field is not asked", answers({ c_aaaa1111: " E-42 ", c_bbbb2222: "Z" }), { ok: true, values: [{ key: "c_aaaa1111", label: "Employee code", value: "E-42" }] });
const kinds = mergeFields("hr", [
  row({ key: "c_n", label: "Count", builtin: false, kind: "number", sortOrder: 1 }), row({ key: "c_d", label: "Due", builtin: false, kind: "date", sortOrder: 2 }),
  row({ key: "c_s", label: "Grade", builtin: false, kind: "select", options: ["A", "B"], sortOrder: 3 }), row({ key: "c_t", label: "Note", builtin: false, kind: "textarea", sortOrder: 4 }),
]);
eq("form fields: a number, a date and a dropdown choice are checked, and a long text is not cut", [
  answers({ c_n: "12.5", c_d: "2026-10-31", c_s: "B", c_t: "x".repeat(4000) }, kinds).ok, answers({ c_n: "twelve" }, kinds).ok, answers({ c_d: "31/10/2026" }, kinds).ok, answers({ c_s: "C" }, kinds).ok, answers({ c_t: "x".repeat(4001) }, kinds).ok,
], [true, false, false, false, false]);

// Approvals: budget maths. Only approved spend counts; pending is shown, never subtracted.

// Approvals: the 10,000 rule. Exactly 10,000 is "large".
eq("threshold: 9,999.99 is small, 10,000.00 is large", [formFor(999_999, 1_000_000), formFor(1_000_000, 1_000_000)], ["small", "large"]);
eq("wrong form: small form with 10,000", wrongFormMessage("small", 1_000_000, 1_000_000), "Amounts of ₹10,000 and above must be submitted through DG Expenditure Approval.");
eq("wrong form: large form with 9,999", wrongFormMessage("large", 999_900, 1_000_000), "Amounts below ₹10,000 must be submitted through the Expenses form.");
eq("wrong form: nothing to say when it fits or is empty", [wrongFormMessage("small", 999_900, 1_000_000), wrongFormMessage("large", 1_000_000, 1_000_000), wrongFormMessage("small", null, 1_000_000)], [null, null, null]);
eq("wrong form: a zero or negative amount says so, instead of passing the form", [wrongFormMessage("small", 0, 1_000_000), wrongFormMessage("large", -500, 1_000_000)], ["Please enter a valid amount greater than ₹0.", "Please enter a valid amount greater than ₹0."]);

// Approvals: who approves. A rule with nobody named is skipped; nobody approves their own request.
const rule = (stepNo: number, label: string, ids: string[], extra: Partial<RuleLike> = {}): RuleLike => ({ stepNo, stepLabel: label, minAmountPaise: 0, maxAmountPaise: null, approverUserIds: ids, active: true, ...extra });
eq("routing: an empty Reviewer step is skipped, so the DG is the only approver", planSteps([rule(1, "Reviewer", []), rule(2, "Director General", ["dg"])], "req", 100),
  { steps: [{ stepNo: 1, stepLabel: "Director General", approverUserId: "dg" }], problem: null });
eq("routing: two named steps run in order and are renumbered", planSteps([rule(2, "Director General", ["dg"]), rule(1, "Reviewer", ["rev"])], "req", 100).steps.map((s) => [s.stepNo, s.approverUserId]), [[1, "rev"], [2, "dg"]]);
eq("routing: nothing named anywhere", planSteps([rule(1, "Reviewer", []), rule(2, "Director General", [])], "req", 100), { steps: [], problem: "no-approver" });
eq("routing: no rules at all", planSteps([], "req", 100).problem, "no-approver");
eq("routing: the requester is never their own approver, the next person named is used", planSteps([rule(1, "Reviewer", ["req", "other"])], "req", 100).steps[0].approverUserId, "other");
eq("routing: a step only the requester could do is dropped, the rest stay", planSteps([rule(1, "Reviewer", ["req"]), rule(2, "Director General", ["dg"])], "req", 100).steps.map((s) => s.approverUserId), ["dg"]);
eq("routing: the requester being the only approver cannot be routed", planSteps([rule(1, "Director General", ["req"])], "req", 100), { steps: [], problem: "only-self" });
eq("routing: inactive rules are ignored", planSteps([rule(1, "Reviewer", ["a"], { active: false })], "req", 100).problem, "no-approver");
eq("routing: amount bands, min inclusive and max exclusive", [
  planSteps([rule(1, "Small", ["a"], { maxAmountPaise: 1_000_000 })], "r", 999_999).problem,
  planSteps([rule(1, "Small", ["a"], { maxAmountPaise: 1_000_000 })], "r", 1_000_000).problem,
  planSteps([rule(1, "Large", ["a"], { minAmountPaise: 1_000_000 })], "r", 1_000_000).problem,
], [null, "no-approver", null]);

// Approvals: when the first approver raises a request himself, the Director General decides it; the same person never holds two steps.
const dgEsc = { approverUserId: "dg", stepLabel: "Director General" };
eq("routing: the first approver raising a small request goes to the DG, not refused", planSteps([rule(1, "Reviewer", ["shrotri"])], "shrotri", 100, dgEsc),
  { steps: [{ stepNo: 1, stepLabel: "Director General", approverUserId: "dg" }], problem: null });
eq("routing: without a DG to hand it to, the first approver's own small request is still refused", planSteps([rule(1, "Reviewer", ["shrotri"])], "shrotri", 100).problem, "only-self");
eq("routing: the first approver raising a large request has the DG only (step 1 of 1)", planSteps([rule(1, "Reviewer", ["shrotri"]), rule(2, "Director General", ["dg"])], "shrotri", 2_000_000, dgEsc).steps.map((s) => [s.stepNo, s.approverUserId]), [[1, "dg"]]);
eq("routing: the DG being the one who raised it is not handed to themselves, and the reason names it", [planSteps([rule(1, "Reviewer", ["dg"])], "dg", 100, dgEsc).problem, planProblemMessage("requester-is-dg").startsWith("You are the Super Admin and also the requester")], ["requester-is-dg", true]);
eq("routing: a first approver on their own, with a DG who is somebody else named, is handed on; with nobody to hand to it stays only-self", [planSteps([rule(1, "Reviewer", ["shrotri"])], "shrotri", 100, dgEsc).problem, planSteps([rule(1, "Reviewer", ["shrotri"])], "shrotri", 100).problem], [null, "only-self"]);
eq("routing: nobody named still says so, the DG is not invented", planSteps([rule(1, "Reviewer", [])], "shrotri", 100, dgEsc).problem, "no-approver");
eq("routing: the same person on two steps is refused", planSteps([rule(1, "Reviewer", ["a"]), rule(2, "Director General", ["a"])], "req", 100).problem, "same-approver");
eq("routing: two different people on two steps are fine", planSteps([rule(1, "Reviewer", ["a"]), rule(2, "Director General", ["b"])], "req", 100).problem, null);
const typed = (requestType: string, r: RuleLike) => ({ ...r, requestType });
eq("escalation: the DG is the last staffed step of the large expenditure rules", escalationApprover([typed("hr", rule(2, "Director General", ["hrdg"])), typed("expenditure_large", rule(1, "Reviewer", ["shrotri"])), typed("expenditure_large", rule(2, "Director General", ["dg"]))]), { approverUserId: "dg", stepLabel: "Director General" });
eq("escalation: with no large expenditure DG the HR one is used, and with none at all there is none", [escalationApprover([typed("hr", rule(2, "Director General", ["hrdg"]))])?.approverUserId, escalationApprover([typed("expenditure_large", rule(1, "Reviewer", ["a"]))])], ["hrdg", null]);

// Approvals: decisions, utilisation, numbers.
eq("comment: needed to reject and to return, never to approve", [commentRequired("reject"), commentRequired("return"), commentRequired("approve")], [true, true, false]);
eq("status: a returned request has a label", STATUS_LABEL.returned, "Returned");
eq("decisions: a step before the last recommends to the next approver, the last of several decides finally, a lone step just approves", [decisionMode(1, 2), decisionMode(2, 2), decisionMode(1, 1), decisionMode(1, 3), decisionMode(3, 3)], ["recommend", "final", "single", "recommend", "final"]);
eq("decisions: the buttons say what they do", [MODE_WORDS.recommend.approve, MODE_WORDS.final.approve, MODE_WORDS.final.reject, MODE_WORDS.single.approve, MODE_WORDS.single.reject], ["Recommend to DG", "Final approve", "Final reject", "Approve", "Reject"]);
eq("request number", [formatRequestNo("HR", "2026-27", 1), formatRequestNo("EXB", "2026-27", 123), formatRequestNo("EXP", "2027-28", 12345)], ["HR-2026-27-0001", "EXB-2026-27-0123", "EXP-2027-28-12345"]);

// Approvals: file rules.
eq("files: allowed and refused extensions", ["a.PDF", "b.jpeg", "c.docx", "d.xlsx", "e.exe", "f", "g.pdf.exe", "h.html"].map(isAllowedFileName), [true, true, true, true, false, false, false, false]);
eq("files: type comes from the extension", [mimeFor("a.pdf"), mimeFor("b.PNG"), mimeFor("c.exe")], ["application/pdf", "image/png", "application/octet-stream"]);
eq("files: names lose path and header characters", safeFileName('..\\x/"evil"\n.pdf'), "..xevil.pdf");
eq("files: size limit and extension are checked on upload start", [fileUploadStart.safeParse({ fileName: "a.pdf", size: 10 * 1024 * 1024 }).success, fileUploadStart.safeParse({ fileName: "a.pdf", size: 10 * 1024 * 1024 + 1 }).success, fileUploadStart.safeParse({ fileName: "a.exe", size: 5 }).success, fileUploadStart.safeParse({ fileName: "a.pdf", size: 0 }).success], [true, false, false, false]);

// Approvals: what each form accepts.
const uid = "6f9619ff-8b86-4011-b42d-00c04fc964ff";
const hrOk = { firstName: " Asha ", lastName: "Patil", hrCategoryId: uid };
eq("hr form: minimum fields pass and are trimmed", (() => { const r = hrRequestInput.safeParse(hrOk); return r.success ? [r.data.firstName, r.data.email, r.data.amountPaise, r.data.description] : r.error.issues[0].message; })(), ["Asha", null, null, null]);
eq("hr form: name and category are required, email must be valid, amount must be positive", [hrRequestInput.safeParse({ ...hrOk, firstName: " " }).success, hrRequestInput.safeParse({ ...hrOk, hrCategoryId: "x" }).success, hrRequestInput.safeParse({ ...hrOk, email: "nope" }).success, hrRequestInput.safeParse({ ...hrOk, amountPaise: 0 }).success, hrRequestInput.safeParse({ ...hrOk, amountPaise: 12.5 }).success], [false, false, false, false, false]);
eq("hr form: a blank email is fine", hrRequestInput.safeParse({ ...hrOk, email: "" }).success, true);
// One expense form for every amount: from the threshold up the same fields are asked (vendor name and email included).
const lg = { employeeUserId: uid, categoryId: uid, branchId: uid, amountPaise: 1_500_000, budgetAllocatedPaise: 5_000_000, budgetUsedPaise: 0, email: "a@b.org", vendorName: "Vendor" };
eq("large form: minimum fields pass, amount is required", [largeExpenditureInput.safeParse(lg).success, largeExpenditureInput.safeParse({ ...lg, amountPaise: undefined }).success], [true, false]);
eq("large form: the same fields as below the threshold (vendor name and email required, expense fields kept)", [
  largeExpenditureInput.safeParse({ ...lg, vendorName: "" }).success, largeExpenditureInput.safeParse({ ...lg, email: "" }).success,
  largeExpenditureInput.safeParse({ ...lg, expenseDate: "2026-01-05", taxInvoiceDate: "2026-01-04" }).data?.expenseDate,
], [false, false, "2026-01-05"]);
const sm = { ...lg, amountPaise: 500_000, email: "a@b.org", vendorName: "Vendor" };
eq("small form: vendor name and email are required", [smallExpenditureInput.safeParse(sm).success, smallExpenditureInput.safeParse({ ...sm, vendorName: "" }).success, smallExpenditureInput.safeParse({ ...sm, email: "" }).success], [true, false, false]);
eq("dates: the request date cannot be in the future, an ordinary past one is fine", [
  largeExpenditureInput.safeParse({ ...lg, requestedAt: new Date(Date.now() + 3 * 86400000).toISOString() }).success,
  largeExpenditureInput.safeParse({ ...lg, requestedAt: new Date(Date.now() - 86400000).toISOString() }).success,
], [false, true]);
eq("decision: only approve or reject", [decisionInput.safeParse({ action: "approve" }).success, decisionInput.safeParse({ action: "maybe" }).success], [true, false]);

// Approvals is on unless it is switched off on purpose.
eq("module setting: unset, empty and true all mean on", [isModuleEnabled(undefined), isModuleEnabled(""), isModuleEnabled("  "), isModuleEnabled("true"), isModuleEnabled("TRUE"), isModuleEnabled("1")], [true, true, true, true, true, true]);
eq("module setting: false, 0, off and no switch it off (any case, spaces ignored)", [isModuleEnabled("false"), isModuleEnabled(" False "), isModuleEnabled("0"), isModuleEnabled("off"), isModuleEnabled("NO")], [false, false, false, false, false]);

// ---------------------------------------------------------------------------------------------------------------------------------
// Users & Access: who may do what (src/lib/rbac.ts is the single source of truth)
const ADMIN: Actor = { id: "a", role: "head_admin", teamId: null };
const TM: Actor = { id: "m", role: "dept_lead", teamId: "t1" };
const TM_NOTEAM: Actor = { id: "m2", role: "dept_lead", teamId: null };
const USER: Actor = { id: "u", role: "member", teamId: "t1" };
const person = (o: Partial<Target> & { id: string }): Target => ({ role: "member", teamId: null, reportingManagerId: null, ...o });
eq("rbac: the super administrator may manage anyone", [canManageAccess(ADMIN, person({ id: "x" })), canManageAccess(ADMIN, person({ id: "y", role: "dept_lead" }))], [true, true]);
eq("rbac: a plain user may manage no one, not even in their own team", [canManageAccess(USER, person({ id: "x", teamId: "t1" })), isStaff(USER)], [false, false]);
eq("rbac: a team manager reaches people in their team and people reporting to them", [
  canManageAccess(TM, person({ id: "x", teamId: "t1" })), canManageAccess(TM, person({ id: "y", reportingManagerId: "m" })),
], [true, true]);
eq("rbac: a team manager does not reach other teams, themselves, other managers or administrators", [
  canManageAccess(TM, person({ id: "x", teamId: "t2" })), canManageAccess(TM, person({ id: "m", teamId: "t1" })),
  canManageAccess(TM, person({ id: "y", teamId: "t1", role: "dept_lead" })), canManageAccess(TM, person({ id: "z", teamId: "t1", role: "head_admin" })),
], [false, false, false, false]);
eq("rbac: a team manager with no team reaches only their direct reports (a missing team never matches everyone)", [
  canManageAccess(TM_NOTEAM, person({ id: "x", teamId: null })), canManageAccess(TM_NOTEAM, person({ id: "y", reportingManagerId: "m2" })),
], [false, true]);
eq("rbac: viewing a profile is managing, plus your own", [canViewPerson(USER, person({ id: "u" })), canViewPerson(USER, person({ id: "x" })), canViewPerson(TM, person({ id: "x", teamId: "t1" }))], [true, false, true]);
eq("rbac: only the super administrator changes roles, never their own and never a head admin's", [
  canChangeRole(ADMIN, { id: "x", role: "member" }), canChangeRole(ADMIN, { id: "a", role: "head_admin" }), canChangeRole(ADMIN, { id: "h", role: "head_admin" }), canChangeRole(TM, { id: "x", role: "member" }),
], [true, false, false, false]);
eq("rbac: only the super administrator deactivates, and not themselves", [canDeactivate(ADMIN, { id: "x", role: "member" }), canDeactivate(ADMIN, { id: "a", role: "head_admin" }), canDeactivate(TM, { id: "x", role: "member" })], [true, false, false]);
eq("rbac: head_admin can never be assigned through the screens", [...ASSIGNABLE_ROLES], ["member", "dept_lead"]);
eq("rbac: the screens show buttons from one capabilities() answer: everything for the super administrator, only assigning for a team manager, nothing for a user", [
  Object.values(capabilities(ADMIN)).every(Boolean), Object.entries(capabilities(TM)).filter(([, v]) => v).map(([k]) => k), Object.values(capabilities(USER)).some(Boolean),
], [true, ["assign"], false]);
// The new roles: the Super Admin (the DG), the Support Admin (head_admin) and an Admin with areas switched on one by one.
const SUPER: Actor = { id: "s", role: "super_admin", teamId: null };
const adminWith = (...areas: string[]): Actor => ({ id: "ad", role: "admin", teamId: null, adminAreas: areas });
const A_PEOPLE = adminWith("people"), A_NONE = adminWith(), A_AUDIT = adminWith("audit"), A_IMPORT = adminWith("import");
const mk = (role: Target["role"], id = "x"): Target => person({ id, role });
eq("rbac: the Super Admin (the DG) is an ordinary user in the hub: no reach over people, access, import or organisation, and no Administrator", [
  canManageAccess(SUPER, mk("member")), canManageAccess(SUPER, mk("admin")), canImportUsers(SUPER), canDeactivate(SUPER, { id: "x", role: "member" }), canEditPerson(SUPER, mk("admin")),
  hasArea(SUPER, "audit"), hasArea(SUPER, "apps"), canAdminister(SUPER), isStaff(SUPER), Object.values(capabilities(SUPER)).some(Boolean),
], [false, false, false, false, false, false, false, false, false, false]);
eq("rbac: only the Support Admin manages people, roles and access: the Support Admin reaches everyone, including the Super Admin", [
  canManageAccess(ADMIN, mk("super_admin")), canEditPerson(ADMIN, mk("super_admin")), canChangeRole(ADMIN, { id: "x", role: "super_admin" }), canAdminister(ADMIN),
], [true, true, true, true]);
eq("rbac: only the Support Admin changes roles: not the Super Admin, not an Admin, never their own, never a Support Admin's", [
  canChangeRole(ADMIN, { id: "x", role: "member" }), canChangeRole(ADMIN, { id: "x", role: "admin" }), canChangeRole(ADMIN, { id: "x", role: "super_admin" }),
  canChangeRole(SUPER, { id: "x", role: "member" }), canChangeRole(A_PEOPLE, { id: "x", role: "member" }), canChangeRole(ADMIN, { id: "a", role: "head_admin" }), canChangeRole(ADMIN, { id: "h", role: "head_admin" }),
], [true, true, true, false, false, false, false]);
eq("rbac: the Support Admin may deactivate anyone but themselves, the Super Admin included; the Super Admin has no such power", [canDeactivate(ADMIN, { id: "x", role: "super_admin" }), canDeactivate(SUPER, { id: "x", role: "super_admin" }), canDeactivate(SUPER, { id: "x", role: "member" }), canDeactivate(ADMIN, { id: "x", role: "admin" }), canDeactivate(ADMIN, { id: "x", role: "member" }), canDeactivate(ADMIN, { id: "x", role: "head_admin" })], [true, false, false, true, true, true]);
eq("rbac: an Admin with nothing switched on can do nothing and cannot even open Administrator", [
  canAdminister(A_NONE), isStaff(A_NONE), canManageAccess(A_NONE, mk("member")), canImportUsers(A_NONE), Object.values(capabilities(A_NONE)).some(Boolean),
], [false, false, false, false, false]);
eq("rbac: an Admin can open Administrator as soon as one area is on, and has exactly that area", [
  canAdminister(A_AUDIT), hasArea(A_AUDIT, "audit"), hasArea(A_AUDIT, "people"), hasArea(A_AUDIT, "apps"), Object.entries(capabilities(A_AUDIT)).filter(([, v]) => v).map(([k]) => k),
], [true, true, false, false, ["viewAudit"]]);
eq("rbac: an Admin with Users & access reaches plain users and Team managers, never another Admin, the Super Admin or the Support Admin, and not themselves", [
  canManageAccess(A_PEOPLE, mk("member")), canManageAccess(A_PEOPLE, mk("dept_lead")), canManageAccess(A_PEOPLE, mk("admin")), canManageAccess(A_PEOPLE, mk("super_admin")),
  canManageAccess(A_PEOPLE, mk("head_admin")), canManageAccess(A_PEOPLE, mk("member", "ad")),
], [true, true, false, false, false, false]);
eq("rbac: an Admin can edit, deactivate and send links to plain users only, and never delete anyone", [
  canEditPerson(A_PEOPLE, mk("member")), canEditPerson(A_PEOPLE, mk("admin")), canEditPerson(A_PEOPLE, mk("super_admin")), canEditPerson(A_PEOPLE, mk("head_admin")),
  canDeactivate(A_PEOPLE, { id: "x", role: "member" }), canDeactivate(A_PEOPLE, { id: "x", role: "admin" }), canDeactivate(A_PEOPLE, { id: "x", role: "head_admin" }), canDeactivate(A_PEOPLE, { id: "ad", role: "member" }),
  capabilities(A_PEOPLE).remove, capabilities(A_PEOPLE).changeRole,
], [true, false, false, false, true, false, false, false, false, false]);
eq("rbac: without Users & access an Admin edits nobody, even with other areas on", [canEditPerson(A_AUDIT, mk("member")), canManageAccess(A_AUDIT, mk("member")), canDeactivate(A_IMPORT, { id: "x", role: "member" })], [false, false, false]);
eq("rbac: bulk add needs its own area", [canImportUsers(A_IMPORT), canImportUsers(A_PEOPLE), canImportUsers(A_NONE)], [true, false, false]);
eq("rbac: an import may update plain users for an Admin with Bulk add, anyone for the top roles, and nothing without the area", [canUpdateByImport(A_IMPORT, mk("member")), canUpdateByImport(A_IMPORT, mk("admin")), canUpdateByImport(A_IMPORT, mk("super_admin")), canUpdateByImport(A_PEOPLE, mk("member")), canUpdateByImport(ADMIN, mk("admin")), canUpdateByImport(ADMIN, mk("super_admin"))], [true, false, false, false, true, true]);
eq("rbac: an Admin with Users & access may hand out any application, one without may hand out none", [grantableApps(A_PEOPLE, new Set(["app1"])), [...(grantableApps(A_NONE, new Set(["app1"])) ?? ["x"])]], [null, []]);
eq("rbac: Admin, Super Admin, HR Admin and Expense Admin are given only by the Support Admin (and the Support Admin role never); the last three are one person each", [[...PROMOTABLE_ROLES], [...ASSIGNABLE_ROLES].includes("head_admin" as never), [...SINGLE_HOLDER_ROLES]], [["admin", "super_admin", "hr_admin", "expense_admin"], false, ["super_admin", "hr_admin", "expense_admin"]]);
eq("rbac: the areas an Admin can be given", [...ADMIN_AREAS], ["people", "import", "org", "apps", "audit", "activity"]);
eq("rbac: a plain user and a Team manager never open Administrator", [canAdminister(USER), canAdminister(TM)], [false, false]);
eq("tabs: the Support Admin sees Dashboard, Users, Applications and Activity Log, then Approval Forms, HR, Expenditure, Budget and the Notification Panel", [adminTabsFor(ADMIN).filter((t) => t.group === "main").map((t) => t.label), adminTabsFor(ADMIN).filter((t) => t.group === "settings").map((t) => t.label)],
  [["Dashboard", "Users", "Applications", "Activity Log"], ["Approval Forms", "HR", "Expenditure", "Budget", "Notification Panel"]]);
eq("tabs: an Admin sees the Dashboard, the Notification Panel and only the sections of the areas switched on, never the approval forms", [adminTabsFor(A_NONE).map((t) => t.label), adminTabsFor(adminWith("people")).map((t) => t.label), adminTabsFor(adminWith("apps", "activity")).map((t) => t.label)],
  [["Dashboard", "Notification Panel"], ["Dashboard", "Users", "Notification Panel"], ["Dashboard", "Applications", "Activity Log", "Notification Panel"]]);
eq("tabs: Users and the Activity Log open on the first page the Admin may use", [adminTabsFor(A_IMPORT).find((t) => t.label === "Users")?.href, adminTabsFor(adminWith("org")).find((t) => t.label === "Users")?.href, adminTabsFor(A_AUDIT).find((t) => t.label === "Activity Log")?.href],
  ["/administrator/users/import", "/administrator/users/org", "/administrator/activity?tab=changes"]);
const own = new Set(["app1", "app2"]);
eq("rbac: a team manager can hand out only the applications they hold", [
  grantableApps(ADMIN, own), firstUngrantable(grantableApps(TM, own), ["app1", "app2"]), firstUngrantable(grantableApps(TM, own), ["app1", "app9"]), firstUngrantable(grantableApps(USER, own), ["app1"]),
], [null, null, "app9", "app1"]);
const mgr: Record<string, string | null> = { b: "a", c: "b", d: "c" }; // a <- b <- c <- d (d reports to c, ...)
eq("rbac: a reporting line may not loop", [
  wouldCreateCycle("a", "d", (id) => mgr[id]), wouldCreateCycle("a", "a", (id) => mgr[id]), wouldCreateCycle("d", "a", (id) => mgr[id]), wouldCreateCycle("x", null, (id) => mgr[id]),
], [true, true, false, false]);
eq("rbac: a loop that already exists above is refused rather than extended", wouldCreateCycle("z", "p", (id) => ({ p: "q", q: "p" })[id]), true);

// Account status shown in the directory
eq("status: inactive wins, no password means pending, the environment admin is active without one", [
  accountStatus({ isActive: false, hasPassword: true, passwordInSettings: false }), accountStatus({ isActive: true, hasPassword: false, passwordInSettings: false }),
  accountStatus({ isActive: true, hasPassword: true, passwordInSettings: false }), accountStatus({ isActive: true, hasPassword: false, passwordInSettings: true }),
], ["inactive", "pending", "active", "active"]);

// The audit log never keeps a secret
eq("audit: keys that look like secrets are dropped at any depth", scrub({ a: 1, password: "x", nested: { token: "t", ok: "y", list: [{ passwordHash: "h", n: 1 }] }, setupLink: "https://x/set-password?token=abc" }), { a: 1, nested: { ok: "y", list: [{ n: 1 }] } });

// Bulk import: reading the table
const T = (rows: string[][]) => tableToRows(rows);
eq("import: columns are found by their usual names, in any order, and rows are numbered from 1", (() => {
  const r = T([["E-mail Address", "Full Name", "Branch", "Manager"], ["a@x.org", "Asha", "Pune", "m@x.org"]]);
  return r.rows.length === 0 ? r.problem : [r.rows[0].row, r.rows[0].name, r.rows[0].email, r.rows[0].branch, r.rows[0].manager];
})(), [1, "Asha", "a@x.org", "Pune", "m@x.org"]);
eq("import: a department column is not an import column any more: it is reported as ignored", T([["name", "email", "Department"], ["Asha", "a@x.org", "Finance"]]).ignoredColumns, ["Department"]);
eq("import: a password column is refused outright, whatever it is called", ["password", "Initial Password", "pwd"].map((h) => !!T([["name", "email", h], ["A", "a@x.org", "secret-1"]]).problem), [true, true, true]);
eq("import: name and email columns are required", [!!T([["name"], ["A"]]).problem, !!T([["email"], ["a@x.org"]]).problem, !!T([["name", "email"]]).problem], [true, true, true]);
eq("import: notes starting with # and blank rows are skipped, emails are lower-cased and cells trimmed", (() => {
  const r = T([["# a note"], ["name", "email"], ["", ""], ["  Asha ", " A@X.ORG "]]);
  return r.rows.map((x) => [x.row, x.name, x.email]);
})(), [[1, "Asha", "a@x.org"]]);
eq("import: unknown columns are reported as ignored, not silently used", T([["name", "email", "favourite colour"], ["A", "a@x.org", "red"]]).ignoredColumns, ["favourite colour"]);
eq("import: more than the limit is refused", !!T([["name", "email"], ...Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_, i) => [`P${i}`, `p${i}@x.org`])]).problem, true);
eq("import: the template parses to the header only (its notes and example are comments), so uploading it unchanged adds no one", (() => {
  const t = tableToRows(parseCsv(TEMPLATE_CSV));
  return [t.rows.length, t.problem?.startsWith("The file needs") ?? false];
})(), [0, true]);
eq("import: the template lists every column and warns against passwords", [COLUMNS.every((c) => TEMPLATE_CSV.includes(c)), /Do NOT add a password column/.test(TEMPLATE_CSV)], [true, true]);

// Bulk import: a real Excel file (written by openpyxl), including a note row, an empty row, a symbol-laden name and a number cell
const people = tableToRows(xlsxToTable(new Uint8Array(readFileSync(new URL("./fixtures/people.xlsx", import.meta.url)))));
eq("xlsx: the first sheet is read, in order, with notes and empty rows skipped", people.rows.map((r) => [r.row, r.name, r.email]), [[1, "Asha Patil", "asha@example.com"], [2, "Ravi & Sons <Test>", "ravi@example.com"], [3, "Meera Joshi", "meera@example.com"]]);
eq("xlsx: columns by their friendly names, empty cells empty, numbers kept as text", [people.rows[0].branch, people.rows[0].manager, people.rows[0].applications, people.rows[1].role, people.rows[1].branch, people.rows[2].designation], ["Pune", "boss@example.com", "Tally, CRM", "Team manager", "", "12345"]);
eq("xlsx: a password column in a spreadsheet is refused just the same", !!tableToRows(xlsxToTable(new Uint8Array(readFileSync(new URL("./fixtures/with-password.xlsx", import.meta.url))))).problem, true);
const bomb = zipSync({ "xl/worksheets/sheet1.xml": new Uint8Array(40_000_000) }); // 40 MB of zeros squeezes to a few kilobytes
const bombStarted = Date.now();
eq("xlsx: a part that would unpack to more than the limit is skipped, not inflated (a zip bomb costs nothing)", [(() => { try { xlsxToTable(bomb); return "no error"; } catch (e) { return (e as Error).message; } })(), Date.now() - bombStarted < 3000], ["That Excel file has no readable sheet.", true]);
eq("xlsx: entities, inline strings, shared strings with formatting runs, and sparse cells are read correctly", xlsxToTable(zipSync({
  "xl/worksheets/sheet1.xml": strToU8('<worksheet><sheetData><row r="2"><c r="A2" t="inlineStr"><is><t>a &amp; b</t></is></c><c r="C2" t="s"><v>0</v></c></row></sheetData></worksheet>'),
  "xl/sharedStrings.xml": strToU8('<sst><si><r><t>x</t></r><r><t> y</t></r></si></sst>'),
})), [[], ["a & b", "", "x y"]]);
eq("xlsx: a file that is not a spreadsheet gives a plain-language error", (() => { try { xlsxToTable(new Uint8Array([1, 2, 3, 4])); return "no error"; } catch (e) { return (e as Error).message; } })(), "That does not look like a valid Excel (.xlsx) file.");

// Every server action must prove who is asking. This reads the source of src/actions/*.ts, so an action added later without a guard fails here.
const SELF_CHECKING = new Set(["login", "logout", "unlockAdmin", "lockAdmin", "changePassword", "finishSetup", "sendResetLink", "resetPassword", "markNotificationRead", "markAllNotificationsRead", "uploadAvatar", "removeAvatar"]); // sign-in itself, the person's own password, the one-time link page, "Forgot password?" (public by design: the emailed link's secret is the key), a person marking their own notifications read, and a person changing their own profile photo (they check the signed-in person themselves and take no user id, so they can only ever change their own)
const actionsDir = new URL("../src/actions/", import.meta.url);
const unguarded: string[] = [];
let actionCount = 0;
for (const file of readdirSync(actionsDir).filter((f) => f.endsWith(".ts"))) {
  const parts = readFileSync(new URL(file, actionsDir), "utf8").split(/^export async function /m).slice(1);
  for (const part of parts) {
    actionCount++;
    const name = /^(\w+)/.exec(part)?.[1] ?? "?";
    if (!/\b(adminAction|staffAction)\(/.test(part) && !SELF_CHECKING.has(name)) unguarded.push(`${file}:${name}`);
  }
}
eq(`guards: every one of the ${actionCount} server actions goes through adminAction or staffAction (or is on the short, reviewed list that checks for itself)`, unguarded, []);
eq("guards: the reviewed list holds only actions that really exist", [...SELF_CHECKING].filter((n) => !readdirSync(actionsDir).some((f) => readFileSync(new URL(f, actionsDir), "utf8").includes(`export async function ${n}(`))), []);

// The same for plain route handlers (downloads, the launch route): each must check the session or the administrator itself. The Approval System's
// the Inventory module's and the Cab Booking module's routes go through their own route() wrappers, which do it centrally (checked just below).
const appDir = new URL("../src/app/", import.meta.url);
const allRouteFiles = (readdirSync(appDir, { recursive: true }) as string[]).filter((f) => /(^|\/)route\.ts$/.test(f));
const routeFiles = allRouteFiles.filter((f) => !/^(api\/approvals|approvals|api\/inventory|inventory|api\/cabs|cabs|api\/ivr|ivr|api\/design|design|api\/aistudio|aistudio|api\/eru|eru|api\/attendance|attendance)\//.test(f) && f !== "api/cron/ivr-sync/route.ts");
// A Vercel Cron route has no sign-in: it must check CRON_SECRET instead. The only route open to anyone on purpose is the ping, which
// touches nothing and answers only "ok" and the time (the proxy lets exactly /api/ping through).
const PUBLIC_ROUTES = ["api/ping/route.ts"];
const openRoutes = routeFiles.filter((f) => !PUBLIC_ROUTES.includes(f) && !/\b(assertHeadAdmin|assertArea|getCurrentUser|requireUser|requireHeadAdmin|requireArea|requireAdministrator)\(|process\.env\.CRON_SECRET/.test(readFileSync(new URL(f, appDir), "utf8")));
eq(`guards: all ${routeFiles.length} route handlers outside the Approval System and Inventory check who is asking`, openRoutes, []);
// Every DesignDesk server action proves who is asking through its guard; the review page's decision is checked by the link's token.
const designActionsDir = new URL("../src/lib/design/actions/", import.meta.url);
const designUnguarded: string[] = [];
let designActionCount = 0;
for (const file of readdirSync(designActionsDir).filter((f) => f.endsWith(".ts"))) {
  const src = readFileSync(new URL(file, designActionsDir), "utf8");
  // A file's helper (lead(), team(), ok() ...) may hold the guard for every action that uses it.
  const helperGuards = [...src.matchAll(/^const (\w+) = [^\n]*\n?(?:(?!const ).*\n){0,4}?.*\bassert(?:Requester|Team|Lead|SuperAdmin)\(/gm)].map((m) => m[1]);
  for (const part of src.split(/^export async function /m).slice(1)) {
    designActionCount++;
    const name = /^(\w+)/.exec(part)?.[1] ?? "?";
    const guarded = /\bassert(Requester|Team|Lead|SuperAdmin)\(/.test(part) || helperGuards.some((h) => new RegExp(`\\b${h}\\(`).test(part)) || (name === "decideReview" && /decideByToken\(/.test(part));
    if (!guarded) designUnguarded.push(`${file}:${name}`);
  }
}
eq(`guards: every one of the ${designActionCount} DesignDesk server actions checks who is asking`, designUnguarded, []);
// Every AI Studio server action and route proves who is asking through its guard (assertRequester / Team / Lead / SuperAdmin).
const aiActionsDir = new URL("../src/lib/aistudio/actions/", import.meta.url);
const aiUnguarded: string[] = [];
let aiActionCount = 0;
for (const file of readdirSync(aiActionsDir).filter((f) => f.endsWith(".ts"))) {
  const src = readFileSync(new URL(file, aiActionsDir), "utf8");
  for (const part of src.split(/^export async function /m).slice(1)) {
    aiActionCount++;
    if (!/\bassert(Requester|Team|Lead|SuperAdmin)\(/.test(part)) aiUnguarded.push(`${file}:${/^(\w+)/.exec(part)?.[1] ?? "?"}`);
  }
}
eq(`guards: every one of the ${aiActionCount} AI Studio server actions checks who is asking`, aiUnguarded, []);
const aiRoutes = allRouteFiles.filter((f) => f.startsWith("api/aistudio/"));
eq(`guards: every one of the ${aiRoutes.length} AI Studio route files checks who is asking`, aiRoutes.filter((f) => !/\bassert(Requester|Team|Lead|SuperAdmin)\(/.test(readFileSync(new URL(f, appDir), "utf8"))), []);
// Every ERU server action and route proves who is asking through its guard (assertMember / Admin / SuperAdmin) in its own body.
const eruActionsDir = new URL("../src/lib/eru/actions/", import.meta.url);
const eruUnguarded: string[] = [];
let eruActionCount = 0;
for (const file of readdirSync(eruActionsDir).filter((f) => f.endsWith(".ts"))) {
  for (const part of readFileSync(new URL(file, eruActionsDir), "utf8").split(/^export async function /m).slice(1)) {
    eruActionCount++;
    if (!/\bassert(Member|Admin|SuperAdmin)\(/.test(part)) eruUnguarded.push(`${file}:${/^(\w+)/.exec(part)?.[1] ?? "?"}`);
  }
}
eq(`guards: every one of the ${eruActionCount} ERU server actions checks who is asking`, eruUnguarded, []);
const eruRoutes = allRouteFiles.filter((f) => f.startsWith("api/eru/"));
eq(`guards: every one of the ${eruRoutes.length} ERU route files checks who is asking`, eruRoutes.filter((f) => !/\bassert(Member|Admin|SuperAdmin)\(/.test(readFileSync(new URL(f, appDir), "utf8"))), []);
// Every Attendance server action and route proves who is asking through its guard (assertMember / assertAdmin) in its own body.
const attActionsDir = new URL("../src/lib/attendance/actions/", import.meta.url);
const attUnguarded: string[] = [];
let attActionCount = 0;
for (const file of readdirSync(attActionsDir).filter((f) => f.endsWith(".ts"))) {
  for (const part of readFileSync(new URL(file, attActionsDir), "utf8").split(/^export async function /m).slice(1)) {
    attActionCount++;
    if (!/\bassert(Member|Admin)\(/.test(part)) attUnguarded.push(`${file}:${/^(\w+)/.exec(part)?.[1] ?? "?"}`);
  }
}
eq(`guards: every one of the ${attActionCount} Attendance server actions checks who is asking`, attUnguarded, []);
const attRoutes = allRouteFiles.filter((f) => f.startsWith("api/attendance/"));
eq(`guards: every one of the ${attRoutes.length} Attendance route files checks who is asking`, attRoutes.filter((f) => !/\bassert(Member|Admin)\(/.test(readFileSync(new URL(f, appDir), "utf8"))), []);
// DesignDesk's routes check who is asking through its own guard (src/lib/design/dal.ts); the review link's file checks the link's token.
const designRoutes = allRouteFiles.filter((f) => f.startsWith("api/design/"));
const DESIGN_TOKEN_ROUTES = ["api/design/public/review/[token]/file/route.ts"];
eq(`guards: every one of the ${designRoutes.length} DesignDesk route files checks who is asking (the review-link file: its token)`, designRoutes.filter((f) => {
  const src = readFileSync(new URL(f, appDir), "utf8");
  return DESIGN_TOKEN_ROUTES.includes(f) ? !/reviewFileByToken\(/.test(src) : !/\bassert(Requester|Team|Lead|SuperAdmin|RequesterOrTeam)\(/.test(src);
}), []);
// Every handler an Inventory route file exports is wrapped in the Inventory guard's route() (sign-in, roles, same-site writes, clean errors).
const inventoryRoutes = allRouteFiles.filter((f) => /^api\/inventory\//.test(f));
const unwrapped = inventoryRoutes.flatMap((f) => {
  const src = readFileSync(new URL(f, appDir), "utf8");
  const handlers = [...src.matchAll(/export (?:const|async function|function) (GET|POST|PUT|PATCH|DELETE)\b(.*)/g)];
  const imported = /from "@\/lib\/inventory\/guard"/.test(src);
  return handlers.filter(([, , rest]) => !imported || !/^\s*=\s*route[<(]/.test(rest)).map(([, method]) => `${f}:${method}`);
});
eq(`guards: every handler in the ${inventoryRoutes.length} Inventory route files goes through the Inventory guard's route()`, [inventoryRoutes.length > 0, unwrapped], [true, []]);
// The same for Cab Booking: every handler is wrapped in its guard's route(), which always names the roles that may call it. Only the drivers'
// sign-in, sign-out and "who am I" (called before anyone is signed in) use publicRoute() instead.
const CAB_PUBLIC = ["api/cabs/driver-access/route.ts", "api/cabs/driver-login/route.ts", "api/cabs/driver-logout/route.ts", "api/cabs/driver-me/route.ts"];
const cabRoutes = allRouteFiles.filter((f) => /^api\/cabs\//.test(f));
const cabUnwrapped = cabRoutes.flatMap((f) => {
  const src = readFileSync(new URL(f, appDir), "utf8");
  const handlers = [...src.matchAll(/export (?:const|async function|function) (GET|POST|PUT|PATCH|DELETE)\b(.*)/g)];
  const imported = /from "@\/lib\/cabs\/guard"/.test(src);
  const wrapped = CAB_PUBLIC.includes(f) ? /^\s*=\s*publicRoute\(/ : /^\s*=\s*route(<[^>]*>)?\(\{ roles: \[/;
  return handlers.filter(([, , rest]) => !imported || !wrapped.test(rest)).map(([, method]) => `${f}:${method}`);
});
eq(`guards: every handler in the ${cabRoutes.length} Cab Booking route files goes through the Cabs guard's route() with its roles (the 4 driver sign-in routes: publicRoute())`,
  [cabRoutes.length, cabUnwrapped, CAB_PUBLIC.filter((f) => cabRoutes.includes(f)).length], [38, [], 4]);
// IVR-CRM: every route asks the module's own checks (src/lib/ivr/dal.ts: assertUser, assertAdmin, assertSuperAdmin), which also answer 404
// while the module is off. The two that nobody signs in to check a secret instead: Smartflo's webhook (the secret in its address, compared
// in constant time, 404 while off) and the sync cron (CRON_SECRET, refusing everyone when it is not set).
const ivrRoutes = allRouteFiles.filter((f) => /^api\/ivr\//.test(f) || f === "api/cron/ivr-sync/route.ts");
const IVR_SECRET_ROUTES: Record<string, RegExp[]> = {
  "api/ivr/webhooks/smartflo/[secret]/route.ts": [/ivrEnabled\(\)/, /safeEqual\(secret, expected\)/, /if \(!expected \|\|/],
  "api/cron/ivr-sync/route.ts": [/if \(!secret \|\| !safeEqual\(given, secret\)\)/, /ivrEnabled\(\)/],
};
const ivrOpen = ivrRoutes.filter((f) => {
  const src = readFileSync(new URL(f, appDir), "utf8");
  if (IVR_SECRET_ROUTES[f]) return !IVR_SECRET_ROUTES[f].every((r) => r.test(src));
  return !/from "@\/lib\/ivr\/dal"/.test(src) || !/\bassert(User|Admin|SuperAdmin)\(\)/.test(src);
});
eq(`guards: every one of the ${ivrRoutes.length} IVR-CRM route files checks who is asking (the webhook and the cron: their secret)`, [ivrRoutes.length, ivrOpen], [12, []]);
// An agent sees only their own: the agents' pages get the person back acting as an agent, and the rules that keep their lists to their own
// members (owner_id) and calls (agent_user_id) stay in place.
const ivrSrc = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
// Once Smartflo is connected it cannot be removed from the module (only replaced with new credentials): no disconnect action or button.
eq("ivr smartflo: there is no way to disconnect Smartflo, only to replace its credentials",
  [/disconnectSmartflo|smartflo\.disconnect/.test(ivrSrc("lib/ivr/actions/admin.ts") + ivrSrc("components/ivr/admin/smartflo-panel.tsx")), /export async function connectSmartflo\(/.test(ivrSrc("lib/ivr/actions/admin.ts"))], [false, true]);
eq("ivr scoping: the agents' section always acts as an agent, whatever else the person holds",
  /role: section === "agent" \? "agent" : u\.role!/.test(ivrSrc("lib/ivr/dal.ts")), true);
eq("ivr scoping: an agent's calls are only the ones they handled (agent_user_id), in lists, KPIs and recordings",
  [/scopeOf = \(userId\?: string\): SQL => \(userId \? sql`c\.agent_user_id = \$\{userId\}::uuid`/.test(ivrSrc("lib/ivr/missed.ts")),
   /opts\.userId \? sql`and c\.agent_user_id = \$\{opts\.userId\}::uuid`/.test(ivrSrc("lib/ivr/stats.ts")),
   /!isAdminRole\(user\.role\) && row\.callAgent !== user\.id/.test(ivrSrc("app/api/ivr/recordings/[callId]/route.ts")),
   /isAdminRole\(viewer\.role\) \? undefined : eq\(calls\.agentUserId, viewer\.id\)/.test(ivrSrc("lib/ivr/leads.ts"))], [true, true, true, true]);
eq("ivr scoping: an agent's members are only their own (owner_id), and the KPI API ignores whom an agent asks about",
  [/!isAdminRole\(user\.role\) && lead\.ownerId !== user\.id/.test(ivrSrc("lib/ivr/actions/leads.ts")),
   /!isAdminRole\(viewer\.role\) && lead\.ownerId !== viewer\.id/.test(ivrSrc("lib/ivr/leads.ts")),
   /const userId = isAdminRole\(user\.role\) \? requested : user\.id;/.test(ivrSrc("app/api/ivr/kpis/route.ts"))], [true, true, true]);

// The application check must never be steered at an internal network
eq("net guard: private, loopback, metadata and reserved IPv4 are refused", ["127.0.0.1", "10.0.0.5", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255"].map(isPublicAddress), Array(10).fill(false));
eq("net guard: ordinary public IPv4 is allowed, including just outside the private ranges", ["8.8.8.8", "1.1.1.1", "172.15.0.1", "172.32.0.1", "192.169.0.1", "100.63.0.1"].map(isPublicAddress), Array(6).fill(true));
eq("net guard: IPv6 loopback, unique-local, link-local, multicast and mapped private addresses are refused", ["::1", "::", "fd00::1", "fc00::1", "fe80::1", "ff02::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1", "::ffff:7f00:1"].map(isPublicAddress), Array(9).fill(false));
eq("net guard: public IPv6 and a mapped public IPv4 are allowed, and anything that is not an address is refused", [isPublicAddress("2606:4700:4700::1111"), isPublicAddress("::ffff:8.8.8.8"), isPublicAddress("localhost"), isPublicAddress("evil.example.com"), isPublicAddress("")], [true, true, false, false, false]);

// Sign-in limits (src/lib/sign-in-rules.ts): when a refusal ends, and how long a try waits.
{
  const m = 60_000;
  eq("limits: 4 wrong passwords are not refused", sirRefusedUntil([0, m, 2 * m, 3 * m], 5), 0);
  eq("limits: the 5th wrong password within 15 minutes refuses for 15 minutes after it", sirRefusedUntil([0, m, 2 * m, 3 * m, 4 * m], 5), 4 * m + SIR_WINDOW);
  eq("limits: 5 wrong passwords spread over more than 15 minutes do not refuse", sirRefusedUntil([0, 4 * m, 8 * m, 12 * m, 16 * m], 5), 0);
  eq("limits: order does not matter", sirRefusedUntil([4 * m, 0, 3 * m, m, 2 * m], 5), 4 * m + SIR_WINDOW);
  eq("client IP: Vercel's own header first, then x-real-ip, then the first X-Forwarded-For address", [
    clientIp(new Headers({ "x-vercel-forwarded-for": "1.2.3.4", "x-real-ip": "5.6.7.8", "x-forwarded-for": "9.9.9.9" })),
    clientIp(new Headers({ "x-real-ip": "5.6.7.8", "x-forwarded-for": "9.9.9.9, 10.0.0.1" })),
    clientIp(new Headers({ "x-forwarded-for": "9.9.9.9, 10.0.0.1" })), clientIp(new Headers()),
  ], ["1.2.3.4", "5.6.7.8", "9.9.9.9", null]);
  eq("limits: the email-only slow-down starts at 10 and stops growing at 5 seconds", [sirSlowDownMs(9), sirSlowDownMs(10), sirSlowDownMs(12), sirSlowDownMs(14), sirSlowDownMs(40)], [0, 1000, 3000, 5000, 5000]);
}

// Which pages count as Administrator for the unlock and the lock (src/lib/admin-paths.ts).
eq("admin paths: Administrator and the Approval System's admin pages count; nothing else does", [
  "/administrator", "/administrator/users/1", "/approvals/admin", "/approvals/admin/categories?x=1",
  "/approvals", "/approvals/administrators", "/approvals/requests/1", "/administratorx", "/",
].map(isAdminPath), [true, true, true, true, false, false, false, false, false]);

// What goes in the logs (src/lib/log-error.ts): a code and a short first line, never the query parameters.
{
  const dbErr = Object.assign(new Error("Failed query: insert into users (email) values ($1)\nparams: asha@mcciapune.com"), {
    cause: Object.assign(new Error("duplicate key value violates unique constraint \"users_email_key\""), { code: "23505", detail: "Key (email)=(asha@mcciapune.com) already exists." }),
  });
  eq("log: a database error gives its code and the driver's message, without the parameters or details", errorSummary(dbErr), '[23505] duplicate key value violates unique constraint "users_email_key"');
  eq("log: a plain error gives its first line only, cut short", errorSummary(new Error(`${"x".repeat(300)}\nsecond line`)).length, 160);
  eq("log: odd values do not throw", [errorSummary(null), errorSummary("boom"), errorSummary({ code: "ECONNREFUSED" })], ["unknown error", "boom", "[ECONNREFUSED] unknown error"]);
}

// The site address in emails (src/lib/site-url.ts): never the request's Host header.
{
  const threw = (env: Record<string, string>) => { try { siteUrl(env); return false; } catch (e) { return e instanceof Error && e.message.includes("APP_BASE_URL"); } };
  eq("site url: APP_BASE_URL wins, without a trailing slash", siteUrl({ APP_BASE_URL: "https://mccia-apphub.vercel.app/", VERCEL_ENV: "production", VERCEL_URL: "x.vercel.app" }), "https://mccia-apphub.vercel.app");
  eq("site url: production without APP_BASE_URL fails clearly (on Vercel and self-hosted)", [threw({ VERCEL_ENV: "production", VERCEL_URL: "x.vercel.app" }), threw({ NODE_ENV: "production" })], [true, true]);
  eq("site url: a Preview uses its own Vercel address", siteUrl({ VERCEL_ENV: "preview", VERCEL_URL: "mccia-apphub-git-security-fixes.vercel.app", NODE_ENV: "production" }), "https://mccia-apphub-git-security-fixes.vercel.app");
  eq("site url: local development falls back to localhost", siteUrl({ NODE_ENV: "development" }), "http://localhost:3000");
}

// Applications built into the hub (src/lib/site-url.ts sitePath): only a page of this site opens in place; any other address goes through /go.
eq("site path: a page of this site is kept as it is", [sitePath("/cabs"), sitePath("/cabs/admin"), sitePath("/inventory?tab=1")], ["/cabs", "/cabs/admin", "/inventory?tab=1"]);
eq("site path: another site is never a site path (https, http, //host, /\\host, javascript:, a bare name, empty)",
  ["https://example.com/x", "http://a.b", "//evil.example", "/\\evil.example", "javascript:alert(1)", "cabs", ""].map(sitePath), [null, null, null, null, null, null, null]);


// Single sign-on (src/lib/sso.ts, sso-rules.ts, sso-page.ts): the token contract, the rules for a slug and a callback address, and the hand-off page.
// Inventory: the role each hub role gets, which application rows stand for the module, what the menu shows each person, and the form rules
eq("inventory roles: the Support Admin and the Inventory application's App Admins run the store; everyone else, whatever their hub role, is a user", [
  inventoryRoleFor("head_admin", false), inventoryRoleFor("member", true), inventoryRoleFor("super_admin", false), inventoryRoleFor("admin", false),
  inventoryRoleFor("admin", true), inventoryRoleFor("member", false),
], ["inventory_admin", "inventory_admin", "requester", "requester", "inventory_admin", "requester"]);
eq("inventory roles: the Inventory application's App Staff are Staff; an App Admin (or the Support Admin) who is also App Staff stays admin", [
  inventoryRoleFor("member", false, true), inventoryRoleFor("admin", false, true), inventoryRoleFor("member", true, true), inventoryRoleFor("head_admin", false, true),
], ["inventory_staff", "inventory_staff", "inventory_admin", "inventory_admin"]);
eq("inventory access: only an application whose URL is /inventory stands for the module", ["/inventory", "/inventory/", "/inventory/items", "/inventory-old", "https://mccia-inventory-management.vercel.app/", "/approvals"]
  .map((u) => new RegExp(INVENTORY_URL_PATTERN).test(u)), [true, true, false, false, false, false]);
const okParse = (schema: { safeParse: (v: unknown) => { success: boolean } }, v: unknown) => schema.safeParse(v).success;
const navLabels = (roles: Parameters<typeof navFor>[0]) => navFor(roles).flatMap((e) => (isNavGroup(e) ? [e.label, ...e.children.map((c) => c.label)] : [e.label]));
const navShape = (roles: Parameters<typeof navFor>[0]) => navFor(roles).map((e) => (isNavGroup(e) ? [e.label, e.children.map((c) => c.label)] : e.label));
eq("inventory menu: no Settings; Categories, Purchase Orders and the stock history for Inventory admins; Items for Staff and admins; requests for everyone", [
  navLabels(["requester", "inventory_admin"]).includes("Settings"), navLabels(["requester"]).includes("Categories"), navLabels(["requester"]).includes("Purchase Orders"),
  navLabels(["requester"]).includes("Stock Movements"), navLabels(["requester", "inventory_admin"]).includes("Categories"), navLabels(["requester"]).includes("Items"), navLabels(["requester"]).includes("Requests"),
  navLabels(["requester", "inventory_staff"]).includes("Items"), navLabels(["requester", "inventory_admin"]).includes("Items"),
], [false, false, false, false, true, false, true, true, true]);
eq("inventory menu: a user sees the dashboard, their requests and their maintenance tickets; Staff also the items; neither sees the AMC, Transfers or the Audit Log",
  [navShape(["requester"]), navShape(["requester", "inventory_staff"]), ["requester", "inventory_staff"].map((r) => navLabels(["requester", r as "inventory_staff"]).some((l) => ["AMC", "Transfers", "Audit Log"].includes(l)))],
  [["Dashboard", ["Inventory", ["Requests"]], ["Maintenance", ["Tickets"]]], ["Dashboard", ["Inventory", ["Items", "Requests"]], ["Maintenance", ["Tickets"]]], [false, false]]);
eq("inventory menu: an Inventory admin gets exactly Dashboard, Inventory (eight pages), Vendors, Maintenance (Tickets, AMC) and the Audit Log",
  navShape(["requester", "inventory_admin"]),
  ["Dashboard", ["Inventory", ["Items", "Categories", "Requests", "Issues & Returns", "Stock Movements", "Transfers", "Purchases", "Purchase Orders"]], "Vendors", ["Maintenance", ["Tickets", "AMC"]], "Audit Log"]);
eq("inventory menu: the AMC page is at /inventory/admin/maintenance/amc", AMC_PATH, "/inventory/admin/maintenance/amc");

// Annual Maintenance Contracts
eq("amc financial years: April to March in India time, labelled 2025-26", [fyLabel(2025), fyLabel(2099), fyPairLabel(2025), fyStartOf(new Date("2026-11-14T10:00:00+05:30")), fyStartOf(new Date("2027-02-03T10:00:00+05:30")), fyStartOf(new Date("2026-03-31T23:00:00+05:30")), fyStartOf(new Date("2026-04-01T00:30:00+05:30"))],
  ["2025-26", "2099-00", "2025-26 & 2026-27", 2026, 2026, 2025, 2026]);
eq("amc financial years: the choices are every year in use and the ones around now, newest first; the page opens on the one asked for, else the newest in use, else this year",
  [fyChoices([2024, 2025], new Date("2026-11-14T10:00:00+05:30")), pickFy(2025, [2026]), pickFy(null, [2024, 2026]), pickFy(null, [], new Date("2026-11-14T10:00:00+05:30")), pickFy(1999, [2026]), pickFy(Number.NaN, [])],
  [[2027, 2026, 2025, 2024], 2025, 2026, 2026, 2026, fyStartOf()]);
// The SB Road contracts, in paise: both years' totals as added up from the eleven rows (the second is 3,91,237, not 5,09,254)
const sbRoad = [[32500, 33500], [21000, 16992], [23200, 22000], [19125, 19125], [12600, 12000], [14400, 14400], [9450, 9920], [9600, 9600], [8500, 9500], [24500, 24500], [260624, 219700]]
  .map(([a, b]) => ({ amountCurrentFy: a * 100, amountNextFy: b * 100 }));
eq("amc totals: the SB Road contracts add up to 4,35,499 and 3,91,237; a missing amount counts as nothing; no rows is zero",
  [amcTotals(sbRoad), amcTotals([{ amountCurrentFy: null, amountNextFy: 500 }, { amountCurrentFy: 250, amountNextFy: null }]), amcTotals([])],
  [{ current: 43549900, next: 39123700 }, { current: 250, next: 500 }, { current: 0, next: 0 }]);
const amcBase = { branchId: "11111111-1111-4111-8111-111111111111", equipmentService: "30 KVA UPS", vendorName: "Powertechnics Info Solutions Pvt Ltd", amcType: "non_comprehensive", fyStartYear: 2025 };
const amcOk = amcInput.safeParse({ ...amcBase, amountCurrentFy: "32,500", amountNextFy: "33500.50", startDate: "2025-04-01", endDate: "2026-03-31", notes: " yearly " });
eq("amc form: rupees become paise, empty amounts and dates are none, notes are trimmed", [amcOk.success && amcOk.data.amountCurrentFy, amcOk.success && amcOk.data.amountNextFy, amcOk.success && amcOk.data.notes, amcInput.safeParse(amcBase).success && amcInput.parse(amcBase).amountCurrentFy, amcInput.parse(amcBase).startDate, amcInput.parse(amcBase).vendorId], [3250000, 3350050, "yearly", null, null, null]);
eq("amc form: the branch, equipment, vendor and a real type are required; the five types (Labour among them) are accepted",
  [okParse(amcInput, { ...amcBase, branchId: "" }), okParse(amcInput, { ...amcBase, equipmentService: " " }), okParse(amcInput, { ...amcBase, vendorName: "" }), okParse(amcInput, { ...amcBase, amcType: "gold" }), okParse(amcInput, { ...amcBase, amcType: "" }),
    ["comprehensive", "non_comprehensive", "service", "cec", "labour"].map((t) => okParse(amcInput, { ...amcBase, amcType: t }))],
  [false, false, false, false, false, [true, true, true, true, true]]);
eq("amc types: five, Labour the new one, each with a label; a branch's groups run Non-Comprehensive, Comprehensive, Service, CEC, Labour",
  [[...AMC_TYPES], AMC_TYPES.map((t) => AMC_TYPE_LABEL[t]), [...AMC_GROUP_ORDER].sort(), [...AMC_TYPES].sort(), AMC_GROUP_ORDER.map((t) => AMC_TYPE_LABEL[t])],
  [["comprehensive", "non_comprehensive", "service", "cec", "labour"], ["Comprehensive", "Non-Comprehensive", "Service", "CEC", "Labour"], [...AMC_TYPES].sort(), [...AMC_TYPES].sort(), ["Non-Comprehensive", "Comprehensive", "Service", "CEC", "Labour"]]);
// The SB Road contracts by type, as on the branch page: groups in order, empty ones left out, a subtotal for each
const sbTypes = ["non_comprehensive", "service", "service", "non_comprehensive", "non_comprehensive", "non_comprehensive", "non_comprehensive", "non_comprehensive", "non_comprehensive", "comprehensive", "cec"] as const;
const sbGroups = groupAmc(sbRoad.map((r, i) => ({ ...r, amcType: sbTypes[i], n: i + 1 })));
eq("amc groups: SB Road has Non-Comprehensive (7), Comprehensive (1), Service (2), CEC (1) and no Labour, in that order, rows kept in the order given",
  [sbGroups.map((g) => [g.type, g.rows.length]), sbGroups[0].rows.map((r) => r.n), groupAmc([]).length],
  [[["non_comprehensive", 7], ["comprehensive", 1], ["service", 2], ["cec", 1]], [1, 4, 5, 6, 7, 8, 9], 0]);
eq("amc groups: each subtotal is its rows' sum (in rupees) and the subtotals add up to the branch total",
  [sbGroups.map((g) => g.totals.current / 100), sbGroups.map((g) => g.totals.next / 100), amcTotals(sbGroups.flatMap((g) => g.rows))],
  [
    [32500 + 19125 + 12600 + 14400 + 9450 + 9600 + 8500, 24500, 21000 + 23200, 260624],
    [33500 + 19125 + 12000 + 14400 + 9920 + 9600 + 9500, 24500, 16992 + 22000, 219700],
    { current: 43549900, next: 39123700 },
  ]);
eq("amc years: a contract kept for 2025 and 2026 costs its first amount in 2025-26 and its second in 2026-27, and nothing outside them",
  [2024, 2025, 2026, 2027].map((y) => amountInFy({ fyStartYear: 2025, amountCurrentFy: 100, amountNextFy: 200 }, y)),
  [null, 100, 200, null]);
eq("amc form: bad amounts, impossible dates and an end before the start are refused", [
  okParse(amcInput, { ...amcBase, amountCurrentFy: "12abc" }), okParse(amcInput, { ...amcBase, amountNextFy: "-5" }), okParse(amcInput, { ...amcBase, startDate: "2026-02-31" }),
  okParse(amcInput, { ...amcBase, startDate: "2026-04-01", endDate: "2026-03-31" }), okParse(amcInput, { ...amcBase, startDate: "2026-04-01", endDate: "2026-04-01" }), okParse(amcInput, { ...amcBase, fyStartYear: 1999 }),
], [false, false, false, false, true, false]);
eq("inventory rupees: amounts become paise; bad input is refused", [rupeesToPaise("1,250.50"), rupeesToPaise("₹ 35"), rupeesToPaise(""), rupeesToPaise("1.234"), rupeesToPaise("-5"), rupeesToPaise("abc")], [125050, 3500, null, "invalid", "invalid", "invalid"]);
{
  const b1 = "11111111-1111-4111-8111-111111111111", b2 = "22222222-2222-4222-8222-222222222222", it = "33333333-3333-4333-8333-333333333333";
  eq("inventory transfers: two different branches and a whole quantity of at least 1", [
    okParse(transferInput, { itemId: it, fromBranchId: b1, toBranchId: b2, quantity: "4" }), okParse(transferInput, { itemId: it, fromBranchId: b1, toBranchId: b1, quantity: 4 }),
    okParse(transferInput, { itemId: it, fromBranchId: b1, toBranchId: b2, quantity: 0 }), okParse(transferInput, { itemId: it, fromBranchId: "", toBranchId: b2, quantity: 1 }),
  ], [true, false, false, false]);
}
eq("inventory requests: an item and a whole quantity of at least 1; a reject needs a reason", [
  okParse(requestInput, { itemId: "11111111-1111-4111-8111-111111111111", quantity: "3" }), okParse(requestInput, { itemId: "11111111-1111-4111-8111-111111111111", quantity: 0 }), okParse(requestInput, { itemId: "11111111-1111-4111-8111-111111111111", quantity: 1.5 }),
  okParse(requestDecision, { action: "approve" }), okParse(requestDecision, { action: "reject", reason: "  " }), okParse(requestDecision, { action: "reject", reason: "Out of budget" }),
  okParse(requestDecision, { action: "fulfil" }), okParse(requestDecision, { action: "delete" }),
], [true, false, false, true, false, true, true, false]);
eq("inventory issues: to a hub user or a typed name (one is needed); returns are whole numbers of at least 1", [
  okParse(issueInput, { itemId: "11111111-1111-4111-8111-111111111111", quantity: 2, userId: "11111111-1111-4111-8111-111111111111" }), okParse(issueInput, { itemId: "11111111-1111-4111-8111-111111111111", quantity: 2, name: "Guest speaker", eventName: "AGM" }),
  okParse(issueInput, { itemId: "11111111-1111-4111-8111-111111111111", quantity: 2, userId: "", name: "" }), okParse(issueInput, { itemId: "11111111-1111-4111-8111-111111111111", quantity: -1, name: "X" }),
  okParse(returnInput, { quantity: "2" }), okParse(returnInput, { quantity: 0 }),
], [true, true, false, false, true, false]);
const vendor = (v: Record<string, unknown>) => { const r = vendorInput.safeParse({ name: "ZZ Vendor", ...v }); return r.success ? r.data : "refused"; };
eq("inventory vendors: GSTIN and PAN in their official formats (stored in capitals, spaces dropped); email and phone checked; blanks are empty", [
  (vendor({ gstin: "27abcde1234f1z5", pan: "abcde 1234f" }) as { gstin: string; pan: string }).gstin, (vendor({ pan: "abcde1234f" }) as { pan: string }).pan,
  vendor({ gstin: "27ABCDE1234F1Z" }), vendor({ pan: "ABCD1234F" }), vendor({ email: "not-an-email" }), vendor({ phone: "call me" }),
  (vendor({ email: "", phone: "", gstin: "", pan: "" }) as { email: null; gstin: null }).gstin, vendor({ name: " " }),
], ["27ABCDE1234F1Z5", "ABCDE1234F", "refused", "refused", "refused", "refused", null, "refused"]);
eq("inventory PO numbers: the financial year turns at midnight on 1 April, India time", [
  financialYear(new Date("2027-03-31T18:29:59Z")), financialYear(new Date("2027-03-31T18:30:00Z")), financialYear(new Date("2026-04-01T00:00:00+05:30")),
  financialYear(new Date("2027-01-15T12:00:00Z")), financialYear(new Date("2099-12-31T12:00:00Z")), poPrefix(new Date("2026-10-29T10:00:00Z")),
], ["2026-27", "2027-28", "2026-27", "2026-27", "2099-00", "PO-2026-27-"]);
eq("inventory PO numbers: the next serial of the year, starting at 0001, past 9999, ignoring other years", [
  nextPoNo("PO-2026-27-", null), nextPoNo("PO-2026-27-", "PO-2026-27-0041"), nextPoNo("PO-2026-27-", "PO-2026-27-9999"), nextPoNo("PO-2027-28-", "PO-2026-27-0041"),
], ["PO-2026-27-0001", "PO-2026-27-0042", "PO-2026-27-10000", "PO-2027-28-0001"]);
eq("inventory PO input: a vendor (chosen or typed) and 1-100 lines, each with an item or a description, a quantity and a rate", [
  okParse(poInput, { vendorName: "X", lines: [{ description: "Chairs", quantity: 2, rate: "1500" }] }), okParse(poInput, { vendorId: "11111111-1111-4111-8111-111111111111", lines: [{ itemId: "11111111-1111-4111-8111-111111111111", quantity: 1, rate: "0" }] }),
  okParse(poInput, { lines: [{ description: "Chairs", quantity: 2, rate: "1500" }] }), okParse(poInput, { vendorName: "X", lines: [] }),
  okParse(poInput, { vendorName: "X", lines: [{ quantity: 2, rate: "1" }] }), okParse(poInput, { vendorName: "X", lines: [{ description: "A", quantity: 2, rate: "" }] }),
  okParse(poInput, { vendorName: "X", lines: Array.from({ length: 101 }, () => ({ description: "A", quantity: 1, rate: "1" })) }),
], [true, true, false, false, false, false, false]);
eq("inventory receipts: lines with 0 are dropped; nothing at all is refused unless the order is being closed", [
  (receiveInput.safeParse({ lines: [{ lineId: "11111111-1111-4111-8111-111111111111", quantity: "0" }, { lineId: "11111111-1111-4111-8111-111111111111", quantity: 3 }] }) as { data?: { lines: unknown[] } }).data?.lines.length,
  okParse(receiveInput, { lines: [{ lineId: "11111111-1111-4111-8111-111111111111", quantity: 0 }] }), okParse(receiveInput, { lines: [], close: true }), okParse(receiveInput, { lines: [{ lineId: "11111111-1111-4111-8111-111111111111", quantity: -1 }] }),
], [1, false, true, false]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]), JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]), GIF = Buffer.from("GIF89a....");
const dataUrl = (type: string, b: Buffer) => `data:${type};base64,${b.toString("base64")}`;
const photoResult = (u: string) => { const r = checkPhoto(u); return r.ok ? r.type : r.error; };
eq("inventory photos: JPEG and PNG by their own first bytes; the label is corrected from the bytes; anything else refused", [
  sniffPhoto(PNG), sniffPhoto(JPG), sniffPhoto(GIF), photoResult(dataUrl("image/png", PNG)), photoResult(dataUrl("image/jpeg", JPG)), photoResult(dataUrl("image/jpeg", PNG)),
  photoResult(dataUrl("image/png", GIF)), photoResult(dataUrl("image/gif", GIF)), photoResult("not a data url"),
], ["image/png", "image/jpeg", null, "image/png", "image/jpeg", "image/png", "That file is not really a JPEG or PNG image.", "Only JPEG or PNG photos can be attached.",
  "The photo could not be read. Choose a JPEG or PNG image."]);
eq("inventory photos: at most 2 MB (checked before decoding)", [
  photoResult(dataUrl("image/png", Buffer.concat([PNG, Buffer.alloc(MAX_PHOTO_BYTES - PNG.length)]))), photoResult(dataUrl("image/png", Buffer.concat([PNG, Buffer.alloc(MAX_PHOTO_BYTES)]))),
], ["image/png", "The photo is larger than 2 MB. Choose a smaller one."]);
eq("inventory tickets: a title is needed; the photo is optional and checked; a status is open, in progress or resolved", [
  okParse(ticketInput, { title: "Fan broken" }), okParse(ticketInput, { title: " " }), okParse(ticketInput, { title: "A", photo: dataUrl("image/png", GIF) }), okParse(ticketInput, { title: "A", photo: "" }),
  okParse(ticketUpdate, { status: "in_progress" }), okParse(ticketUpdate, { status: "closed" }),
], [true, false, false, true, true, false]);

// Cab Booking: who gets which role, which application rows stand for each section, each section's menu, and the form rules.
eq("cabs roles: MCCIA Cabs access makes a user; a cab_drivers row a driver; an App Admin of Cabs Admin (with access to it) or the Support Admin an admin", [
  cabRolesFor({ hubRole: "member", userAccess: true, adminAppAdmin: false, isDriver: false }),
  cabRolesFor({ hubRole: "member", userAccess: false, adminAppAdmin: false, isDriver: true }),
  cabRolesFor({ hubRole: "admin", userAccess: true, adminAppAdmin: true, isDriver: false }),
  cabRolesFor({ hubRole: "head_admin", userAccess: false, adminAppAdmin: false, isDriver: false }),
  cabRolesFor({ hubRole: "super_admin", userAccess: false, adminAppAdmin: false, isDriver: false }),
], [["cab_user"], ["cab_driver"], ["cab_user", "cab_admin"], ["cab_user", "cab_admin"], []]);
eq("cabs access: each section is the application whose URL is exactly its path", ["/cabs", "/cabs/", "/cabs/driver", "/cabs/admin", "/cabs/book", "/cabs-old", "https://cabs.example.com/cabs"].map((u) => [
  new RegExp(CABS_USER_URL_PATTERN).test(u), new RegExp(CABS_DRIVER_URL_PATTERN).test(u), new RegExp(CABS_ADMIN_URL_PATTERN).test(u)]),
  [[true, false, false], [true, false, false], [false, true, false], [false, false, true], [false, false, false], [false, false, false], [false, false, false]]);
eq("cabs menus: the rider's 3 tabs, the driver's 4 tabs, 10 admin pages in one flat list, each shown only to its roles (Cabs admins see the driver pages too)", [
  cabNavFor("staff", ["cab_user"]).map((i) => i.label), cabNavFor("driver", ["cab_driver"]).map((i) => i.label), cabNavFor("admin", ["cab_admin"]).map((i) => i.label),
  cabNavFor("admin", ["cab_user", "cab_driver"]).length, cabNavFor("driver", ["cab_user", "cab_admin"]).length, cabNavFor("driver", ["cab_user"]).length, [CAB_NAV.staff.title, CAB_NAV.driver.title, CAB_NAV.admin.title],
], [["Book", "My rides", "Account"], ["Assigned", "Trip", "History", "Profile"], ["Dashboard", "Live Trips", "Pending Requests", "Upcoming Rides", "All Trips", "Drivers", "Vehicles", "Maintenance", "Payments", "Audit Log"], 0, 4, 0, ["MCCIA Cabs", "Cabs Driver", "Cabs Admin"]]);
eq("cabs admin menu: no nested lines; Live Trips carries the live dot, Pending Requests the red count, Drivers the amber login dot", [
  CAB_NAV.admin.items.every((i) => !("children" in i)), CAB_NAV.admin.items.filter((i) => i.live).map((i) => i.label),
  CAB_NAV.admin.items.filter((i) => i.badge).map((i) => `${i.label}:${i.badge}`),
], [true, ["Live Trips"], ["Pending Requests:pending", "Drivers:login"]]);
{
  const now = Date.parse("2026-11-02T04:00:00Z"); // 09:30 in India
  eq("cabs times: a datetime-local value is India time; a full ISO time keeps its own offset; junk is refused", [
    istLocalToDate("2026-11-02T09:30")?.toISOString(), istLocalToDate("2026-11-02T09:30:00Z")?.toISOString(), istLocalToDate("2026-13-02T09:30"), istLocalToDate("tomorrow"), istLocalToDate(""),
  ], ["2026-11-02T04:00:00.000Z", "2026-11-02T09:30:00.000Z", null, null, null]);
  eq("cabs times: a ride starts at least 15 minutes from now (the server allows 5 of them for a form left open), and at most a year ahead", [
    scheduleProblem(new Date(now + 15 * 60_000), now), scheduleProblem(new Date(now + 11 * 60_000), now), scheduleProblem(new Date(now + 9 * 60_000), now), scheduleProblem(new Date(now - 60_000), now),
    scheduleProblem(new Date(now + 86_400_000), now), !!scheduleProblem(new Date(now + 366 * 86_400_000), now),
  ], [null, null, "Please select a future time", "Please select a future time", null, true]);
}
{
  const later = new Date(Date.now() + 2 * 86_400_000 + 5.5 * 3600_000).toISOString().slice(0, 16);
  const v = "11111111-1111-4111-8111-111111111111";
  eq("cabs forms: a ride needs a pickup, a drop-off (200 characters at most) and a future time; notes are optional", [
    okParse(rideInput, { pickup: "Office", dropoff: "Airport", scheduledFor: later }), okParse(rideInput, { pickup: " ", dropoff: "Airport", scheduledFor: later }),
    okParse(rideInput, { pickup: "x".repeat(201), dropoff: "Airport", scheduledFor: later }), okParse(rideInput, { pickup: "Office", dropoff: "Airport", scheduledFor: "2020-01-01T10:00" }),
    rideInput.parse({ pickup: " Office ", dropoff: "Airport", scheduledFor: later, notes: "" }).notes,
  ], [true, false, false, false, null]);
  eq("cabs forms: a number plate is kept in one form; seats are 1 to 50; assigning needs a driver and a vehicle", [
    vehicleInput.parse({ numberPlate: "  mh 12   ab 1234 ", model: "Innova", capacity: "7" }), okParse(vehicleInput, { numberPlate: "MH12AB1234", model: "Innova", capacity: 0 }),
    okParse(assignInput, { driverId: v, vehicleId: v }), okParse(assignInput, { driverId: v }),
  ], [{ numberPlate: "MH 12 AB 1234", model: "Innova", capacity: 7 }, false, true, false]);
  eq("cabs forms: a driver is a name and a phone of 10 to 15 digits (kept as digits); an email is optional (kept lower case); no vehicle of their own", [
    driverInput.parse({ name: " Ravi Patil ", email: " Ravi.Patil@MCCIA.org ", phone: "+91 98765-43210", vehicleId: "" }),
    okParse(driverInput, { name: "Ravi", email: "ravi@x.org", phone: "12345" }), okParse(driverInput, { name: "Ravi", email: "not-an-email", phone: "9876543210" }),
    okParse(driverInput, { name: "", email: "ravi@x.org", phone: "9876543210" }), okParse(driverInput, { userId: v, vehicleId: v }),
    driverInput.parse({ name: "Suresh", phone: "98220 00001" }).email, driverInput.parse({ name: "Suresh", phone: "9822000001", email: "" }).email, okParse(driverInput, { name: "Suresh", email: "s@x.org" }),
  ], [{ name: "Ravi Patil", email: "ravi.patil@mccia.org", phone: "+919876543210" }, false, false, false, false, null, null, false]);
  {
    const fuel = (extra: Record<string, unknown>) => fuelInput.safeParse({ vehicleId: v, fuelledAt: "2026-01-05T09:30", litres: "35.5", cost: "3,550", ...extra });
    const okFuel = fuel({ stationName: " HP Baner " });
    eq("cabs fuel: a vehicle, a time (India, not in the future), litres above 0 with at most 2 decimals, a cost; the station is optional", [
      okFuel.success && [okFuel.data.litres, okFuel.data.cost, okFuel.data.fuelledAt.toISOString(), okFuel.data.stationName], fuel({}).success && fuel({}).data?.stationName,
      fuel({ litres: "0" }).success, fuel({ litres: "12.345" }).success, fuel({ litres: "abc" }).success, fuel({ litres: "1001" }).success,
      fuel({ cost: "" }).success, fuel({ cost: "0" }).success, fuel({ fuelledAt: "2099-01-01T10:00" }).success, fuel({ fuelledAt: "yesterday" }).success, fuel({ vehicleId: "x" }).success,
    ], [["35.5", 355000, "2026-01-05T04:00:00.000Z", "HP Baner"], null, false, false, false, false, false, false, false, false, false]);
  }
  eq("cabs driver login: a phone is matched as typed (digits, + kept) or by its last 10 digits; fewer than 10 or more than 15 digits is no phone", [
    loginPhone(" +91 98765-43210 "), loginPhone("98765 43210"), loginPhone("919876543210"), loginPhone("12345"), loginPhone("1234567890123456"), loginPhone(""),
  ], [{ exact: "+919876543210", last10: "9876543210" }, { exact: "9876543210", last10: "9876543210" }, { exact: "919876543210", last10: "9876543210" }, null, null, null]);
  const ds = [{ id: "a", phone: "+919876543210" }, { id: "b", phone: "9822000001" }, { id: "c", phone: "+919822000002" }, { id: "d", phone: "+449822000002" }];
  eq("cabs driver login: the exact number first; else the one driver ending in the same 10 digits; two such drivers is nobody", [
    pickDriver(ds, loginPhone("+919876543210")!)?.id, pickDriver(ds, loginPhone("98765 43210")!)?.id, pickDriver(ds, loginPhone("+91 98220 00001")!)?.id,
    pickDriver(ds, loginPhone("9822000002")!)?.id ?? null, pickDriver(ds, loginPhone("+449822000002")!)?.id, pickDriver(ds, loginPhone("9000000000")!)?.id ?? null,
  ], ["a", "a", "b", null, "d", null]);
  eq("cabs driver login: the OTP is exactly 6 digits; a session lasts 12 hours, an OTP 24, and 5 wrong tries lock it", [
    ...["847291", " 000042 ", "84729", "8472910", "84a291"].map((otp) => okParse(driverLoginInput, { phone: "9876543210", otp })), DRIVER_SESSION_HOURS, LOGIN_OTP_HOURS, LOGIN_MAX_ATTEMPTS,
  ], [true, true, false, false, false, 12, 24, 5]);
}

{
  const later = new Date(Date.now() + 2 * 86_400_000 + 5.5 * 3600_000).toISOString().slice(0, 16);
  const ride = (extra: Record<string, unknown>) => rideInput.safeParse({ pickup: "Office", dropoff: "Airport", scheduledFor: later, ...extra });
  const parsed = rideInput.parse({ pickup: "Office", dropoff: "Airport", scheduledFor: later, pickup_lat: "18.5204", pickup_lng: 73.8567, dropoffLat: 18.58, dropoffLng: "73.92" });
  eq("cabs coordinates: optional; taken as pickup_lat or pickupLat; both halves of a point or neither; real latitudes and longitudes only", [
    ride({}).success, [parsed.pickupLat, parsed.pickupLng, parsed.dropoffLat, parsed.dropoffLng], ride({ pickupLat: 18.5 }).success, ride({ pickupLat: 91, pickupLng: 73 }).success,
    ride({ dropoffLat: "", dropoffLng: "" }).success,
    Object.values(rideInput.parse({ pickup: "Office", dropoff: "Airport", scheduledFor: later, pickupLat: null, pickupLng: null, dropoffLat: "", dropoffLng: "" })).slice(2, 6),
  ], [true, [18.5204, 73.8567, 18.58, 73.92], false, false, true, [null, null, null, null]]);
  const loc = locationInput.parse({ driver_id: "11111111-1111-4111-8111-111111111111", latitude: 18.52, longitude: 73.85, speed: 42.5, ride_id: "" });
  eq("cabs location: a position with optional accuracy, heading (0 to 360) and speed; any driver_id sent is dropped", [
    loc, locationInput.parse({ latitude: 18.52, longitude: 73.85, accuracy: null, heading: null, speed: null }).heading, okParse(locationInput, { latitude: 18.52 }), okParse(locationInput, { latitude: 18.52, longitude: 73.85, heading: 400 }),
  ], [{ latitude: 18.52, longitude: 73.85, accuracy: null, heading: null, speed: 42.5, rideId: null }, null, false, false]);
  eq("cabs OTP: exactly 4 digits", ["4829", " 0042 ", "482", "48290", "48a9"].map((v) => okParse(otpInput, { otp: v })), [true, true, false, false, false]);
  const now = Date.parse("2026-11-02T04:00:00Z");
  eq("cabs OTP: expires 2 hours after the scheduled time, never sooner than 2 hours from now; 3 tries", [
    otpExpiry(new Date(now + 26 * 3600_000), now).toISOString(), otpExpiry(new Date(now + 30 * 60_000), now).toISOString(), otpExpiry(new Date(now - 3600_000), now).toISOString(), OTP_MAX_ATTEMPTS,
  ], ["2026-11-03T08:00:00.000Z", "2026-11-02T06:30:00.000Z", "2026-11-02T06:00:00.000Z", 3]);
  eq("cabs navigation: Google Maps directions by coordinates, or by the addresses when a ride has none", [
    mapsLink({ text: "Office", lat: 18.5204, lng: 73.8567 }, { text: "Airport", lat: 18.5821, lng: 73.9197 }),
    mapsLink({ text: "MCCIA, Tilak Road", lat: null, lng: null }, { text: "Pune Airport", lat: 18.5821, lng: 73.9197 }),
  ], ["https://www.google.com/maps/dir/?api=1&origin=18.5204%2C73.8567&destination=18.5821%2C73.9197&travelmode=driving",
    "https://www.google.com/maps/dir/?api=1&origin=MCCIA%2C+Tilak+Road&destination=18.5821%2C73.9197&travelmode=driving"]);
}

{
  const v = "11111111-1111-4111-8111-111111111111";
  const m = (extra: Record<string, unknown>) => maintenanceInput.safeParse({ vehicleId: v, type: "service", description: "Oil change", doneAt: "2026-10-30", doneBy: "Garage", ...extra });
  eq("cabs rupees: amounts become paise; empty is none; anything else is refused", [cabRupees("1,250.50"), cabRupees("₹ 35"), cabRupees(""), cabRupees(null), cabRupees("1.234"), cabRupees("-5"), cabRupees("abc"), cabRupees("20000000")],
    [125050, 3500, null, null, "invalid", "invalid", "invalid", "invalid"]);
  eq("cabs maintenance: a vehicle, a type from the list, a description, the date done (a real day) and who did it; cost and next due optional; next due not before it was done", [
    m({}).success, m({ cost: "2,500" }).success && maintenanceInput.parse({ vehicleId: v, type: "repair", description: "Brakes", doneAt: "2026-10-30", doneBy: "Garage", cost: "2,500" }).cost,
    m({ type: "wash" }).success, m({ doneAt: "2026-02-30" }).success, m({ description: " " }).success, m({ nextDueAt: "2026-10-01" }).success, m({ nextDueAt: "2027-04-30" }).success, m({ cost: "abc" }).success,
  ], [true, 250000, false, false, false, false, true, false]);
  eq("cabs costs: an amount is required; distance (up to 2 decimals) and notes optional", [
    costInput.parse({ fare: "850" }), costInput.safeParse({ fare: "" }).success, costInput.parse({ fare: "1,200.50", distanceKm: "18.5" }).distanceKm, costInput.safeParse({ fare: "100", distanceKm: "-3" }).success,
  ], [{ fare: 85000, distanceKm: null, notes: null }, false, 18.5, false]);
  eq("cabs invoices: a branch and a period that ends on or after it starts", [
    invoiceInput.safeParse({ branch: "Pune HQ", periodStart: "2026-10-01", periodEnd: "2026-10-31" }).success, invoiceInput.safeParse({ branch: "Pune HQ", periodStart: "2026-10-31", periodEnd: "2026-10-01" }).success,
    invoiceInput.safeParse({ branch: "", periodStart: "2026-10-01", periodEnd: "2026-10-31" }).success, invoiceInput.safeParse({ branch: "Pune HQ", periodStart: "2026-13-01", periodEnd: "2026-10-31" }).success,
  ], [true, false, false, false]);
}

{
  const day = (d: number) => new Date(Date.now() + d * 86_400_000 + 5.5 * 3600_000).toISOString().slice(0, 10);
  const base = { pickup: "Office", dropoff: "Airport" };
  const now = rideInput.parse({ ...base, tripType: "now" });
  const multi = rideInput.parse({ ...base, tripType: "multiday", scheduledFor: `${day(2)}T09:00`, endsOn: day(4) });
  eq("cabs when: Now needs no time (it is the moment of booking); Schedule needs one; without a type it is Schedule, as before", [
    now.tripType, Math.abs(now.scheduledFor.getTime() - Date.now()) < 5_000, now.endsAt, rideInput.safeParse({ ...base, tripType: "scheduled" }).success,
    rideInput.parse({ ...base, scheduledFor: `${day(1)}T10:00` }).tripType,
  ], ["now", true, null, false, "scheduled"]);
  eq("cabs when: Multi-day runs to the end of its last day (India time), which is a later day than the first, and lasts at most 31 days", [
    multi.endsAt?.toISOString(), rideInput.safeParse({ ...base, tripType: "multiday", scheduledFor: `${day(2)}T09:00` }).success,
    rideInput.safeParse({ ...base, tripType: "multiday", scheduledFor: `${day(5)}T09:00`, endsOn: day(3) }).success,
    rideInput.safeParse({ ...base, tripType: "multiday", scheduledFor: `${day(2)}T09:00`, endsOn: day(40) }).success,
    rideInput.safeParse({ ...base, tripType: "multiday", scheduledFor: `${day(2)}T09:00`, endsOn: day(2) }).success,
  ], [new Date(new Date(`${day(4)}T00:00:00+05:30`).getTime() + 86_399_999).toISOString(), false, false, false, false]);
  eq("cabs stops and passengers: up to 3 stops (each a full point or none); 1 to 20 passengers, 1 by default", [
    rideInput.parse({ ...base, tripType: "now", stops: [{ text: "Bank", lat: 18.5, lng: 73.8 }, { text: "Hotel" }] }).stops,
    rideInput.safeParse({ ...base, tripType: "now", stops: [{ text: "a" }, { text: "b" }, { text: "c" }, { text: "d" }] }).success,
    rideInput.safeParse({ ...base, tripType: "now", stops: [{ text: "a", lat: 18.5 }] }).success, now.passengers,
    rideInput.parse({ ...base, tripType: "now", passengers: "6" }).passengers, rideInput.safeParse({ ...base, tripType: "now", passengers: 0 }).success, rideInput.safeParse({ ...base, tripType: "now", passengers: 21 }).success,
  ], [[{ text: "Bank", lat: 18.5, lng: 73.8 }, { text: "Hotel", lat: null, lng: null }], false, false, 1, 6, false, false]);
  eq("cabs navigation: the route goes through the stops in order", mapsLink({ text: "A", lat: 18.5, lng: 73.8 }, { text: "D", lat: 18.6, lng: 73.9 }, [{ text: "B", lat: 18.55, lng: 73.85 }, { text: "C Road", lat: null, lng: null }]),
    "https://www.google.com/maps/dir/?api=1&origin=18.5%2C73.8&destination=18.6%2C73.9&travelmode=driving&waypoints=18.55%2C73.85%7CC+Road");
}

{
  const names = (t: string) => officesFor(t).map((o) => o.name);
  eq("cabs offices: all six when the box is (almost) empty; those matching the rest of the words after MCCIA / office / cluster; none for anything else", [
    names("").length, names("M").length, names("MCCIA").length, names("office").length, names("mccia hadapsar"), names("Bhosari office"), names("cluster"), names("Pune airport"), names("mccia xyz"),
  ], [6, 6, 6, 6, ["MCCIA Hadapsar Office"], ["MCCIA Bhosari Office"], ["Auto Cluster"], [], []]);
  eq("cabs offices: each has its address and a position; choosing one fills its name and address", [
    MCCIA_OFFICES.every((o) => o.address && Number.isFinite(o.lat) && Number.isFinite(o.lng)), officeText(MCCIA_OFFICES[3]),
  ], [true, "MCCIA Tilak Road Office, Central Chamber, 1023, Tilak Rd, Dadawadi, Shukrawar Peth, Pune, Maharashtra 411002"]);
}

const ssoTests = (async () => {
  const pair = () => {
    const { privateKey, publicKey } = generateKeyPairSync("ed25519");
    return { env: Buffer.from(privateKey.export({ type: "pkcs8", format: "pem" }) as string).toString("base64"), publicPem: publicKey.export({ type: "spki", format: "pem" }) as string };
  };
  const hub = pair();
  const person = { id: "6f1c0a52-3f0e-4c58-9a57-0d5f2d7d9a11", email: "asha@mcciapune.com", name: "Asha Kulkarni" };
  const AUD = "mccia-search";
  // Runs something that should be refused and says why (jose's error code), or "accepted" when it was not.
  const why = async (fn: () => Promise<unknown>) => { try { await fn(); return "accepted"; } catch (e) { return (e as { code?: string }).code ?? String(e); } };

  // Claims
  const T0 = Date.UTC(2026, 9, 27, 12, 0, 0);
  const c = buildClaims({ slug: AUD, user: person, role: "user", now: T0, jti: "fixed-id" });
  eq("sso claims: issuer, audience, subject, email, name, role and a fixed id", { iss: c.iss, aud: c.aud, sub: c.sub, email: c.email, name: c.name, role: c.role, jti: c.jti },
    { iss: "mccia-app-hub", aud: "mccia-search", sub: person.id, email: person.email, name: person.name, role: "user", jti: "fixed-id" });
  eq("sso claims: iat is the time in whole seconds and exp is exactly 60 seconds later", [c.iat, c.exp - c.iat], [T0 / 1000, 60]);
  eq("sso claims: nothing else is in the token (no password, no hub role)", Object.keys(c).sort(), ["aud", "email", "exp", "hub_url", "iat", "iss", "jti", "name", "role", "sub"]);
  eq("sso claims: hub_url says where the hub lives", c.hub_url, process.env.APP_BASE_URL || "https://mccia-apphub.vercel.app");
  eq("sso claims: every token gets its own jti", new Set(Array.from({ length: 500 }, () => buildClaims({ slug: AUD, user: person, role: "user" }).jti)).size, 500);

  // Signing and verifying with the matching public key
  const key = await loadSigningKey(hub.env);
  const token = await signSsoToken(key, buildClaims({ slug: AUD, user: person, role: "user" }));
  const ok1 = await verifySsoToken(token, hub.publicPem, { audience: AUD });
  eq("sso token: three dot-separated parts; header is EdDSA / JWT / hub-1", [token.split(".").length, ok1.header], [3, { alg: "EdDSA", typ: "JWT", kid: "hub-1" }]);
  eq("sso token: verifies with the matching public key and carries the claims", [ok1.claims.iss, ok1.claims.aud, ok1.claims.sub, ok1.claims.email, ok1.claims.name, ok1.claims.role, ok1.claims.exp - ok1.claims.iat],
    [SSO_ISSUER, AUD, person.id, person.email, person.name, "user", 60]);
  eq("sso token: the key id constant is hub-1", SSO_KID, "hub-1");
  eq("sso token: a wrong audience is rejected", await why(() => verifySsoToken(token, hub.publicPem, { audience: "some-other-app" })), "ERR_JWT_CLAIM_VALIDATION_FAILED");
  const old = await signSsoToken(key, buildClaims({ slug: AUD, user: person, role: "user", now: Date.now() - 5 * 60 * 1000 }));
  eq("sso token: an expired token is rejected", await why(() => verifySsoToken(old, hub.publicPem, { audience: AUD })), "ERR_JWT_EXPIRED");
  const fresh = buildClaims({ slug: AUD, user: person, role: "user" });
  const soon = await signSsoToken(key, fresh);
  eq("sso token: valid at 59 seconds, expired at 61", [await why(() => verifySsoToken(soon, hub.publicPem, { audience: AUD, now: new Date((fresh.iat + 59) * 1000) })), await why(() => verifySsoToken(soon, hub.publicPem, { audience: AUD, now: new Date((fresh.iat + 61) * 1000) }))], ["accepted", "ERR_JWT_EXPIRED"]);
  const [h, p, sig] = token.split(".");
  const flipped = (sig[0] === "A" ? "B" : "A") + sig.slice(1);
  eq("sso token: a tampered signature is rejected", await why(() => verifySsoToken(`${h}.${p}.${flipped}`, hub.publicPem, { audience: AUD })), "ERR_JWS_SIGNATURE_VERIFICATION_FAILED");
  const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, "base64url").toString()), role: "admin", email: "someone-else@mcciapune.com" })).toString("base64url");
  eq("sso token: a tampered payload is rejected", await why(() => verifySsoToken(`${h}.${forged}.${sig}`, hub.publicPem, { audience: AUD })), "ERR_JWS_SIGNATURE_VERIFICATION_FAILED");
  const other = pair();
  const strangers = await signSsoToken(await loadSigningKey(other.env), buildClaims({ slug: AUD, user: person, role: "user" }));
  eq("sso token: a token signed by a different key is rejected", await why(() => verifySsoToken(strangers, hub.publicPem, { audience: AUD })), "ERR_JWS_SIGNATURE_VERIFICATION_FAILED");
  eq("sso token: an unsigned (alg none) token is rejected", await why(() => verifySsoToken(`${Buffer.from('{"alg":"none"}').toString("base64url")}.${p}.`, hub.publicPem, { audience: AUD })) === "accepted", false);

  // The key setting
  const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" }) as string;
  const keyCode = async (v: string | undefined) => { try { await loadSigningKey(v); return "loaded"; } catch (e) { return e instanceof SsoConfigError ? e.code : String(e); } };
  eq("sso key: missing or blank is key_missing", [await keyCode(undefined), await keyCode(""), await keyCode("   ")], ["key_missing", "key_missing", "key_missing"]);
  eq("sso key: junk, a bare PEM (not base64) and an RSA key are key_invalid", [await keyCode("not-a-key"), await keyCode(Buffer.from("-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----").toString("base64")), await keyCode(Buffer.from(rsa).toString("base64"))], ["key_invalid", "key_invalid", "key_invalid"]);
  eq("sso key: the error carries only its code, never the key", await (async () => { try { await loadSigningKey(hub.env.slice(0, 40)); } catch (e) { return (e as Error).message; } return ""; })(), "key_invalid");
  eq("sso key: surrounding whitespace and a trailing newline are fine", await keyCode(` ${hub.env}\n`), "loaded");
  eq("sso key: the public key is what the private key makes", createPublicKey(Buffer.from(hub.env, "base64").toString()).export({ type: "spki", format: "pem" }), hub.publicPem);

  // Role mapping
  eq("sso role: App Admins get admin in the token, App Staff staff, everyone else user; no other role exists",
    [ssoTokenRole(true), ssoTokenRole(false), ssoTokenRole(false, true), ssoTokenRole(false, false), [...SSO_ROLES]], ["admin", "user", "staff", "user", ["user", "staff", "admin"]]);
  eq("sso role: someone who is both an App Admin and App Staff gets admin", ssoTokenRole(true, true), "admin");

  // Slug rules
  eq("sso slug: valid ones", ["mccia-search", "ab", "a1", "x-y-z", "a".repeat(40), "app2"].map(slugProblem), [null, null, null, null, null, null]);
  eq("sso slug: too short, too long, capitals, spaces, underscores, edge or double hyphens, empty are all refused",
    ["a", "a".repeat(41), "Mccia", "mccia search", "mccia_search", "-abc", "abc-", "a--b", "", "ab/cd", "é-app"].map((x) => slugProblem(x) !== null), Array(11).fill(true));

  // Callback rules
  const APP = "https://search.mcciapune.com";
  const prod = { production: true }, dev = { production: false };
  eq("sso callback: https on the application's own origin is fine, with a path and a query", [
    callbackProblem("https://search.mcciapune.com/api/sso/callback", APP, prod), callbackProblem("https://search.mcciapune.com", APP, prod), callbackProblem("https://search.mcciapune.com/cb?x=1", APP, prod),
    callbackProblem("https://search.mcciapune.com/cb", "https://search.mcciapune.com/app/home", prod),
  ], [null, null, null, null]);
  eq("sso callback: another host, a subdomain, a different port, a lookalike or the parent domain is refused", [
    "https://evil.example.com/cb", "https://x.search.mcciapune.com/cb", "https://search.mcciapune.com:8443/cb", "https://search.mcciapune.com.evil.com/cb", "https://mcciapune.com/cb",
  ].map((u) => callbackProblem(u, APP, prod) !== null), [true, true, true, true, true]);
  eq("sso callback: http is refused in production, even for localhost", [callbackProblem("http://search.mcciapune.com/cb", "http://search.mcciapune.com", prod) !== null, callbackProblem("http://127.0.0.1:3001/cb", "http://127.0.0.1:3001", prod) !== null, callbackProblem("http://localhost:3001/cb", "http://localhost:3001", prod) !== null], [true, true, true]);
  eq("sso callback: outside production http is allowed only for localhost and 127.0.0.1", [
    callbackProblem("http://127.0.0.1:3001/api/sso/callback", "http://127.0.0.1:3001", dev), callbackProblem("http://localhost:3001/cb", "http://localhost:3001", dev),
    callbackProblem("http://search.mcciapune.com/cb", "http://search.mcciapune.com", dev) !== null, callbackProblem("http://192.168.1.5/cb", "http://192.168.1.5", dev) !== null,
  ], [null, null, true, true]);
  eq("sso callback: a user name or password in it is refused", ["https://user@search.mcciapune.com/cb", "https://user:pw@search.mcciapune.com/cb", "https://:pw@search.mcciapune.com/cb"].map((u) => callbackProblem(u, APP, prod) !== null), [true, true, true]);
  eq("sso callback: a #fragment is refused (even an empty one)", ["https://search.mcciapune.com/cb#x", "https://search.mcciapune.com/cb#"].map((u) => callbackProblem(u, APP, prod) !== null), [true, true]);
  eq("sso callback: not an address, other schemes, and a hub path as the application's address are refused", [
    callbackProblem("/api/sso/callback", APP, prod) !== null, callbackProblem("javascript:alert(1)", APP, prod) !== null, callbackProblem("ftp://search.mcciapune.com/cb", APP, prod) !== null,
    callbackProblem("https://search.mcciapune.com/cb", "/approvals", prod) !== null, callbackProblem("", APP, prod) !== null,
  ], [true, true, true, true, true]);

  // The form's own validation (appInput): the same rules, and the old behaviour when the fields are left out
  const base = { departmentId: "6f1c0a52-3f0e-4c58-9a57-0d5f2d7d9a11", name: "MCCIA Search", url: "https://search.mcciapune.com", icon: "Globe" };
  const msg = (x: unknown) => { const r = appInput.safeParse(x); return r.success ? "ok" : r.error.issues[0].message; };
  const parsed = appInput.parse({ ...base, ssoEnabled: true, ssoSlug: " MCCIA-Search ", ssoCallbackUrl: " https://search.mcciapune.com/api/sso/callback " });
  eq("app form: a valid single sign-on setup is accepted, the slug lowercased and both trimmed", [parsed.ssoEnabled, parsed.ssoSlug, parsed.ssoCallbackUrl], [true, "mccia-search", "https://search.mcciapune.com/api/sso/callback"]);
  eq("app form: single sign-on on needs both a slug and a callback", [msg({ ...base, ssoEnabled: true, ssoCallbackUrl: "https://search.mcciapune.com/cb" }).startsWith("Enter an SSO slug"), msg({ ...base, ssoEnabled: true, ssoSlug: "mccia-search" }).startsWith("Enter the callback"), msg({ ...base, ssoEnabled: true, ssoSlug: "", ssoCallbackUrl: "" }).startsWith("Enter an SSO slug")], [true, true, true]);
  eq("app form: a cross-origin callback is refused", msg({ ...base, ssoEnabled: true, ssoSlug: "mccia-search", ssoCallbackUrl: "https://evil.example.com/cb" }).includes("same site"), true);
  eq("app form: a bad slug is refused", msg({ ...base, ssoEnabled: true, ssoSlug: "Bad Slug!", ssoCallbackUrl: "https://search.mcciapune.com/cb" }).includes("SSO slug"), true);
  const legacy = appInput.parse(base);
  eq("app form: an older form that sends no single sign-on fields leaves them alone (undefined, not erased)", [legacy.ssoEnabled, legacy.ssoSlug, legacy.ssoCallbackUrl], [undefined, undefined, undefined]);
  eq("app form: single sign-on off needs neither, and empty strings become null", (() => { const r = appInput.parse({ ...base, ssoEnabled: false, ssoSlug: "", ssoCallbackUrl: "" }); return [r.ssoEnabled, r.ssoSlug, r.ssoCallbackUrl]; })(), [false, null, null]);

  // The hand-off page
  const nonce = "bm9uY2U=";
  const html = autoPostHtml({ callback: 'https://search.mcciapune.com/api/sso/callback?a=1&b="2"', token: "aaa.bbb.ccc", appName: 'Search <b>"x"</b>', nonce });
  eq("sso page: a POST form to the callback with one hidden token field, an auto-submit script with the nonce, and a noscript button", [
    /<form id="sso" method="post" action="https:\/\/search\.mcciapune\.com\/api\/sso\/callback\?a=1&amp;b=&quot;2&quot;">/.test(html),
    (html.match(/<input /g) ?? []).length, html.includes('<input type="hidden" name="token" value="aaa.bbb.ccc">'),
    html.includes(`<script nonce="${nonce}">setTimeout(function(){document.getElementById("sso").submit();},100);</script>`), /<noscript>[\s\S]*<button type="submit">/.test(html),
  ], [true, 1, true, true, true]);
  eq("sso page: the signing-in screen shows the MCCIA logo, the app's name and a spinner, with its one style under the nonce", [
    html.includes('<img class="logo" src="/mccia-logo.png" alt="MCCIA">'), html.includes("Signing you in to Search &lt;b&gt;&quot;x&quot;&lt;/b&gt;…"), html.includes('class="spin"'), html.includes(`<style nonce="${nonce}">`),
  ], [true, true, true, true]);
  eq("sso page: the application's name cannot inject markup", html.includes("<b>") || html.includes('"x"</b>'), false);
  const hd = launchHeaders("https://search.mcciapune.com", nonce);
  eq("sso page headers: never cached, no referrer, never framed, and a policy of nothing but this script and style, the hub's own images and one form target", [
    hd["Cache-Control"], hd["Referrer-Policy"], hd["X-Frame-Options"], hd["Content-Security-Policy"],
  ], ["no-store", "no-referrer", "DENY", `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; img-src 'self'; form-action https://search.mcciapune.com; base-uri 'none'; frame-ancestors 'none'`]);
  eq("sso page: the refusal page says exactly what was asked and links back to the hub", [
    messageHtml("No access", "You don't have access to this app. Ask your administrator.", true).includes("You don't have access to this app. Ask your administrator."),
    messageHtml("No access", "x", true).includes('<a href="/">'), messageHtml("No access", "x").includes("<a "),
  ], [true, true, false]);

  // Sign-in round trip: /launch/<slug> is a safe place to come back to after signing in
  eq("sso sign-in: /login?next=/launch/<slug> sends the person back to the launch address", [safeNext("/launch/mccia-search"), safeNext("//evil.com"), safeNext("https://evil.com")], ["/launch/mccia-search", "/", "/"]);
  // Browsers drop tabs and line breaks from an address: /<tab>/evil.com would open evil.com. Every such character is refused.
  eq("safe next: whitespace, control characters and backslashes never pass",
    ["/\t/evil.com", "/\n/evil.com", "/\r/evil.com", "/ /evil.com", "/\x00x", "/\x7f", "/\\evil.com", "/a\\b", "/ /evil.com"].map(safeNext), Array(9).fill("/"));
  eq("safe next: ordinary paths still pass", ["/", "/approvals/review/hr/pending?x=1", "/administrator/people", "/a%20b"].map(safeNext), ["/", "/approvals/review/hr/pending?x=1", "/administrator/people", "/a%20b"]);
})();


// ---- IVR-CRM: roles and menus, phone numbers, call outcomes and stages, Smartflo payloads, import column detection and agent matching ----
{
  const roles = (hubRole: string, userAccess: boolean, adminAccess: boolean) => ivrRolesFor({ hubRole, userAccess, adminAccess });
  eq("ivr roles: given IVR-CRM = ivr_agent only", roles("member", true, false), ["ivr_agent"]);
  eq("ivr roles: given IVR-CRM Admin = ivr_admin, whatever the hub role (a plain member or staff too)", [roles("member", false, true), roles("dept_lead", false, true), roles("admin", false, true)], [["ivr_admin"], ["ivr_admin"], ["ivr_admin"]]);
  eq("ivr roles: both applications = agent and admin", roles("member", true, true), ["ivr_agent", "ivr_admin"]);
  eq("ivr roles: nothing given = no role, even for a hub Admin or Super Admin", [roles("member", false, false), roles("admin", false, false), roles("super_admin", false, false)], [[], [], []]);
  eq("ivr roles: the Support Admin (head_admin) holds all three, ivr_super_admin only through head_admin", roles("head_admin", false, false), ["ivr_agent", "ivr_admin", "ivr_super_admin"]);
  eq("ivr roles: having both applications never makes ivr_super_admin (only head_admin does)", [roles("admin", true, true), roles("super_admin", true, true)].some((r) => r.includes("ivr_super_admin")), false);
  eq("ivr effective role: the highest one held", [ivrEffectiveRole(["ivr_agent"]), ivrEffectiveRole(["ivr_agent", "ivr_admin"]), ivrEffectiveRole(["ivr_agent", "ivr_admin", "ivr_super_admin"]), ivrEffectiveRole([])], ["agent", "admin", "super_admin", null]);
  eq("ivr sections: /ivr needs ivr_agent; /ivr/admin needs ivr_admin or ivr_super_admin", [IVR_SECTION_ROLES.agent, IVR_SECTION_ROLES.admin], [["ivr_agent"], ["ivr_admin", "ivr_super_admin"]]);
  const labels = (section: "agent" | "admin", r: Parameters<typeof ivrNavFor>[1]) => ivrNavFor(section, r).map((i) => i.label).join("|");
  eq("ivr menu: agents get their four pages", labels("agent", ["ivr_agent"]), "Call queue|My calls|Pipeline|Connections");
  eq("ivr menu: an IVR admin gets no Integrations", labels("admin", ["ivr_admin"]).includes("Integrations"), false);
  eq("ivr menu: the Support Admin gets Integrations, last", labels("admin", ["ivr_agent", "ivr_admin", "ivr_super_admin"]).endsWith("|Integrations"), true);
  eq("ivr menu: no role, no menu", [labels("agent", []), labels("admin", ["ivr_agent"])], ["", ""]);
  eq("ivr menu: every line is a page of its own section", [IVR_NAV.agent.items.every((i) => i.href === "/ivr" || (i.href.startsWith("/ivr/") && !i.href.startsWith("/ivr/admin"))), IVR_NAV.admin.items.every((i) => i.href.startsWith("/ivr/admin"))], [true, true]);
  const re = (p: string) => (u: string) => new RegExp(p).test(u);
  eq("ivr applications: IVR-CRM is /ivr (with or without the slash), nothing else", ["/ivr", "/ivr/", "/ivr/admin", "/ivrx", "/ivr/calls"].map(re(IVR_USER_URL_PATTERN)), [true, true, false, false, false]);
  eq("ivr applications: IVR-CRM Admin is /ivr/admin only", ["/ivr/admin", "/ivr/admin/", "/ivr", "/ivr/admin/members"].map(re(IVR_ADMIN_URL_PATTERN)), [true, true, false, false]);

  eq("ivr phone: Indian numbers in any common shape become +91…", ["9876543210", "+91 98765 43210", "09876543210", "919876543210", "98765-43210", "9876543210.0"].map(ivrPhone), Array(6).fill("+919876543210"));
  eq("ivr phone: not a phone number = null", ["", null, undefined, "12345", "abc", "+1"].map(ivrPhone), Array(6).fill(null));
  eq("ivr phone: masked and formatted for lists", [ivrMaskPhone("+919876543210"), ivrFormatPhone("+919876543210")], ["+91 98•••• 3210", "+91 98765 43210"]);

  eq("ivr outcome: answered by status or by talk time", [ivrOutcome("answered", null, 0), ivrOutcome("missed", null, 12)], ["answered", "answered"]);
  eq("ivr outcome: from the hang-up cause", [ivrOutcome("missed", "USER_BUSY", 0), ivrOutcome("missed", "UNALLOCATED_NUMBER", 0), ivrOutcome("missed", "SUBSCRIBER_ABSENT", 0), ivrOutcome("missed", "NORMAL_TEMPORARY_FAILURE", 0), ivrOutcome("missed", "NO_ANSWER", 0)], ["busy", "invalid", "switched_off", "failed", "not_answered"]);
  eq("ivr outcome: a call still going has none yet", ivrOutcome("ongoing", null, 0), null);

  eq("ivr stage: an answered call connects the member", [ivrNextStage("new", { outcome: "answered", direction: "outbound" }), ivrNextStage("attempted", { outcome: "answered", direction: "inbound" })], ["connected", "connected"]);
  eq("ivr stage: an unanswered outbound call moves New to Attempted, and only New", [ivrNextStage("new", { outcome: "not_answered", direction: "outbound" }), ivrNextStage("connected", { outcome: "busy", direction: "outbound" })], ["attempted", "connected"]);
  eq("ivr stage: an unanswered inbound call changes nothing", ivrNextStage("new", { outcome: "not_answered", direction: "inbound" }), "new");
  eq("ivr stage: closed stays closed, whatever the call", [ivrNextStage("closed", { outcome: "answered", direction: "outbound" }), ivrNextStage("closed", { outcome: "not_answered", direction: "outbound" })], ["closed", "closed"]);
  eq("ivr stage: the queue holds New and Attempted members", IVR_OPEN_STAGES, ["new", "attempted"]);

  eq("ivr smartflo time: 'YYYY-MM-DD HH:mm:ss' is India time; epoch seconds and ISO also read", [ivrSfTime("2026-10-31 10:00:00")?.toISOString(), ivrSfTime("1793433600")?.toISOString(), ivrSfTime("2026-10-31T04:30:00Z")?.toISOString(), ivrSfTime("not a time")],
    ["2026-10-31T04:30:00.000Z", new Date(1793433600 * 1000).toISOString(), "2026-10-31T04:30:00.000Z", null]);
  const hook = ivrWebhook({ $call_id: "c-1", direction: "inbound", customer_number: "+919876543210", call_to_number: "+912071000000", answered_agent_number: "+919800000101",
    start_stamp: "2026-10-31 10:00:00", end_stamp: "2026-10-31 10:01:30", duration: "90", billsec: "75", call_status: "answered", digits_dialed: ["1", "2"],
    custom_identifier: JSON.stringify({ dr: "0123456789abcdef0123456789abcdef" }) });
  eq("ivr webhook: a finished answered call, with '$' keys, the agent's number, the menu keys and the line it came in on", hook && [hook.callId, hook.status, hook.direction, hook.agentNumber, hook.dtmf, hook.didNumber, hook.answeredSec, hook.durationSec],
    ["c-1", "answered", "inbound", "+919800000101", "12", "+912071000000", 75, 90]);
  eq("ivr webhook: the Call button's dial request id comes back with its dashes", hook?.dialRequestId, "01234567-89ab-cdef-0123-456789abcdef");
  eq("ivr webhook: no end time and no duration = still ringing (ongoing)", ivrWebhook({ call_id: "c-2", customer_number: "+919876543210", start_stamp: "2026-10-31 10:00:00" })?.status, "ongoing");
  eq("ivr webhook: without a call id or a caller's number it is stored, not merged (null)", [ivrWebhook({ call_id: "c-3" }), ivrWebhook({ customer_number: "1", start_stamp: "2026-10-31 10:00:00" })], [null, null]);
  // Smartflo's real hang-up payload carries uuid, call_id, direction and billsec, and may have no start time, no duration and no event name.
  // The production payload (numbers as Smartflo sent them): caller in caller_id_number, customer_number and did_number empty, a softphone answer.
  const prod = ivrWebhook({ uuid: "u-prod", call_id: "c-prod", direction: "inbound", caller_id_number: "9004768014", customer_number: null, did_number: null,
    answered_agent_number: "0607128930025", start_stamp: "2026-11-02 11:00:00", end_stamp: "2026-11-02 11:01:00", duration: "60", billsec: "48" });
  eq("ivr webhook: production payload: the caller comes from caller_id_number, no line, the softphone extension as the agent number",
    prod && [prod.customerNumber, ivrPhone(prod.customerNumber), prod.didNumber, prod.agentNumber, prod.status, prod.durationSec, prod.answeredSec],
    ["9004768014", "+919004768014", null, "0607128930025", "answered", 60, 48]);
  eq("ivr webhook: inbound prefers caller_id_number over customer_number; outbound the other way round",
    [ivrWebhook({ call_id: "i", direction: "inbound", caller_id_number: "9004768014", customer_number: "9999999999", billsec: "1" })?.customerNumber,
      ivrWebhook({ call_id: "o", direction: "outbound", caller_id_number: "02071000000", customer_number: "9004768014", billsec: "1" })?.customerNumber],
    ["9004768014", "9004768014"]);
  const ctx = ivrAgentCtx([{ id: "sf-9", extension: null, number: null, mappedUserId: null }], [{ id: "u-ext", phone: "+919800000101", smartfloAgentId: null, ext: "0607128930025" }, { id: "u-other", phone: "+919800000102", smartfloAgentId: null, ext: "0607128930003" }]);
  eq("ivr agent match: answered_agent_number 0607128930025 is the agent whose softphone extension it is",
    [ivrResolveAgent(ctx, { agentId: null, agentNumber: prod?.agentNumber ?? null }).userId, ivrResolveAgent(ctx, { agentId: null, agentNumber: "0607128930099" }).userId, ivrResolveAgent(ctx, { agentId: null, agentNumber: "+91 98000 00102" }).userId],
    ["u-ext", null, "u-other"]);
  // Production: the profiles hold Smartflo agent ids (050...), ivr_smartflo_agents holds extensions (060...); same seat, different prefix.
  const tails = ivrAgentCtx(
    [{ id: "sf-22", extension: "0607128930022", number: null, mappedUserId: "u-22" }, { id: "sf-x", extension: "0607128930099", number: null, mappedUserId: null }],
    [{ id: "u-20", phone: null, smartfloAgentId: "0507128930020", ext: null }, { id: "u-22", phone: null, smartfloAgentId: "0507128930022", ext: null }]);
  const who = (n: string) => ivrResolveAgent(tails, { agentId: null, agentNumber: n }).userId;
  eq("ivr agent match: an extension matches the agent id or extension it shares its last 10 digits with",
    [who("0607128930020"), who("0507128930022"), who("0607128930022")], ["u-20", "u-22", "u-22"]);
  eq("ivr agent match: a seat nobody holds (0607128930025 here), an unmapped Smartflo agent, or a tail two people share matches nobody",
    [who("0607128930025"), who("0507128930099"), ivrResolveAgent(ivrAgentCtx([{ id: "0507128930020", extension: null, number: null, mappedUserId: "a" }, { id: "0807128930020", extension: null, number: null, mappedUserId: "b" }], []), { agentId: null, agentNumber: "0607128930020" }).userId],
    [null, null, null]);
  // Production as it stands: both profiles hold softphone_extension "0" (only Smartflo's prefix), the agents are mapped (or only named in a profile).
  const prodAgents = ivrAgentCtx(
    [{ id: "0507128930020", extension: "0607128930003", number: "+918329115020", mappedUserId: "u-aish" }, { id: "0507128930022", extension: "0607128930004", number: "+919850588380", mappedUserId: null }],
    [{ id: "u-aish", phone: null, smartfloAgentId: "0507128930020", ext: "0" }, { id: "u-sonal", phone: "+919850588381", smartfloAgentId: "0507128930022", ext: "0" }, { id: "u-x", phone: "+919000000999", smartfloAgentId: null, ext: "0" }]);
  const prodWho = (n: string) => ivrResolveAgent(prodAgents, { agentId: null, agentNumber: n });
  eq("ivr agent match: id exactly, then last 10 of the agent id, the agent's number, the caller's phone; an extension of '0' matches nothing",
    [prodWho("0507128930020").userId, prodWho("0607128930020").userId, prodWho("0607128930022").userId, prodWho("08329115020").userId, prodWho("+91 98505 88380").userId, prodWho("9000000999").userId, prodWho("0").userId],
    ["u-aish", "u-aish", "u-sonal", "u-aish", "u-sonal", "u-x", null]);
  eq("ivr agent match: an agent row without mapped_user_id belongs to the profile that names it, and the call keeps that agent id",
    prodWho("0607128930022"), { userId: "u-sonal", agentId: "0507128930022" });
  eq("ivr agent match: 0607128930025 is none of these seats", prodWho("0607128930025"), { userId: null, agentId: null });
  const real = ivrWebhook({ uuid: "6ae83af08ccef", call_id: "HYD7-T12-1793604336.78319", direction: "inbound", caller_id_number: "+919876543210", billsec: "42", end_stamp: "2026-11-02 10:05:00", call_status: "answered" });
  eq("ivr webhook: a real hang-up payload (no start time, no duration) is a finished call: length from billsec, start = end less the length",
    real && [real.callId, real.status, real.answeredSec, real.durationSec, real.startedAt.toISOString()], ["HYD7-T12-1793604336.78319", "answered", 42, 42, "2026-11-02T04:34:18.000Z"]);
  const bare = ivrWebhook({ call_id: "c-5", caller_id_number: "+919876543210", billsec: "0", hangup_cause: "NO_ANSWER" }, new Date("2026-11-02T05:00:00Z"));
  eq("ivr webhook: no time at all: it started when it arrived (less its length), and a hang-up cause means finished", bare && [bare.startedAt.toISOString(), bare.status !== "ongoing"], ["2026-11-02T05:00:00.000Z", true]);
  eq("ivr webhook event: a named trigger is kept; otherwise worked out from the payload",
    [ivrEvent({ $trigger: "call_hangup" }), ivrEvent({ uuid: "u", call_id: "c", billsec: "10" }), ivrEvent({ call_id: "c", hangup_cause: "NORMAL_CLEARING" }), ivrEvent({ call_id: "c", answered_agent_number: "+91..." }), ivrEvent({ uuid: "u", call_id: "c", direction: "inbound" }), ivrEvent({ call_id: "c", billsec: "0", duration: "0", end_stamp: "" })],
    ["call_hangup", "hangup", "hangup", "received", "received", "received"]);
  const ringing = { uuid: "u-r", call_id: "c-r", direction: "inbound", caller_id_number: "9004768014", answered_agent_number: "0607128930025", start_stamp: "2026-11-02 11:00:00", billsec: "0", duration: "0" };
  eq("ivr webhook status: 'received' is ongoing, never missed (billsec 0 while it rings, named or not)",
    [ivrWebhook(ringing)?.status, ivrWebhook({ ...ringing, trigger: "received" })?.status, ivrWebhook({ ...ringing, trigger: "received", billsec: "30", end_stamp: "2026-11-02 11:01:00" })?.status], ["ongoing", "ongoing", "ongoing"]);
  eq("ivr webhook status: a hang-up with talk time is answered, without it missed (whatever call_status says)",
    [ivrWebhook({ ...ringing, end_stamp: "2026-11-02 11:01:00", billsec: "48", duration: "60" })?.status, ivrWebhook({ ...ringing, end_stamp: "2026-11-02 11:00:40", duration: "40" })?.status,
      ivrWebhook({ ...ringing, trigger: "hangup", billsec: "0", call_status: "answered" })?.status], ["answered", "missed", "missed"]);
  eq("ivr webhook: a dial request id that is not ours is ignored", ivrWebhook({ call_id: "c-4", customer_number: "1", start_stamp: "2026-10-31 10:00:00", custom_identifier: "{\"dr\":\"../../etc\"}" })?.dialRequestId, null);
  const cdr = ivrCdr({ call_id: "r-1", client_number: "+919876543210", date: "2026-10-31", time: "11:00:00", direction: "outbound", status: "missed", answered_seconds: "0", hangup_cause: "USER_BUSY", agent_number: "+919800000101" });
  eq("ivr call record: an outbound missed call from the call records API", cdr && [cdr.callId, cdr.direction, cdr.status, cdr.hangupCause, cdr.startedAt.toISOString()], ["r-1", "outbound", "missed", "USER_BUSY", "2026-10-31T05:30:00.000Z"]);
  eq("ivr call record: without a number or a time it is skipped", ivrCdr({ call_id: "r-2", date: "2026-10-31" }), null);
  eq("ivr smartflo users: only users with an agent profile are agents", [ivrSfAgent({ agent: { id: "77", name: "Asha", follow_me_number: "+919800000101" }, extension: "060123456", login_id: "a@x.in" }), ivrSfAgent({ name: "No agent" })],
    [{ id: "77", name: "Asha", number: "+919800000101", extension: "060123456", loginId: "a@x.in" }, null]);
  eq("ivr live calls: direction 2 is outbound, and the agent is the source", ivrLive({ call_id: "l-1", direction: 2, source: "+919800000101", destination: "+919876543210", customer_number: "+919876543210" })?.agentNumber, "+919800000101");

  const headers = ["Member Name", "Mobile", "Email", "Organisation", "Member Code", "Call Category", "Agent Email"];
  const sample = [["Sunil", "9876543210", "s@x.in", "Kulkarni Tools", "M-1", "Membership", "asha@mccia.in"], ["Priya", "9876543211", "p@x.in", "Foods", "M-2", "Proforma invoice", "asha@mccia.in"], ["Rakesh", "9876543212", "", "Traders", "M-3", "Hall booking", "bala@mccia.in"]];
  const det = ivrDetect(headers, sample).mapping;
  eq("ivr import: columns are recognised from their headings", [det.name, det.phone, det.email, det.company, det.memberCode, det.category, det.agentEmail], [0, 1, 2, 3, 4, 5, 6]);
  eq("ivr import: 'Agent Email' is the agent's, never the member's email", det.email !== 6 && det.agentEmail === 6, true);
  eq("ivr import: a mapping from the browser is cleaned (out-of-range or junk columns dropped)", [ivrSanitize({ phone: 1, name: 99, email: "x" }, 3).phone, ivrSanitize({ phone: 1, name: 99 }, 3).name, ivrSanitize("junk", 3).phone], [1, null, null]);
  const index = ivrAgentIndex(
    [{ id: "u-a", name: "Asha Patil", email: "asha@mccia.in", phone: "+919800000101", smartfloAgentId: "77" }, { id: "u-b", name: "Bala Rao", email: "shared@mccia.in", phone: "+919800000102", smartfloAgentId: null }, { id: "u-c", name: "Chitra Rao", email: "shared@mccia.in", phone: null, smartfloAgentId: null }],
    [{ id: "77", name: "Asha", number: "+919800000101", extension: "060111", email: "asha@mccia.in", mappedUserId: "u-a" }],
  );
  const m = (input: Parameters<typeof ivrMatch>[1]) => { const r = ivrMatch(index, input); return [r.status, r.userId]; };
  eq("ivr import agent: by Smartflo agent id or extension", [m({ agentRef: "77" }), m({ agentRef: "060111" })], [["matched", "u-a"], ["matched", "u-a"]]);
  eq("ivr import agent: by the agent's phone, in any shape", m({ agentPhone: "98000 00102" }), ["matched", "u-b"]);
  eq("ivr import agent: by a unique email", m({ agentEmail: "ASHA@mccia.in" }), ["matched", "u-a"]);
  eq("ivr import agent: an email two people share is never guessed", m({ agentEmail: "shared@mccia.in" })[0], "ambiguous");
  eq("ivr import agent: by name; a surname two people share is not settled", [m({ agentName: "Asha Patil" }), m({ agentName: "Rao" })[0]], [["matched", "u-a"], "ambiguous"]);
  eq("ivr import agent: nobody named = unmatched (the allocation rules decide)", m({}), ["unmatched", null]);

  const day = ivrDayStart(new Date("2026-10-31T20:00:00Z")); // 1:30 am on 1 November in India
  eq("ivr time: the India day starts at 00:00 IST (18:30 UTC the evening before)", [day.toISOString(), ivrDateStr(day)], ["2026-10-31T18:30:00.000Z", "2026-11-01"]);
  eq("ivr time: durations as people read them", [0, 45, 125, 3725].map(ivrDuration), ["0s", "45s", "2m 05s", "1h 02m"]);
  const custom = ivrRange({ range: "custom", from: "2026-10-01", to: "2026-10-07" });
  eq("ivr time: a custom range includes its last day (to is exclusive)", [custom.fromStr, custom.toStr, (custom.to.getTime() - custom.from.getTime()) / 86_400_000], ["2026-10-01", "2026-10-07", 7]);
  eq("ivr time: a range that ends before it starts falls back to today", ivrRange({ range: "custom", from: "2026-10-07", to: "2026-10-01" }).fromStr === ivrRange({}).fromStr, true);
  eq("ivr time: a week is the last seven days, today included", ivrDateStr(ivrAddDays(ivrRange({ range: "week" }).to, -7)) === ivrRange({ range: "week" }).fromStr, true);
  eq("ivr list addresses: a change keeps the other filters, null removes one", [ivrQs({ stage: "new", q: "sun" }, { lead: "x" }), ivrQs({ stage: "new", lead: "x" }, { lead: null })], ["?stage=new&q=sun&lead=x", "?stage=new"]);
  eq("ivr class names: empty parts are skipped", ivrCx("a", false, null, undefined, "b"), "a b");
}


{
  // DesignDesk: roles and menus
  const roles = (hubRole: string, teamAccess: boolean, adminAccess: boolean, adminAppAdmin = false, adminAppStaff = !adminAppAdmin) => designRolesFor({ hubRole, teamAccess, adminAccess, adminAppAdmin, adminAppStaff });
  eq("design roles: Design Team Forms makes a requester; Design Admin + App Staff a designer", [roles("member", true, false), roles("member", false, true), roles("admin", false, false)], [["design_requester"], ["design_member"], []]);
  eq("design roles: given Design Admin but neither App Admin nor App Staff: no role; App Staff without the app: none either", [roles("member", false, true, false, false), roles("member", true, true, false, false), roles("member", false, false, false, true)], [[], ["design_requester"], []]);
  eq("design roles: an App Admin of Design Admin (who holds it) is a lead; App Admin without the app is not", [roles("member", false, true, true), roles("member", false, false, true)], [["design_member", "design_lead"], []]);
  const NON_HEAD = ["member", "dept_lead", "admin", "super_admin", "hr_admin", "expense_admin"];
  eq("design roles: the hub role makes no difference: Design Admin + App Admin = lead, + App Staff = member, for every hub role but the Support Admin",
    NON_HEAD.map((r) => [roles(r, false, true, true), roles(r, false, true, false, true)]), NON_HEAD.map(() => [["design_member", "design_lead"], ["design_member"]]));
  eq("design roles: the Support Admin holds all four", roles("head_admin", false, false), ["design_requester", "design_member", "design_lead", "design_super_admin"]);
  eq("design menus: requesters get the request pages only", [designNavFor("requester", ["design_requester"]).map((i) => i.href), designNavFor("admin", ["design_requester"]).length], [["/design/request", "/design/my-requests", "/design/campaigns"], 0]);
  eq("design menus: a member sees the board, library and calendar, not the leads' pages", designNavFor("admin", ["design_member"]).map((i) => i.label), ["Dashboard", "Board", "All Tickets", "Library", "Calendar"]);
  eq("design menus: a lead also gets Pending Review, Workload, Reports and Settings", designNavFor("admin", ["design_member", "design_lead"]).map((i) => i.label), ["Dashboard", "Pending Review", "Board", "All Tickets", "Library", "Calendar", "Workload", "Reports", "Settings"]);
  eq("design apps: the two URLs, and nothing else matches", ["/design", "/design/", "/design/admin", "/design/request", "/designs"].map((u) => [new RegExp(DESIGN_TEAM_URL_PATTERN).test(u), new RegExp(DESIGN_ADMIN_URL_PATTERN).test(u)]), [[true, false], [true, false], [false, true], [false, false], [false, false]]);
  eq("design leads: a lead or the Support Admin", [designIsLead(["design_lead"]), designIsLead(["design_super_admin"]), designIsLead(["design_member"])], [true, true, false]);

  // The working calendar (November 2026: Saturdays 7th = 1st, 14th = 2nd, 21st = 3rd, 28th = 4th; August 2026 has a 5th, the 29th)
  eq(
    "design working days: Monday to Friday always; 1st and 3rd Saturdays yes; 2nd, 4th and 5th Saturdays no; Sundays never",
    ["2026-11-16", "2026-11-20", "2026-11-07", "2026-11-14", "2026-11-21", "2026-11-28", "2026-08-29", "2026-11-08", "2026-11-15"].map((d) => designIsWorking(d)),
    [true, true, true, false, true, false, false, false, false],
  );
  eq("design working days: a holiday is never a working day (a weekday or a working Saturday)", [designIsWorking("2026-11-18", new Set(["2026-11-18"])), designIsWorking("2026-11-21", new Set(["2026-11-21"])), designIsWorking("2026-11-19", new Set(["2026-11-18"]))], [false, false, true]);
  eq("design working days: a moment is taken on the IST calendar (Saturday 00:30 IST is Friday evening UTC)", [designIsWorking(designIst("2026-11-14", 0, 30)), designIsWorking(designIst("2026-11-21", 0, 30))], [false, true]);

  // The 48-hour buffer: the same time two working days on, from the first working moment
  const at = (day: string, h: number, m = 0) => designIst(day, h, m).toISOString();
  const earliest = (day: string, h: number, m = 0, hol: string[] = []) => designEarliest(designIst(day, h, m), DESIGN_SCHEDULE, new Set(hol)).toISOString();
  eq("design buffer: opened Monday 10:00 → Wednesday 10:00", earliest("2026-11-16", 10), at("2026-11-18", 10));
  eq("design buffer: opened Friday 17:00 before an off Saturday (2nd) → the weekend skipped → Tuesday 17:00", earliest("2026-11-13", 17), at("2026-11-17", 17));
  eq("design buffer: opened Friday 17:00 before a working Saturday (3rd) → Monday 17:00", earliest("2026-11-20", 17), at("2026-11-23", 17));
  eq("design buffer: opened on a working Saturday (3rd) at 11:00 → counted from there, Sunday skipped → Tuesday 11:00", earliest("2026-11-21", 11), at("2026-11-24", 11));
  eq("design buffer: opened out of hours (Sunday afternoon, Monday 20:30, Tuesday 08:00) counts from the next opening", [earliest("2026-11-15", 15), earliest("2026-11-16", 20, 30), earliest("2026-11-17", 8)], [at("2026-11-18", 10), at("2026-11-19", 10), at("2026-11-19", 10)]);
  eq("design buffer: a holiday on the way adds a day", earliest("2026-11-16", 10, 0, ["2026-11-17"]), at("2026-11-19", 10));
  const minDay = (day: string, h: number, m = 0) => designMinDelivery(designIst(day, h, m), DESIGN_SCHEDULE, new Set());
  eq(
    "design buffer: the first date allowed is the first working day due (18:00) on or after the earliest moment",
    [minDay("2026-11-16", 10), minDay("2026-11-16", 17, 59), minDay("2026-11-16", 18, 30), minDay("2026-11-13", 17), minDay("2026-11-13", 18, 30), minDay("2026-11-20", 18, 30)],
    ["2026-11-18", "2026-11-18", "2026-11-19", "2026-11-17", "2026-11-18", "2026-11-24"],
  );

  // Priority from the delivery date, in working days (never Urgent: under 48 working hours cannot be asked for)
  eq(
    "design priority: up to 3 working days High, up to 10 Normal, beyond Low (counted from Monday 16 Nov; the 3rd Saturday counts, the 4th does not)",
    ["2026-11-18", "2026-11-19", "2026-11-20", "2026-11-27", "2026-11-30", "2026-12-31"].map((d) => [designDaysUntil(d, "2026-11-16"), designPriority(d, "2026-11-16")]),
    [[2, "high"], [3, "high"], [4, "normal"], [10, "normal"], [11, "low"], [36, "low"]],
  );
  eq("design priority: a holiday is not counted", designPriority("2026-11-20", "2026-11-16", new Set(["2026-11-17"])), "high");
  eq("design priority: the form's wording", [designPriorityText("2026-11-18", "2026-11-16"), designPriorityText("2026-11-23", "2026-11-16"), designPriorityText("2026-12-07", "2026-11-16")], ["HIGH — 2 working days from now", "NORMAL — 6 working days from now", "LOW — 17 working days from now"]);

  // Deadlines in working hours
  const fri6pm = designIst("2026-11-13", 18);
  eq("design deadline: 2 working hours from Friday 18:00 IST, before an off Saturday, is Monday 11:00", designWorkingDue(fri6pm, 2, DESIGN_SCHEDULE, new Set()).toISOString(), designIst("2026-11-16", 11).toISOString());
  eq("design deadline: before a working (1st) Saturday it runs into the Saturday", designWorkingDue(designIst("2026-11-06", 18), 2, DESIGN_SCHEDULE, new Set()).toISOString(), designIst("2026-11-07", 11).toISOString());
  eq("design deadline: a holiday is skipped", designWorkingDue(fri6pm, 2, DESIGN_SCHEDULE, new Set(["2026-11-16"])).toISOString(), designIst("2026-11-17", 11).toISOString());
  eq("design deadline: before opening time starts at 10:00", designWorkingDue(designIst("2026-11-04", 7), 3, DESIGN_SCHEDULE, new Set()).toISOString(), designIst("2026-11-04", 13).toISOString());
  eq("design deadline: time waiting on the requester is added on", designWorkingDue(designIst("2026-11-04", 10), 1, DESIGN_SCHEDULE, new Set(), 3600).toISOString(), designIst("2026-11-04", 12).toISOString());
  eq("design deadline: a day's own hours come from the schedule", designWorkingDue(designIst("2026-11-16", 9), 2, { ...DESIGN_SCHEDULE, 0: { isWorking: true, startHour: 9, endHour: 17 } }, new Set()).toISOString(), designIst("2026-11-16", 11).toISOString());
  eq("design deadline: urgent gets half (at least 2 hours)", [designSla(24, "urgent"), designSla(3, "urgent"), designSla(24, "normal")], [12, 2, 24]);

  // Steps, tabs, cut-off and versions
  eq("design steps: where each status sits for the requester", (["pending_review", "assigned", "waiting_on_requester", "in_review", "delivered", "closed"] as const).map(designStep), [0, 1, 2, 3, 4, 4]);
  eq("design My Requests tabs", (["pending_review", "in_progress", "in_review", "delivered", "superseded", "declined"] as const).map(designTab), ["pending", "in_progress", "in_review", "delivered", "closed", "closed"]);
  eq("design cut-off: 12 hours before the event day starts (IST)", designCutoff({ eventDate: "2026-11-10", dueAt: null })?.toISOString(), designIst("2026-11-09", 12).toISOString());
  eq("design cut-off: no event and a passed deadline = no cut-off", designCutoff({ eventDate: null, dueAt: new Date(Date.now() - 1000) }), null);
  eq("design numbers: DF-0007, its versions, and back to the base", [designNumber(7), designVersion("DF-0007", 2), designBase("DF-0007-V3"), designVersion("DF-0007", 1)], ["DF-0007", "DF-0007-V2", "DF-0007", "DF-0007"]);
  const due = new Date(Date.now() + 5 * 3_600_000);
  eq("design revisions: past the free two = extra revision; under 12 h = last-minute", [designRevTags(["a"], 3, 2, null), designRevTags(["a", "Extra revision"], 4, 2, due)], [["a"], ["a", "Extra revision", "Last-Minute Change"]]);
  eq("design due health", [designDueHealth(new Date(Date.now() - 1000).toISOString(), "assigned"), designDueHealth(due.toISOString(), "assigned"), designDueHealth(due.toISOString(), "delivered")], ["overdue", "soon", "done"]);

  // The request form
  const types = new Map(DESIGN_SEED.map((t) => [t.key, t]));
  const base = { requirements: ["flyer"], languages: ["Marathi"], brief: "Annual meeting flyer", deliveryDate: "2026-11-10" };
  const r = designCheck(base, types, "2026-11-02");
  eq("design form: a good flyer request passes, with its languages as the only details", [r.ok && r.value.details, r.ok && designLanguagesOf(r.value.details)], [{ __languages: { list: "Marathi" } }, ["Marathi"]]);
  const withContent = designCheck({ ...base, content: "  Annual General Meeting\r\n12 Nov, 5 pm, MCCIA Hall  " }, types, "2026-11-02");
  eq("design form: the content box is kept (trimmed) and read back; none is not stored", [withContent.ok && designContentOf(withContent.value.details), r.ok && "__content" in r.value.details], ["Annual General Meeting\n12 Nov, 5 pm, MCCIA Hall", false]);
  eq("design form: at least one language is required", designCheck({ ...base, languages: [] }, types, "2026-11-02"), { ok: false, error: "Choose at least one language" });
  eq("design form: a language must be on the list", designCheck({ ...base, languages: ["English", "Tamil"] }, types, "2026-11-02"), { ok: false, error: "Language: please choose from the list" });
  const all3 = designCheck({ ...base, requirements: ["flyer", "whatsapp", "instagram"], languages: ["Hindi", "English", "Marathi", "English"] }, types, "2026-11-02");
  eq("design form: several designs need no per-design answers; all three languages, kept once in the form's order", [all3.ok && all3.value.requirements, all3.ok && designLanguagesOf(all3.value.details)], [["flyer", "whatsapp", "instagram"], ["English", "Marathi", "Hindi"]]);
  const tooSoon = designCheck({ ...base, deliveryDate: "2026-11-17" }, types, "2026-11-16", "2026-11-18");
  eq("design form: a delivery date before the 48-working-hour minimum is refused, saying why and who to ask", [tooSoon.ok, !tooSoon.ok && /must be Wed,? 18 Nov 2026 or later/.test(tooSoon.error) && /48 working hours/.test(tooSoon.error) && /aistudio@mcciapune\.com/.test(tooSoon.error)], [false, true]);
  eq("design form: the minimum date itself is allowed", designCheck({ ...base, deliveryDate: "2026-11-18" }, types, "2026-11-16", "2026-11-18").ok, true);
  eq("design form: an unknown design", designCheck({ ...base, requirements: ["poster"] }, types, "2026-11-02").ok, false);
  eq("design form: too many files", designCheck({ ...base, fileIds: Array.from({ length: DESIGN_MAX_FILES + 1 }, (_, i) => `00000000-0000-4000-8000-00000000000${i}`) }, types, "2026-11-02").ok, false);

  // Per-item deliverables: each design approved on its own; the ticket is delivered only when all are
  const atHour = (h: number) => new Date(Date.UTC(2026, 10, 2, h));
  const later = new Date(Date.now() + 86_400_000);
  const proofs = [
    { id: "p1", itemKey: "flyer", version: 1 },
    { id: "p2", itemKey: "whatsapp", version: 2 },
    { id: "p3", itemKey: "whatsapp", version: 3 },
    { id: "p4", itemKey: "instagram", version: 4 },
  ];
  const reqs = [
    { proofVersionId: "p1", status: "approved" as const, expiresAt: later, createdAt: atHour(1) },
    { proofVersionId: "p2", status: "changes_requested" as const, expiresAt: later, createdAt: atHour(2) },
    { proofVersionId: "p4", status: "pending" as const, expiresAt: later, createdAt: atHour(3) },
  ];
  const states = designItemStates(["flyer", "whatsapp", "instagram", "banner"], proofs, reqs);
  eq("design deliverables: approved, re-uploaded after changes, waiting, not started", [...states.values()], ["approved", "uploaded", "in_review", "not_started"]);
  eq("design deliverables: changes asked and nothing newer yet", designItemState("whatsapp", proofs.slice(0, 2), reqs), "changes_requested");
  eq("design deliverables: an open link past its expiry no longer counts as waiting", designItemState("instagram", proofs, [{ ...reqs[2], expiresAt: new Date(Date.now() - 1000) }]), "uploaded");
  eq("design deliverables: a lead sending a proof back (link withdrawn, then the decision recorded) shows as changes requested until a new proof", [designItemState("instagram", proofs, [{ ...reqs[2], status: "revoked" as const }, { proofVersionId: "p4", status: "changes_requested" as const, expiresAt: new Date(), createdAt: atHour(4) }]), designItemState("instagram", [...proofs, { id: "p5", itemKey: "instagram", version: 5 }], [{ ...reqs[2], status: "revoked" as const }, { proofVersionId: "p4", status: "changes_requested" as const, expiresAt: new Date(), createdAt: atHour(4) }])], ["changes_requested", "uploaded"]);
  eq("design deliverables: one of three approved keeps the ticket open", [designAfter(new Map([["a", "approved"], ["b", "uploaded"], ["c", "not_started"]])), designAfter(new Map([["a", "approved"], ["b", "in_review"]]))], ["in_progress", "in_review"]);
  eq("design deliverables: all approved = delivered", designAfter(new Map([["a", "approved"], ["b", "approved"], ["c", "approved"]])), "delivered");
  eq("design progress label", [designProgressLabel(designProgress(["approved", "uploaded", "in_review"])), designProgressLabel(designProgress(["approved", "approved", "approved"]))], ["1 / 3 completed", "3 / 3 completed → Ready to close"]);
  eq("design links: web links only (http or https), blanks ignored, at most five", [designLinks(["", "https://x.org/a"]), designLinks(["http://x.org"]).ok, designLinks(["ftp://x.org"]).ok, designLinks(["x.org"]).ok, designLinks(Array(6).fill("https://x.org")).ok], [{ ok: true, links: ["https://x.org/a"] }, true, false, false, false]);
  eq("design types: eleven on the form, Photo / video / reel retired", [DESIGN_SEED.length, DESIGN_SEED.some((t) => t.key === "media"), DESIGN_RETIRED.includes("media")], [11, false, true]);
  eq("design title: the event and the designs", designTitle({ eventName: "AGM", brief: "x", requirements: ["flyer", "banner"] }, new Map([["flyer", "Flyer"], ["banner", "Banner"]])), "AGM – Flyer, Banner");

  // Capacity and workload
  const days = designDays("2026-11-02", 7, new Set(["2026-11-04"]));
  eq("design working days: Sunday, holidays and off Saturdays skipped; the 1st Saturday kept", [days, designDays("2026-11-09", 7, new Set())], [["2026-11-02", "2026-11-03", "2026-11-05", "2026-11-06", "2026-11-07"], ["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13"]]);
  const people = [{ id: "a", name: "Asha", dailyHours: 8, leaves: [] }, { id: "b", name: "Ravi", dailyHours: 8, leaves: [{ start: "2026-11-02", end: "2026-11-08" }] }, { id: "c", name: "Meera", dailyHours: 4, leaves: [] }];
  const open = [{ id: "t1", number: "DF-1", title: "x", assigneeId: "a", dueDay: "2026-11-03", remainingHours: 10 }];
  eq("design auto-assign: the most free capacity; someone on leave all week is skipped", designSuggest(people, open, days)?.id, "c");
  const grid = designGrid([people[0]], [{ ...open[0] }, { id: "t2", number: "DF-2", title: "y", assigneeId: "a", dueDay: "2026-10-30", remainingHours: 3 }], days, "2026-11-02");
  eq("design workload: work spread up to the deadline; late work lands today", [grid[0].cells[0].hours, grid[0].cells[1].hours, grid[0].cells[2].hours, grid[0].lateTickets], [8, 5, 0, 1]);
  eq("design workload colours: under 6 free, 6 to 8 nearly full, over 8 overloaded, leave off", [designTone(4, 8), designTone(7, 8), designTone(9, 8), designTone(0, 0)], ["free", "full", "over", "off"]);

  // Files and integrations
  eq("design file names: path and odd characters removed, extension kept", [designSafeName("C:\\x\\poster (final)!.pdf"), designSafeName("a".repeat(130) + ".png").length, designSafeName(".hidden")], ["poster _final_.pdf", 120, "hidden"]);
  eq("design file types: allowed by extension", [designMime("logo.CDR"), designMime("x.exe")], ["application/vnd.corel-draw", null]);
  eq("design Slack: only Slack's own webhook addresses", [designSlack("https://hooks.slack.com/services/T1/B2/abc"), designSlack("https://evil.example/services/x")], [true, false]);
  eq("design Figma: figma.com links embed, others do not", [!!designFigma("https://www.figma.com/design/AbC123/Poster"), designFigma("https://example.com/x")], [true, null]);
}

{
  // AI Studio: roles and menus
  const roles = (hubRole: string, userAccess: boolean, adminAccess: boolean, adminAppAdmin = false, adminAppStaff = false) => aiRolesFor({ hubRole, userAccess, adminAccess, adminAppAdmin, adminAppStaff });
  eq("aistudio roles: AI Studio makes a requester; AI Studio Admin + App Staff a member; + App Admin a lead", [roles("member", true, false), roles("member", false, true, false, true), roles("member", false, true, true)], [["aistudio_requester"], ["aistudio_member"], ["aistudio_member", "aistudio_lead"]]);
  eq("aistudio roles: AI Studio Admin on neither list, or App Admin/Staff without the app: no team role", [roles("member", false, true), roles("admin", false, false, true, true)], [[], []]);
  eq("aistudio roles: the hub role makes no difference except the Support Admin, who holds all four", [roles("super_admin", false, true, false, true), roles("head_admin", false, false)], [["aistudio_member"], ["aistudio_requester", "aistudio_member", "aistudio_lead", "aistudio_super_admin"]]);
  eq("aistudio menus: requester pages; the team's (Settings for leads only); nothing for others", [aiNavFor("requester", ["aistudio_requester"]).map((i) => i.label), aiNavFor("admin", ["aistudio_member"]).map((i) => i.label), aiNavFor("admin", ["aistudio_member", "aistudio_lead"]).map((i) => i.label), aiNavFor("admin", ["aistudio_requester"]).length], [["New request", "My requests"], ["Dashboard", "Pending Review", "All Requests"], ["Dashboard", "Pending Review", "All Requests", "Settings"], 0]);
  eq("aistudio apps: the two URLs, and nothing else matches", ["/aistudio", "/aistudio/", "/aistudio/admin", "/aistudio/request", "/aistudios"].map((u) => [new RegExp(AISTUDIO_USER_URL_PATTERN).test(u), new RegExp(AISTUDIO_ADMIN_URL_PATTERN).test(u)]), [[true, false], [true, false], [false, true], [false, false], [false, false]]);
  // Numbering and steps
  eq("aistudio numbers: AS- and at least four digits", [aiNumber(1), aiNumber(42), aiNumber(9999), aiNumber(12345), aiNumber(0)], ["AS-0001", "AS-0042", "AS-9999", "AS-12345", "AS-0001"]);
  eq("aistudio steps: Submitted, Accepted, In Progress, Review/Testing, Delivered (closed stays delivered)", (["pending_review", "accepted", "in_progress", "review_testing", "delivered", "closed"] as const).map(aiStepOf), [0, 1, 2, 3, 4, 4]);
  // Who may move a request where
  eq("aistudio moves: nobody moves a pending or declined request (accept/decline only), or back to pending", [aiCanMove("lead", "pending_review", "accepted"), aiCanMove("lead", "declined", "accepted"), aiCanMove("lead", "in_progress", "pending_review")], [false, false, false]);
  eq("aistudio moves: a member works along Accepted ↔ Delivered but cannot close or decline", [aiCanMove("member", "accepted", "in_progress"), aiCanMove("member", "review_testing", "in_progress"), aiCanMove("member", "review_testing", "delivered"), aiCanMove("member", "delivered", "closed"), aiCanMove("member", "in_progress", "declined")], [true, true, true, false, false]);
  eq("aistudio moves: a lead closes and reopens, but never declines once accepted", [aiCanMove("lead", "delivered", "closed"), aiCanMove("lead", "closed", "in_progress"), aiCanMove("lead", "accepted", "declined")], [true, true, false]);
  // The request form
  const good = { requestType: "automation", title: "  Weekly   report  ", description: "Pull the membership numbers every Monday and email them.", department: "Membership", referenceLinks: ["", "https://example.org/a"], content: " notes ", fileIds: [] };
  const okReq = aiCheck(good);
  eq("aistudio form: a good request passes, tidied (one-line title, blank links dropped, content trimmed)", okReq.ok && [okReq.value.title, okReq.value.referenceLinks, okReq.value.content, okReq.value.requestType], ["Weekly report", ["https://example.org/a"], "notes", "automation"]);
  eq("aistudio form: type, name and description are required", [aiCheck({ ...good, requestType: "magic" }), aiCheck({ ...good, title: "x" }), aiCheck({ ...good, description: "short" })].map((r) => !r.ok && r.error), ["Choose what you need", "Give the project a name", "Describe what you need (a sentence or two at least)"]);
  eq("aistudio form: links must be web links, at most five; files at most five, by id", [aiCheck({ ...good, referenceLinks: ["ftp://x.org"] }).ok, aiCheck({ ...good, referenceLinks: Array(6).fill("https://x.org") }).ok, aiCheck({ ...good, fileIds: ["nope"] }).ok, aiCheck({ ...good, fileIds: Array(6).fill(0).map((_, i) => `00000000-0000-4000-8000-00000000000${i}`) }).ok], [false, false, false, false]);
  // Files
  eq("aistudio files: attachments 10 MB, deliverables 50 MB", [aiUploadLimit("attachment"), aiUploadLimit("deliverable")], [10 * 1024 * 1024, 50 * 1024 * 1024]);
  eq("aistudio files: every type accepted (unknown ones as a plain download), names made safe", [aiMime("a.pdf"), aiMime("app.apk"), aiMime("data.parquet"), aiSafeName("C:\\x\\my report!.docx")], ["application/pdf", "application/vnd.android.package-archive", "application/octet-stream", "my report_.docx"]);
  // All Requests' address
  const lq = aiReadList({ view: "list", filter: "in_progress", sort: "deadline", q: "AS-0", page: "2", type: "nonsense" });
  eq("aistudio list: read from the address (unknown values fall back), written back the same", [lq.view, lq.tab, lq.sort, lq.dir, lq.type, lq.page, aiListHref(lq), aiListHref(aiReadList({}))], ["list", "in_progress", "deadline", "asc", "", 2, "/aistudio/admin/requests?view=list&filter=in_progress&q=AS-0&sort=deadline&dir=asc&page=2", "/aistudio/admin/requests"]);
}

{
  // ERU: the five domains the migration seeds, and the hand-run production script matching it exactly
  const migration = readFileSync(new URL("../drizzle/0039_eru.sql", import.meta.url), "utf8");
  const script = readFileSync(new URL("../scripts/apply-0039-eru.sql", import.meta.url), "utf8");
  const seeded = [...migration.matchAll(/\('(\w+)', '([^']+)', '[^']*', '(\w+)', '([\w-]+)', (\d+)\)/g)].map((m) => ({ key: m[1], name: m[2], color: m[3], icon: m[4], order: Number(m[5]) }));
  eq("eru seed: exactly the five domains, in order, with their names, colours and icons", seeded, ERU_DOMAINS.map((d, i) => ({ key: d.key, name: d.name, color: d.color, icon: d.icon, order: i + 1 })));
  eq("eru seed: blue, green, purple, orange, grey as asked", seeded.map((d) => d.color), ["blue", "green", "purple", "orange", "gray"]);
  eq("eru seed: re-running never duplicates (ON CONFLICT on the key), and the settings row is made once", [/ON CONFLICT \("key"\) DO NOTHING/.test(migration), /INSERT INTO "eru_settings" \("id"\) VALUES \(1\) ON CONFLICT/.test(migration)], [true, true]);
  const hash = createHash("sha256").update(migration).digest("hex");
  eq("eru script: records the migration's real hash, so drizzle-kit never runs it twice", [script.includes(`'${hash}'`), (script.match(new RegExp(hash, "g")) ?? []).length >= 3], [true, true]);
  eq("eru script: the same five domains as the migration, every CREATE guarded, all in one transaction", [
    ERU_DOMAINS.every((d) => script.includes(`('${d.key}', '${d.name}'`)),
    (script.match(/^CREATE (TABLE|INDEX|SEQUENCE) (?!IF NOT EXISTS)/gm) ?? []).length,
    /^BEGIN;$/m.test(script) && /^COMMIT;$/m.test(script),
    (script.match(/eru_\w+/g) ?? []).every((t) => t.startsWith("eru_")) && !/\b(DROP|ALTER) TABLE "?(?!eru_)\w+/.test(script.replace(/^--.*$/gm, "")),
  ], [true, 0, true, true]);

  // Project numbers
  eq("eru numbers: ERU- and at least four digits", [eruNumber(1), eruNumber(42), eruNumber(9999), eruNumber(12345), eruNumber(0)], ["ERU-0001", "ERU-0042", "ERU-9999", "ERU-12345", "ERU-0001"]);
  eq("eru numbers: the migration makes a sequence for them (two projects at once never share a number)", /CREATE SEQUENCE "public"\."eru_project_seq"/.test(migration), true);

  // Roles: App Staff of ERU → member, App Admins → admin, the Support Admin → all three
  const roles = (hubRole: string, access: boolean, appAdmin = false, appStaff = false) => eruRolesFor({ hubRole, access, appAdmin, appStaff });
  eq("eru roles: ERU + App Staff is a member; ERU + App Admin an admin (and a member)", [roles("member", true, false, true), roles("member", true, true), roles("admin", true, true, true)], [["eru_member"], ["eru_member", "eru_admin"], ["eru_member", "eru_admin"]]);
  eq("eru roles: given ERU but on neither list, or on a list without ERU: nothing", [roles("member", true), roles("member", false, true, true)], [[], []]);
  eq("eru roles: other hub roles make no difference; the Support Admin holds all three", [roles("super_admin", false), roles("head_admin", false)], [[], ["eru_member", "eru_admin", "eru_super_admin"]]);
  eq("eru menus: the workspace for members (ERU Admin link for admins only); ERU Admin for admins only", [eruNavFor("workspace", ["eru_member"]).map((i) => i.label), eruNavFor("workspace", ["eru_member", "eru_admin"]).map((i) => i.label), eruNavFor("admin", ["eru_member"]).length, eruNavFor("admin", ["eru_member", "eru_admin"]).map((i) => i.label)], [["Domains", "My projects"], ["Domains", "My projects", "ERU Admin"], 0, ["Dashboard", "All Projects", "Members", "Settings", "ERU Workspace"]]);
  eq("eru apps: the two URLs, and nothing else matches", ["/eru", "/eru/", "/eru/admin", "/eru/admin/", "/eru/projects", "/erux", "/aistudio"].map((u) => [new RegExp(ERU_USER_URL_PATTERN).test(u), new RegExp(ERU_ADMIN_URL_PATTERN).test(u)]), [[true, false], [true, false], [false, true], [false, true], [false, false], [false, false], [false, false]]);
  const M = ["eru_member"] as const, A = ["eru_member", "eru_admin"] as const, S = ["eru_member", "eru_admin", "eru_super_admin"] as const;
  eq("eru rights: members create projects, write documents and switch tracking ON; not manage, review, switch it off, or members", [eruCan.createProject(M), eruCan.editDocument(M), eruCan.setTrackChanges(M, true), eruCan.manageProject(M), eruCan.reviewChanges(M), eruCan.setTrackChanges(M, false), eruCan.manageMembers(M), eruCan.deleteProject(M)], [true, true, true, false, false, false, false, false]);
  eq("eru rights: admins manage, review, switch tracking off and manage members; only the Support Admin deletes all data", [eruCan.manageProject(A), eruCan.reviewChanges(A), eruCan.setTrackChanges(A, false), eruCan.manageMembers(A), eruCan.deleteAllData(A), eruCan.deleteAllData(S)], [true, true, true, true, false, true]);

  // The project form
  const dom = "00000000-0000-4000-8000-000000000001";
  const okP = eruCheck({ title: "  Credit   survey ", domainId: dom, tags: ["MSME", "msme", " credit ", ""], referenceLinks: ["https://rbi.org.in/x", "", "https://rbi.org.in/x"], dueDate: "2026-12-31" });
  eq("eru project form: a good project passes, tidied (one-line title, tags deduplicated, links deduplicated, defaults)", okP.ok && [okP.value.title, okP.value.tags, okP.value.referenceLinks, okP.value.priority, okP.value.status, okP.value.dueDate], ["Credit survey", ["MSME", "credit"], ["https://rbi.org.in/x"], "normal", "active", "2026-12-31"]);
  eq("eru project form: title, domain, priority, status, date and links are checked", [eruCheck({ title: "x", domainId: dom }), eruCheck({ title: "Good title", domainId: "nope" }), eruCheck({ title: "Good title", domainId: dom, priority: "asap" }), eruCheck({ title: "Good title", domainId: dom, status: "done" }), eruCheck({ title: "Good title", domainId: dom, dueDate: "31/12/2026" }), eruCheck({ title: "Good title", domainId: dom, referenceLinks: ["javascript:alert(1)"] })].map((r) => r.ok), [false, false, false, false, false, false]);
  eq("eru tags: at most ten, 40 characters each", [eruTags(Array.from({ length: 15 }, (_, i) => `t${i}`)).length, eruTags(["x".repeat(60)])[0].length], [10, 40]);
  eq("eru documents: a title is one line of at most 200 characters, never empty", [eruTitle("  My \n paper "), eruTitle(""), eruTitle("a".repeat(300)).length], ["My paper", "Untitled document", 200]);
  eq("eru this month: the calendar month in India (IST), from its first minute", [
    eruMonthStart(Date.parse("2026-11-16T10:00:00Z")).toISOString(),
    eruMonthStart(Date.parse("2026-11-30T19:00:00Z")).toISOString(), // 1 Dec, 00:30 in India
    eruMonthStart(Date.parse("2026-11-30T18:00:00Z")).toISOString(), // still 30 Nov, 23:30 in India
  ], ["2026-10-31T18:30:00.000Z", "2026-11-30T18:30:00.000Z", "2026-10-31T18:30:00.000Z"]);
  eq("eru comment notices: the document's creator, everyone assigned and every ERU admin; never the commenter, nobody twice", [
    eruRecipients({ author: "ravi", documentCreator: "asha", assigned: ["asha", "ravi", "kiran"], admins: ["meera", "kiran"] }).sort(),
    eruRecipients({ author: "asha", documentCreator: "asha", assigned: ["asha"], admins: [] }),
  ], [["asha", "kiran", "meera"], []]);
  eq("eru avatars: initials of the first and last names", [eruInitials("Asha Rao"), eruInitials("Vikram Singh Rathore"), eruInitials("  "), eruInitials("mona")], ["AR", "VR", "?", "M"]);
  eq("eru files: every type accepted, names made safe", [eruMime("data.csv"), eruMime("model.sav"), eruMime("x.weird"), eruSafeName("C:\\x\\Q3 report (final)!.docx")], ["text/csv", "application/octet-stream", "application/octet-stream", "Q3 report _final_.docx"]);
}

{
  // ERU: the document schema and track changes, on a real editor state (no browser needed)
  const schema = eruSchema();
  const me = { id: "u-asha", name: "Asha" };
  const other = { id: "u-ravi", name: "Ravi" };
  let n = 0;
  let tick = 0; // every edit a second later, as when typing
  const makeState = (who: { id: string; name: string }, docJson: unknown) =>
    EditorState.create({ doc: schema.nodeFromJSON(docJson), plugins: [pmHistory(), new Plugin({ appendTransaction: (trs, o, s) => eruTrack(trs, o, s, who, () => `c${++n}`, () => new Date(Date.UTC(2026, 10, 13, 10, 0, 0) + 1000 * tick++).toISOString()) })] });
  const twoParas = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Hello world" }] }, { type: "paragraph", content: [{ type: "text", text: "Second" }] }] };
  const show = (st: EditorState) => {
    const parts: string[] = [];
    st.doc.descendants((nd) => {
      if (nd.isText) {
        const m = nd.marks.map((x) => (x.type.name === "eruInsertion" ? `+${x.attrs.userName}` : x.type.name === "eruDeletion" ? `-${x.attrs.userName}` : "")).join("");
        parts.push(m ? `[${m}:${nd.text}]` : nd.text!);
      } else if (nd.isBlock) parts.push("¶");
    });
    return parts.join("");
  };
  let st = makeState(me, twoParas);
  const apply = (f: (s: EditorState) => import("@tiptap/pm/state").Transaction) => (st = st.apply(f(st)));
  apply((s) => s.tr.setSelection(TextSelection.create(s.doc, 6)));
  apply((s) => s.tr.insertText(" b"));
  apply((s) => s.tr.insertText("ig"));
  eq("eru track: typing is marked as the typist's insertion, one change for a run of typing", [show(st), eruChanges(st.doc).map((c) => [c.type, c.text, c.userName, c.at])], ["¶Hello[+Asha: big] world¶Second", [["insertion", " big", "Asha", "2026-11-13T10:00:00.000Z"]]]);
  let insNodes = 0;
  st.doc.descendants((nd) => void (nd.isText && nd.marks.some((m) => m.type.name === "eruInsertion") && insNodes++));
  eq("eru track: a run of typing is one run of marked text (one change, same attrs), not one piece per keystroke", insNodes, 1);
  apply((s) => s.tr.delete(s.selection.from - 1, s.selection.from));
  eq("eru track: deleting your own pending insertion really removes it", show(st), "¶Hello[+Asha: bi] world¶Second");
  const endWorld = st.doc.child(0).nodeSize - 1;
  apply((s) => s.tr.setSelection(TextSelection.create(s.doc, endWorld)));
  apply((s) => s.tr.delete(s.selection.from - 1, s.selection.from));
  apply((s) => s.tr.delete(s.selection.from - 1, s.selection.from));
  eq("eru track: Backspace keeps the text, struck through, and the caret steps over it (two presses, one change)", [show(st), st.selection.from, eruChanges(st.doc).filter((c) => c.type === "deletion").map((c) => c.text)], ["¶Hello[+Asha: bi] wor[-Asha:ld]¶Second", endWorld - 2, ["ld"]]);
  apply((s) => s.tr.setSelection(TextSelection.create(s.doc, 1, 4)));
  apply((s) => s.tr.insertText("X"));
  eq("eru track: typing over a selection is a deletion followed by an insertion", show(st), "¶[-Asha:Hel][+Asha:X]lo[+Asha: bi] wor[-Asha:ld]¶Second");
  const before = show(st);
  apply((s) => s.tr.setSelection(TextSelection.create(s.doc, s.doc.child(0).nodeSize + 1)));
  apply((s) => s.tr.delete(s.selection.from, s.selection.from + 1));
  const afterDelete = show(st);
  pmUndo(st, (tr) => (st = st.apply(tr)));
  eq("eru track: Undo takes back a tracked edit together with its marks", [afterDelete, show(st)], ["¶[-Asha:Hel][+Asha:X]lo[+Asha: bi] wor[-Asha:ld]¶[-Asha:S]econd", before]);
  apply((s) => s.tr.addMark(1, 4, schema.marks.bold.create()));
  eq("eru track: formatting is applied, not tracked", eruChanges(st.doc).length, 4);

  // Accept / reject
  const tracked = st.doc;
  const ids = eruChanges(tracked);
  eq("eru review: accept all keeps insertions and drops deletions; reject all gives back the original text", [eruDecided(tracked, null, "accept").doc.textContent, eruDecided(tracked, null, "reject").doc.textContent], ["Xlo bi worSecond", "Hello worldSecond"]);
  const ins = ids.find((c) => c.text === "X")!;
  const del = ids.find((c) => c.text === "ld")!;
  const one = eruDecided(tracked, new Set([ins.id, del.id]), "accept");
  eq("eru review: deciding some changes leaves the others pending", [one.decided.sort(), one.doc.textContent, eruChanges(one.doc).map((c) => c.text)], [[ins.id, del.id].sort(), "HelXlo bi worSecond", ["Hel", " bi"]]);
  const rej = eruDecided(tracked, new Set([ins.id]), "reject");
  eq("eru review: rejecting an insertion removes its text", [rej.doc.textContent.includes("X"), eruChanges(rej.doc).length], [false, 3]);

  // Someone else's text
  let st2 = makeState(other, eruDecided(tracked, null, "accept").doc.toJSON());
  st2 = st2.apply(st2.tr.setSelection(TextSelection.create(st2.doc, 1, 3)));
  st2 = st2.apply(st2.tr.deleteSelection());
  eq("eru track: another person's deletion is theirs, and an accepted text is plain again", [eruChanges(st2.doc).map((c) => [c.type, c.text, c.userName])], [[["deletion", "Xl", "Ravi"]]]);
  let st3 = makeState(other, tracked.toJSON());
  const asha = eruChanges(st3.doc).find((c) => c.text === " bi")!;
  st3 = st3.apply(st3.tr.setSelection(TextSelection.create(st3.doc, asha.from, asha.to)));
  st3 = st3.apply(st3.tr.deleteSelection());
  eq("eru track: deleting someone else's pending insertion marks it deleted (it is not silently removed)", eruChanges(st3.doc).filter((c) => c.text === " bi").map((c) => c.type).sort(), ["deletion", "insertion"]);
  let st4 = makeState(me, twoParas);
  st4 = st4.apply(st4.tr.setSelection(TextSelection.create(st4.doc, 3, st4.doc.content.size - 2)));
  st4 = st4.apply(st4.tr.deleteSelection());
  eq("eru track: a deletion across paragraphs keeps both paragraphs and all the text", [st4.doc.childCount, st4.doc.textContent, eruDecided(st4.doc, null, "accept").doc.textContent], [2, "Hello worldSecond", "Hed"]);

  // Content crosses a server action as plain data (ProseMirror's attrs objects have no prototype, which React will not send as data)
  const pmJson = tracked.toJSON() as { content: { attrs?: object }[] };
  const plain = eruPlain(pmJson);
  eq("eru content: the editor's JSON is made plain for server actions (every object an ordinary one), unchanged otherwise", [Object.getPrototypeOf(pmJson.content[0].attrs ?? {}) === null, Object.getPrototypeOf(plain.content[0].attrs ?? {}) === Object.prototype, JSON.stringify(plain) === JSON.stringify(pmJson)], [true, true, true]);

  // Comments: several on the same text, found again by id
  const c = schema.marks.eruComment;
  const commented = EditorState.create({ doc: schema.nodeFromJSON(twoParas) }).tr.addMark(1, 6, c.create({ id: "k1" })).addMark(3, 9, c.create({ id: "k2" })).doc;
  const anchors = eruAnchors(commented);
  eq("eru comments: overlapping comments both keep their text", [anchors.get("k1"), anchors.get("k2")], [{ from: 1, to: 6, text: "Hello" }, { from: 3, to: 9, text: "llo wo" }]);

  // Code blocks cannot carry change or comment marks: while tracking is on, edits that touch one are refused, and comments on one are not offered
  const withCode = schema.nodeFromJSON({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Intro" }] }, { type: "codeBlock", content: [{ type: "text", text: "x = 1" }] }, { type: "paragraph", content: [{ type: "text", text: "After" }] }] });
  // Positions: "Intro" 1-6, the code block opens at 7, its text 8-13, it closes at 14; "After" 15-20.
  eq("eru code blocks: a range in, around or across a code block touches it; one beside it does not", [eruTouchesCode(withCode, 9, 9), eruTouchesCode(withCode, 8, 13), eruTouchesCode(withCode, 2, 17), eruTouchesCode(withCode, 1, 6), eruTouchesCode(withCode, 16, 18), eruTouchesCode(withCode, 6, 6)], [true, true, true, false, false, false]);
  const codeState = EditorState.create({ doc: withCode });
  eq("eru code blocks: typing, deleting or joining into one is an edit of it; elsewhere, formatting it, or our own rewrites are not", [
    eruEditsCode(codeState.tr.insertText("9", 13)),
    eruEditsCode(codeState.tr.delete(12, 13)),
    (() => {
      // Backspace at the start of "After" joins it to the code block (ProseMirror's own command, as the key runs it).
      const at = codeState.apply(codeState.tr.setSelection(TextSelection.create(withCode, 15)));
      let tr: import("@tiptap/pm/state").Transaction | null = null;
      pmJoinBackward(at, (t) => (tr = t));
      return !!tr && eruEditsCode(tr);
    })(),
    eruEditsCode(codeState.tr.insertText("!", 6)),
    eruEditsCode(codeState.tr.addMark(8, 13, schema.marks.bold.create())),
    eruEditsCode(codeState.tr.insertText("9", 13).setMeta(ERU_SKIP, true)),
  ], [true, true, true, false, false, false]);
  const withCodeComment = codeState.tr.addMark(8, 13, schema.marks.eruComment.create({ id: "c-code" })).doc;
  eq("eru code blocks: a comment mark cannot be put on code-block text (why comments are not offered there)", eruAnchors(withCodeComment).has("c-code"), false);

  // The schema: what a saved document may contain
  const valid = (json: unknown) => {
    try {
      schema.nodeFromJSON(json).check();
      return true;
    } catch {
      return false;
    }
  };
  eq("eru content: headings, lists, quote, code, colours, fonts, highlight and change marks are valid; unknown nodes are not", [
    valid({ type: "doc", content: [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "T" }] }, { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "a" }] }] }] }, { type: "blockquote", content: [{ type: "paragraph" }] }, { type: "codeBlock", content: [{ type: "text", text: "x=1" }] }] }),
    valid({ type: "doc", content: [{ type: "paragraph", attrs: { textAlign: "center" }, content: [{ type: "text", text: "c", marks: [{ type: "textStyle", attrs: { color: "#ff0000", fontFamily: "Georgia", fontSize: "14pt" } }, { type: "highlight", attrs: { color: "#fde047" } }, { type: "underline" }, { type: "eruInsertion", attrs: { id: "a", userId: "u", userName: "U", at: null } }] }] }] }),
    valid({ type: "doc", content: [{ type: "script", content: [] }] }),
  ], [true, true, false]);
}

const eruAsync = (async () => {
  // ERU: the .docx export (a real Word file: zip with word/document.xml)
  eq("eru export colours and sizes: CSS to Word", [eruHex("#abc"), eruHex("#1D4ED8"), eruHex("rgb(255, 0, 16)"), eruHex("red"), eruHalfPoints("12pt"), eruHalfPoints("16px"), eruHalfPoints("big")], ["AABBCC", "1D4ED8", "FF0010", undefined, 24, 24, undefined]);
  const content = {
    type: "doc",
    content: [
      { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Policy note" }] },
      { type: "paragraph", content: [{ type: "text", text: "Bold part", marks: [{ type: "bold" }] }, { type: "text", text: " kept", marks: [{ type: "eruInsertion", attrs: { id: "i1", userId: "u", userName: "U", at: null } }] }, { type: "text", text: " DROPPED", marks: [{ type: "eruDeletion", attrs: { id: "d1", userId: "u", userName: "U", at: null } }] }] },
      { type: "orderedList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "First point" }] }] }] },
      { type: "paragraph", content: [{ type: "text", text: "Red", marks: [{ type: "textStyle", attrs: { color: "#ff0000", fontSize: "14pt", fontFamily: "Georgia, serif" } }] }] },
    ],
  };
  const buf = await eruExport("Policy note", content);
  const xml = strFromU8(unzipSync(new Uint8Array(buf))["word/document.xml"]);
  eq("eru export: a Word file with the text, pending insertions in and deletions out", [buf.subarray(0, 2).toString(), xml.includes("Policy note"), xml.includes("Bold part"), xml.includes(" kept"), xml.includes("DROPPED"), xml.includes("First point")], ["PK", true, true, true, false, true]);
  eq("eru export: heading style, bold, numbering, colour, size and font carried over", [/w:pStyle w:val="Heading1"/.test(xml), /<w:b\/>/.test(xml), /<w:numPr>/.test(xml), /w:color w:val="FF0000"/.test(xml), /w:sz w:val="28"/.test(xml), /w:ascii="Georgia"/.test(xml)], [true, true, true, true, true, true]);
})();

// ── ERU: tables, and PDF / PowerPoint import ─────────────────────────────
const eruP = (t: string) => ({ type: "paragraph", content: [{ type: "text", text: t }] });
const eruCell = (t: string, colwidth: number[] | null = null, type = "tableCell", colspan = 1) => ({ type, attrs: { colspan, rowspan: 1, colwidth }, content: [eruP(t)] });
/** A table with a header row, column widths set by dragging, and a cell spanning both columns. */
const eruTableDoc = {
  type: "doc",
  content: [
    {
      type: "table",
      content: [
        { type: "tableRow", content: [eruCell("Cluster", [150], "tableHeader"), eruCell("Jobs", [90], "tableHeader")] },
        { type: "tableRow", content: [eruCell("Chakan", [150]), eruCell("61000", [90])] },
        { type: "tableRow", content: [eruCell("Total", [150, 90], "tableCell", 2)] },
      ],
    },
    eruP("After the table"),
  ],
};
/** A document as a short outline: block types, with their text. */
const eruOutline = (json: unknown): string[] => {
  const out: string[] = [];
  const walk = (n: { type: string; attrs?: Record<string, unknown>; content?: unknown[]; text?: string }, depth: number) => {
    const txt = (x: typeof n): string => (x.text ?? "") + (x.content ?? []).map((c) => (c as typeof n).type === "hardBreak" ? "⏎" : txt(c as typeof n)).join("");
    if (["heading", "paragraph"].includes(n.type)) {
      out.push(`${"  ".repeat(depth)}${n.type === "heading" ? `h${n.attrs?.level}` : "p"}:${txt(n)}`);
      return;
    }
    if (n.type === "tableHeader" || n.type === "tableCell") {
      const span = Number(n.attrs?.colspan) > 1 ? `[span ${n.attrs?.colspan}]` : "";
      out.push(`${"  ".repeat(depth)}${n.type === "tableHeader" ? "th" : "td"}${span}:${txt(n)}`);
      return;
    }
    if (n.type !== "doc") out.push(`${"  ".repeat(depth)}${n.type}`);
    for (const c of n.content ?? []) walk(c as typeof n, n.type === "doc" ? 0 : depth + 1);
  };
  walk(json as never, 0);
  return out;
};

{
  const schema = eruSchema();
  // A table is content the server accepts and stores as it is (the save checks the content against this same schema).
  const node = schema.nodeFromJSON(eruTableDoc);
  let valid = true;
  try {
    node.check();
  } catch {
    valid = false;
  }
  // Saving: the editor's JSON goes through plainContent to the server, into jsonb, and back out to the editor.
  const stored = JSON.parse(JSON.stringify(eruPlain(node.toJSON()))) as { content: { content: { content: { type: string; attrs: { colwidth: number[] | null; colspan: number } }[] }[] }[] };
  const back = schema.nodeFromJSON(stored);
  eq(
    "eru tables: a table (header row, merged cell, column widths) is valid content and comes back from storage the same",
    [valid, back.eq(node), stored.content[0].content[0].content[0].type, stored.content[0].content[0].content[0].attrs.colwidth, stored.content[0].content[2].content[0].attrs.colspan, back.textContent],
    [true, true, "tableHeader", [150], 2, "ClusterJobsChakan61000TotalAfter the table"],
  );

  // Tables while tracking: text typed in a cell is tracked; adding a row or column is structure (applied, not tracked); a deleted row's text
  // is kept, struck through, for review (one change: the row's text; the typist's own insertion in it simply goes).
  const me = { id: "u-asha", name: "Asha" };
  let n = 0;
  let st = EditorState.create({ doc: node, plugins: [new Plugin({ appendTransaction: (trs, o, s) => eruTrack(trs, o, s, me, () => `t${++n}`, () => "2026-11-16T10:00:00.000Z") })] });
  const posOf = (s: EditorState, text: string) => {
    let at = -1;
    s.doc.descendants((nd, pos) => {
      if (at < 0 && nd.isText && nd.text!.includes(text)) at = pos + nd.text!.indexOf(text);
    });
    return at;
  };
  const run = (cmd: (s: EditorState, d: (tr: import("@tiptap/pm/state").Transaction) => void) => boolean) => cmd(st, (tr) => (st = st.apply(tr)));
  st = st.apply(st.tr.setSelection(TextSelection.create(st.doc, posOf(st, "Chakan") + 6)));
  st = st.apply(st.tr.insertText(" East"));
  const rows = () => st.doc.firstChild!.childCount;
  const cols = () => st.doc.firstChild!.child(1).childCount;
  const before = [rows(), cols()];
  const added = [run(pmAddRowAfter), run(pmAddColumnAfter)];
  eq(
    "eru tables while tracking: typing in a cell is tracked; adding a row and a column is applied untracked",
    [eruChanges(st.doc).map((c) => [c.type, c.text]), before, added, [rows(), cols()]],
    [[["insertion", " East"]], [3, 2], [true, true], [4, 3]],
  );
  st = st.apply(st.tr.setSelection(TextSelection.create(st.doc, posOf(st, "61000"))));
  const deleted = run(pmDeleteRow);
  const changes = eruChanges(st.doc);
  eq(
    "eru tables while tracking: deleting a row with text keeps the text, struck through, until an admin reviews it",
    [deleted, rows(), changes.filter((c) => c.type === "deletion").map((c) => c.text).join("|"), st.doc.textContent.includes("61000")],
    [true, 4, "Chakan61000", true],
  );
  const accepted = eruDecided(st.doc, null, "accept").doc;
  eq("eru tables while tracking: accepting the deletion removes the row's text", [accepted.textContent.includes("61000"), accepted.textContent.includes("Chakan East")], [false, false]);

  // Files are stored as uploaded; what can be done with one depends on its type (never converted on upload).
  eq(
    "eru files: .docx, .pdf and .pptx (any case) are recognised; anything else is just a file",
    [eruFileKind("Report.DOCX"), eruFileKind("survey.pdf"), eruFileKind("deck.PPTX"), eruFileKind("old.ppt"), eruFileKind("notes.txt"), eruFileKind("pdf")],
    ["docx", "pdf", "pptx", "other", "other", "other"],
  );
  eq(
    "eru files: Word: download, preview, edit in editor, convert to PDF; PDF: download, preview, convert to Word; PowerPoint: download, preview, convert to PDF; anything else: download",
    [eruFileActions("a.docx"), eruFileActions("a.pdf"), eruFileActions("a.pptx"), eruFileActions("a.xlsx")],
    [["download", "preview", "edit", "toPdf"], ["download", "preview", "toWord"], ["download", "preview", "toPdf"], ["download"]],
  );
  eq("eru files: a conversion is named after the original", [eruConvertedName("Pune Outlook Q2.docx", "pdf"), eruConvertedName("survey.final.pdf", "docx"), eruConvertedName("noext", "pdf")], ["Pune Outlook Q2.pdf", "survey.final.docx", "noext.pdf"]);

  // PDF: lines become headings (by size), paragraphs and lists, from pdf.js's text pieces.
  const line = (str: string, y: number, size = 11, x = 72): EruPdfItem => ({ str, x, y, width: str.length * size * 0.5, size, eol: true });
  const numbered = eruPdfToDoc([[line("Steps", 700, 18), line("1. Collect the data", 670), line("2. Clean it", 656), line("Done. Then we report the results to the members.", 620), line("Page 1 of 3", 40, 9)]]);
  eq("eru pdf: numbered lines become a numbered list; a page number is left out", eruOutline(numbered), ["h1:Steps", "orderedList", "  listItem", "    p:Collect the data", "  listItem", "    p:Clean it", "p:Done. Then we report the results to the members."]);
  const split = eruPdfToDoc([[line("A short closing line.", 700, 11, 72), line("A new paragraph that starts on the next line but runs on", 686, 11, 72), line("over a second line here.", 672, 11, 72), line("x".repeat(90), 640)]]);
  eq("eru pdf: a short line ending a sentence ends its paragraph; lines that run on are joined", eruOutline(split).length, 3);
  let noText = "";
  try {
    eruPdfToDoc([[], [{ str: "   ", x: 0, y: 0, width: 0, size: 11, eol: true }]]);
  } catch (e) {
    noText = e instanceof EruConvertError ? e.message : "wrong error";
  }
  eq("eru pdf: a PDF with no text (scanned pages) is refused with a reason", /no text to convert/.test(noText), true);

  // PowerPoint: the slide list's order, and a slide's shapes.
  eq(
    "eru pptx: slides in the deck's order (presentation.xml, through its relationships), not file-name order",
    eruSlideOrder('<p:sldIdLst><p:sldId id="256" r:id="rId9"/><p:sldId id="257" r:id="rId2"/></p:sldIdLst>', '<Relationships><Relationship Target="slides/slide1.xml" Id="rId2" Type="x"/><Relationship Id="rId9" Type="x" Target="/ppt/slides/slide10.xml"/><Relationship Id="rId1" Target="slideMasters/slideMaster1.xml"/></Relationships>'),
    ["ppt/slides/slide10.xml", "ppt/slides/slide1.xml"],
  );
  const parsed = eruParseSlide('<p:sp><p:nvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:pPr lvl="2"><a:buNone/></a:pPr><a:r><a:rPr i="1" u="sng"/><a:t xml:space="preserve">Note &lt;draft&gt; &#8377;5</a:t></a:r><a:br/><a:r><a:t>next</a:t></a:r></a:p></p:txBody></p:sp><p:sp><p:nvSpPr><p:nvPr><p:ph type="dt"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>16/11/2026</a:t></a:r></a:p></p:txBody></p:sp>');
  eq(
    "eru pptx: a paragraph's level, bullet, italic and underline, entities, line breaks; the date placeholder left out",
    parsed,
    { shapes: [{ kind: "body", paras: [{ runs: [{ text: "Note <draft> ₹5", italic: true, underline: true }, { br: true }, { text: "next" }], level: 2, bullet: "none" }] }] },
  );
  let empty = "";
  try {
    eruSlidesToDoc([{ shapes: [] }, { shapes: [{ kind: "text", paras: [{ runs: [{ text: "  " }], level: 0, bullet: "auto" }] }] }]);
  } catch (e) {
    empty = e instanceof EruConvertError ? e.message : "wrong error";
  }
  eq("eru pptx: a deck with no text (pictures only) is refused with a reason", /no text to convert/.test(empty), true);
}

const eruImports = (async () => {
  const schema = eruSchema();
  // The sample PDF, read by pdf.js as in the browser.
  const pdf = eruPdfToDoc(await eruReadPdf(new Uint8Array(eruSamplePdf())));
  schema.nodeFromJSON(pdf).check();
  eq("eru pdf: a real PDF becomes headings, paragraphs (a hyphenated word joined) and bullets; page numbers left out", eruOutline(pdf), [
    "h1:Pune Manufacturing Survey",
    "h2:Key findings",
    "p:Output across the Pune region rose in the second quarter, led by automotive components and engineering goods, while textiles held steady through the period.",
    "bulletList",
    "  listItem",
    "    p:Exports up 12 percent",
    "  listItem",
    "    p:Hiring plans remain firm",
    "h2:Outlook",
    "p:Members expect demand to stay strong into the festive season.",
  ]);
  let broken = "";
  try {
    await eruReadPdf(new TextEncoder().encode("%PDF-1.4 this is not really a PDF"));
  } catch (e) {
    broken = e instanceof EruConvertError ? e.message : "wrong error";
  }
  eq("eru pdf: a damaged PDF is refused with a reason", /could not be read/.test(broken), true);

  // The sample .pptx.
  const deck = eruSlidesToDoc(await eruReadPptx(new Uint8Array(await eruSamplePptx())));
  schema.nodeFromJSON(deck).check();
  eq("eru pptx: each slide a section (title as heading), nested bullets, text boxes, subtitle, table with header row and merged cell", eruOutline(deck), [
    "h2:Quarterly Highlights",
    "bulletList",
    "  listItem",
    "    p:Revenue grew 18 percent",
    "    bulletList",
    "      listItem",
    "        p:Driven by exports",
    "  listItem",
    "    p:R&D spend doubled",
    "p:Source: MCCIA member survey",
    "h2:Sector Table",
    "h3:By industry",
    "table",
    "  tableRow",
    "    th:Sector",
    "    th:Growth",
    "  tableRow",
    "    td:Auto",
    "    td:14%",
    "  tableRow",
    "    td[span 2]:All sectors steady",
  ]);
  const boldRun = JSON.stringify(deck).includes('{"type":"text","text":"18 percent","marks":[{"type":"bold"}]}');
  eq("eru pptx: bold text stays bold; the slide-number footer is left out", [boldRun, JSON.stringify(deck).includes('"text":"1"')], [true, false]);
  let notPptx = "";
  try {
    await eruReadPptx(new TextEncoder().encode("not a zip"));
  } catch (e) {
    notPptx = e instanceof EruConvertError ? e.message : "wrong error";
  }
  eq("eru pptx: a file that is not a .pptx is refused with a reason", /could not be opened as a PowerPoint/.test(notPptx), true);

  // .docx: mammoth keeps a Word table as an HTML table, which the editor (now with tables) reads as a table.
  const mammoth = await import("mammoth");
  const word = await eruTableDocx();
  // (In Node mammoth reads a Buffer; the browser build, which the import uses, reads an ArrayBuffer.)
  const html = (await mammoth.convertToHtml({ buffer: word } as never)).value;
  eq("eru docx import: mammoth turns a Word table into an HTML table (rows and cells kept)", [/<table>/.test(html), (html.match(/<tr>/g) ?? []).length, /Chakan/.test(html), /<t[hd]><p>(<strong>)?Cluster/.test(html)], [true, 3, true, true]);

  // The .docx export carries a table: rows and cells, the merged cell, the header row (repeated on each page, bold, shaded), column widths.
  const xml = strFromU8(unzipSync(new Uint8Array(await eruExport("Clusters", eruTableDoc)))["word/document.xml"]);
  eq(
    "eru export: a table comes across with its header row, merged cell and column widths",
    [/<w:tbl>/.test(xml), (xml.match(/<w:tr>|<w:tr /g) ?? []).length, /<w:tblHeader\/>/.test(xml), /<w:gridSpan w:val="2"\/>/.test(xml), /<w:gridCol w:w="2250"\/>/.test(xml), /<w:gridCol w:w="1350"\/>/.test(xml), /w:fill="F1F5F9"/.test(xml), /Chakan/.test(xml), /After the table/.test(xml)],
    [true, 3, true, true, true, true, true, true, true],
  );
})();

{
  // ERU is isolated: it imports no other module, and no other module imports it
  const srcDir = new URL("../src/", import.meta.url);
  const all = (readdirSync(srcDir, { recursive: true }) as string[]).filter((f) => /\.(ts|tsx)$/.test(f));
  const isEru = (f: string) => /^(lib\/eru|app\/eru|components\/eru|app\/api\/eru)\//.test(f) || f === "db/eru-schema.ts";
  const OTHER = /from "@\/(?:lib|components|app)\/(?:approvals|inventory|cabs|ivr|design|aistudio)\/|from "@\/db\/(?:approvals|inventory|cabs|ivr|design|aistudio)-schema"/;
  eq("eru isolation: no ERU file imports Cabs, IVR, Inventory, Approvals, DesignDesk or AI Studio", all.filter(isEru).filter((f) => OTHER.test(readFileSync(new URL(f, srcDir), "utf8"))), []);
  eq("eru isolation: no file outside ERU imports ERU", all.filter((f) => !isEru(f)).filter((f) => /from "@\/(?:lib|components)\/eru\/|from "@\/db\/eru-schema"/.test(readFileSync(new URL(f, srcDir), "utf8"))), []);
  const HOST = /from "@\/(?:db|db\/schema|lib\/permissions|lib\/notifications|lib\/site-url|lib\/log-error|lib\/notice-feed|lib\/audit)"/;
  eq("eru isolation: only the host-adapter (and db.ts) reach the hub's own code", all.filter(isEru).filter((f) => f !== "lib/eru/host-adapter.ts" && f !== "lib/eru/db.ts" && HOST.test(readFileSync(new URL(f, srcDir), "utf8"))), []);
}

// Payment Desk: its tile opens the hub page that frames it; only its own site counts, by exact host
eq("payment desk: its address opens /payment-desk", embeddedHubPath("https://payment-advice.vercel.app"), PAYMENT_DESK_PATH);
eq("payment desk: any page of its site too", embeddedHubPath("https://payment-advice.vercel.app/login?x=1"), "/payment-desk");
eq("payment desk: spaces around the address", embeddedHubPath("  https://payment-advice.vercel.app/  "), "/payment-desk");
eq("payment desk: plain http is not it", embeddedHubPath("http://payment-advice.vercel.app"), null);
eq("payment desk: a look-alike host is not it", embeddedHubPath("https://payment-advice.vercel.app.evil.example"), null);
eq("payment desk: a sub-domain is not it", embeddedHubPath("https://x.payment-advice.vercel.app"), null);
eq("payment desk: another port is not it", embeddedHubPath("https://payment-advice.vercel.app:8443"), null);
eq("payment desk: other applications keep their own address", embeddedHubPath("https://example.com"), null);
eq("payment desk: a hub path is not it", embeddedHubPath("/inventory"), null);
eq("payment desk: rubbish is not it", embeddedHubPath("not a url"), null);
eq("payment desk: frame address carries the email, encoded", paymentDeskEmbedUrl("a.b+c@mcciapune.com"), "https://payment-advice.vercel.app/?embed=1&email=a.b%2Bc%40mcciapune.com");
eq("payment desk: nothing can be smuggled into the address", paymentDeskEmbedUrl("x@y.com&embed=0#z"), "https://payment-advice.vercel.app/?embed=1&email=x%40y.com%26embed%3D0%23z");

// Historical import (Approval System): reading old records, never inventing anything
{
  eq("hist: Zoho date is read as Indian time", HI.parseSourceDateTime("28-Oct-2026 14:49:47"), "2026-10-28T09:19:47.000Z");
  eq("hist: a date without time is midnight IST", HI.parseSourceDateTime("01-Apr-2026"), "2026-03-31T18:30:00.000Z");
  eq("hist: month names any case", HI.parseSourceDateTime("05-JUN-2025 10:37:50"), "2025-06-05T05:07:50.000Z");
  eq("hist: 31-Feb is not a date", HI.parseSourceDateTime("31-Feb-2026 10:00:00"), null);
  eq("hist: 25:00 is not a time", HI.parseSourceDateTime("01-Jan-2026 25:00:00"), null);
  eq("hist: another format is refused, not guessed", HI.parseSourceDateTime("2026-10-28 14:49"), null);
  eq("hist: amount with paise", HI.parseSourceAmount("2339508.12"), { ok: true, paise: 233950812 });
  eq("hist: amount with one decimal", HI.parseSourceAmount("10.5"), { ok: true, paise: 1050 });
  eq("hist: empty amount stays empty", HI.parseSourceAmount(""), { ok: true, paise: null });
  eq("hist: commas are refused", HI.parseSourceAmount("1,000.00").ok, false);
  eq("hist: a rupee sign is refused", HI.parseSourceAmount("₹1000").ok, false);
  eq("hist: three decimals are refused", HI.parseSourceAmount("1.005").ok, false);
  eq("hist: a negative is refused", HI.parseSourceAmount("-5").ok, false);
  const rec = (o: Record<string, unknown> = {}) => ({ Status: "Approved", Nature_of_Expenditure: "Chairs", Date_of_Request: "03-Apr-2026 16:38:19", Email: "Asha@Example.com", Category: "Office expenses ",
    DG: "07-Apr-2026 12:11:16", Recommended: "06-Apr-2026 13:31:43", Amount: "42000.00", "Category.ID": "1927", ID: "1557008", Name: "Asha Patil", ...o });
  const file = (rows: unknown[]) => JSON.stringify({ All_Expenditures: rows });
  const one = (o: Record<string, unknown> = {}) => { const r = HI.readSource(file([rec(o)])); if (!r.ok) throw new Error(r.error); return r.records[0]; };
  const a = one();
  eq("hist: recognised as Zoho expenditures", (HI.readSource(file([rec()])) as { adapter: { key: string } }).adapter.key, "zoho_expenditures");
  eq("hist: a clean record has no errors or notes", [a.errors, a.notes], [[], []]);
  eq("hist: fields mapped", [a.legacyId, a.requesterName, a.requesterEmail, a.categoryName, a.categorySourceId, a.amountPaise, a.description, a.sourceStatus, a.financialYear],
    ["1557008", "Asha Patil", "asha@example.com", "Office expenses", "1927", 4200000, "Chairs", "Approved", "2026-27"]);
  eq("hist: kept as the DG expenditure form", a.type, "expenditure_large");
  eq("hist: the final decision time is the DG time when the status is final", a.decidedAt, "2026-04-07T06:41:16.000Z");
  eq("hist: timeline in time order, with who acted only where the source says", a.timeline.map((t) => [t.key, t.actor]), [["submitted", "Asha Patil"], ["recommended", null], ["dg", null]]);
  eq("hist: the original text of every date and the amount is kept", a.sourceDates.map((f) => f.value), ["03-Apr-2026 16:38:19", "06-Apr-2026 13:31:43", "07-Apr-2026 12:11:16", "42000.00"]);
  eq("hist: the whole source record is kept", a.source.ID, "1557008");
  const rc = one({ Status: "Recommend", DG: "" });
  eq("hist: Recommend is kept exactly, never turned into Approved", rc.sourceStatus, "Recommend");
  eq("hist: Recommend has no decision time", rc.decidedAt, null);
  eq("hist: Recommend says no DG decision is recorded", rc.notes.some((n) => n.includes("no final DG decision")), true);
  eq("hist: Recommend has no DG entry in its timeline", rc.timeline.map((t) => t.key), ["submitted", "recommended"]);
  const pend = one({ Status: "Pending", DG: "", Recommended: "" });
  eq("hist: Pending is archived, not queued", pend.notes.some((n) => n.includes("not sent to anyone's queue")), true);
  eq("hist: Pending has only the submission", pend.timeline.map((t) => t.key), ["submitted"]);
  eq("hist: Approved without a DG time is noted", one({ DG: "" }).notes.some((n) => n.includes("no DG action time")), true);
  eq("hist: Approved without a DG time has no decision time", one({ DG: "" }).decidedAt, null);
  eq("hist: no amount is a note, not an error, and stays empty", [one({ Amount: "" }).errors, one({ Amount: "" }).amountPaise, one({ Amount: "" }).notes.includes("No amount in the source record.")], [[], null, true]);
  eq("hist: no email is a note", one({ Email: "" }).notes.includes("No email in the source record."), true);
  eq("hist: below ₹10,000 on the DG form is noted and kept as EXP", [one({ Amount: "9865.00" }).type, one({ Amount: "9865.00" }).notes.some((n) => n.includes("below ₹10,000"))], ["expenditure_large", true]);
  eq("hist: an unknown status is kept and noted", [one({ Status: "On hold" }).sourceStatus, one({ Status: "On hold" }).notes.some((n) => n.includes("not one of Zoho's usual"))], ["On hold", true]);
  eq("hist: a bad amount is an error", one({ Amount: "about 5k" }).errors.length, 1);
  eq("hist: a bad date is an error", one({ Date_of_Request: "yesterday" }).errors.length, 1);
  eq("hist: a bad DG time is an error", one({ DG: "soon" }).errors.length, 1);
  eq("hist: no ID is an error", one({ ID: "" }).errors.some((e) => e.includes("No ID")), true);
  eq("hist: an ID with odd characters is an error", one({ ID: "12; drop" }).errors.length > 0, true);
  eq("hist: no name is an error", one({ Name: " " }).errors.some((e) => e.includes("requester name")), true);
  eq("hist: no category is an error", one({ Category: "" }).errors.some((e) => e.includes("No category")), true);
  eq("hist: an object where text belongs is an error, not coerced", one({ Name: { x: 1 } }).errors.some((e) => e.includes("Name is not text")), true);
  eq("hist: an over-long field is an error", one({ Nature_of_Expenditure: "x".repeat(10_001) }).errors.some((e) => e.includes("too long")), true);
  eq("hist: a field the hub has no place for is kept", one({ Vendor_GSTIN: "27ABC" }).extra, [{ label: "Vendor GSTIN", value: "27ABC" }]);
  eq("hist: DG before recommendation is noted", one({ DG: "01-Apr-2026 10:00:00" }).notes.some((n) => n.includes("before the recommendation")), true);
  const two = HI.readSource(file([rec(), rec()]));
  eq("hist: the same ID twice in a file: the second is an error", two.ok && two.records.map((r) => r.errors.length), [0, 1]);
  eq("hist: not JSON", HI.readSource("{oops").ok, false);
  eq("hist: unknown layout", HI.readSource(JSON.stringify({ rows: [] })).ok, false);
  eq("hist: no records", HI.readSource(file([])).ok, false);
  eq("hist: a record that is not an object", HI.readSource(file(["x"])).ok && (HI.readSource(file(["x"])) as { records: { errors: string[] }[] }).records[0].errors.length, 1);
  eq("hist: over 4 MB is refused", HI.readSource(" ".repeat(HI.MAX_IMPORT_BYTES + 1)).ok, false);
  eq("hist: a byte-order mark is fine", HI.readSource("﻿" + file([rec()])).ok, true);
  eq("hist: names compare ignoring case and spaces", [HI.sameName("Anuja Deshpande ", "anuja  deshpande"), HI.sameName("Neeraj Thakur", "Gauri")], [true, false]);
  eq("hist: category keys ignore case and spacing", HI.categoryKey(" Office  Revamp "), "office revamp");
  eq("hist: the unlinked requester is nobody's id", HI.UNLINKED_REQUESTER_ID, "00000000-0000-0000-0000-000000000000");
}

// Historical import of Zoho HR records (All Hr): no email, no employee, many without a date; nothing made up
{
  const hrRec = (o: Record<string, unknown> = {}) => ({ Status: "Approved", Satavisha_Natu: "21-Mar-2026 11:46:39", Date_of_Request: "", Category: "Other", DG: "26-Mar-2026 10:30:09",
    File_upload: "", Amount: "25000.00", ID: "192778000001521005", Name: "Rajnikant Gaikwad", ...o });
  const hrFile = (rows: unknown[]) => JSON.stringify({ All_Hr: rows });
  const hrOne = (o: Record<string, unknown> = {}) => { const r = HI.readSource(hrFile([hrRec(o)])); if (!r.ok) throw new Error(r.error); return r.records[0]; };
  const read = HI.readSource(hrFile([hrRec()]));
  eq("hist-hr: recognised by its structure as Zoho HR", read.ok && [read.adapter.key, read.adapter.form, read.adapter.requestPrefix, read.adapter.system], ["zoho_hr", "hr", "HR", "zoho_creator_hr"]);
  eq("hist-hr: expenditures are still recognised as expenditures", (HI.readSource(JSON.stringify({ All_Expenditures: [{}] })) as { adapter: { key: string } }).adapter.key, "zoho_expenditures");
  eq("hist-hr: a file with both layouts is the first one's, not guessed from its name", (HI.readSource(JSON.stringify({ All_Hr: [hrRec()] })) as { adapter: { form: string } }).adapter.form, "hr");
  const u = hrOne();
  eq("hist-hr: an undated record still imports", u.errors, []);
  eq("hist-hr: becomes an HR request", u.type, "hr");
  eq("hist-hr: no request date is made up", [u.requestedAt, u.financialYear], [null, null]);
  eq("hist-hr: listed by the earliest time it records (HR stage)", u.listedAt, "2026-03-21T06:16:39.000Z");
  eq("hist-hr: the listing time is kept as such, never as the request date",
    u.sourceDates.filter((f) => f.kind === "listed_by").map((f) => [f.label, f.value]), [["Listed by", "21-Mar-2026 11:46:39"]]);
  eq("hist-hr: the missing date is noted", u.notes.some((n) => n.startsWith("No date of request in Zoho. The ticket is listed by the HR-stage time")), true);
  eq("hist-hr: no email, none invented", u.requesterEmail, "");
  eq("hist-hr: the name is kept exactly", u.requesterName, "Rajnikant Gaikwad");
  eq("hist-hr: amount read", u.amountPaise, 2500000);
  eq("hist-hr: an approved record's decision time is its DG-stage time", u.decidedAt, "2026-03-26T05:00:09.000Z");
  eq("hist-hr: the timeline names nobody for the HR and DG stages", u.timeline.map((t) => [t.key, t.actor, t.at !== null]), [["submitted", "Rajnikant Gaikwad", false], ["hr_stage", null, true], ["dg", null, true]]);
  eq("hist-hr: the stage field's name is not taken as the approver", u.timeline.some((t) => /satavisha/i.test(t.actor ?? "")), false);
  eq("hist-hr: a stage is not labelled approved or rejected", u.timeline.filter((t) => t.key !== "submitted").every((t) => !/approved|rejected/i.test(t.label)), true);
  const d = hrOne({ Date_of_Request: "22-Jan-2026 18:06:44", Status: "Rejected", DG: "", Amount: "" });
  eq("hist-hr: a dated record has its date and financial year", [d.requestedAt, d.listedAt, d.financialYear], ["2026-01-22T12:36:44.000Z", "2026-01-22T12:36:44.000Z", "2025-26"]);
  eq("hist-hr: a dated record has no listing time", d.sourceDates.some((f) => f.kind === "listed_by"), false);
  eq("hist-hr: Rejected is kept exactly", d.sourceStatus, "Rejected");
  eq("hist-hr: a rejection's stage is not guessed, so it has no decision time", d.decidedAt, null);
  eq("hist-hr: the stage of a rejection is noted as unknown", d.notes.includes("Zoho does not record at which stage it was rejected."), true);
  eq("hist-hr: no amount stays empty, and is noted", [d.amountPaise, d.notes.includes("No amount in the source record.")], [null, true]);
  eq("hist-hr: a missing DG time adds no DG entry", d.timeline.map((t) => t.key), ["submitted", "hr_stage"]);
  const f = hrOne({ File_upload: "1701165739733_Trip_November_2023_.docx" });
  eq("hist-hr: the file name is kept as a reference with no file", f.extra.filter((x) => x.kind === "attachment").map((x) => [x.value, x.attachmentId]), [["1701165739733_Trip_November_2023_.docx", null]]);
  eq("hist-hr: the missing file is noted", f.notes.some((n) => n.includes("has only its name")), true);
  const dgOnly = hrOne({ Satavisha_Natu: "", DG: "21-Mar-2025 09:51:59" });
  eq("hist-hr: with no HR-stage time, listed by the DG-stage time", dgOnly.listedAt, "2025-03-21T04:21:59.000Z");
  eq("hist-hr: approved with no HR-stage time is noted", dgOnly.notes.includes("Approved in Zoho, but no HR-stage time is recorded."), true);
  const none = hrOne({ Satavisha_Natu: "", DG: "" });
  eq("hist-hr: no time at all: no listing time either (the import uses its own time, said so)", [none.listedAt, none.sourceDates.find((x) => x.kind === "listed_by")?.value], [null, ""]);
  eq("hist-hr: a bad date is an error, not guessed", hrOne({ Date_of_Request: "2026-01-22" }).errors.length, 1);
  eq("hist-hr: no category is an error", hrOne({ Category: "" }).errors, ["No category."]);
  eq("hist-hr: no name is an error", hrOne({ Name: " " }).errors, ["No requester name."]);
  eq("hist-hr: an object for a field is an error, not coerced", hrOne({ Amount: { v: 1 } }).errors.includes("Amount is not text."), true);
  eq("hist-hr: an unknown field is kept", hrOne({ Remarks: "x" }).extra.map((x) => [x.label, x.value]), [["Remarks", "x"]]);
  const dup = HI.readSource(hrFile([hrRec(), hrRec()]));
  eq("hist-hr: a repeated ID in the file is an error on the second", dup.ok && dup.records.map((r) => r.errors.length), [0, 1]);

  // The real export (12 records), when its path is given: it holds staff names, so it is not kept in the repository.
  const realPath = process.env.ZOHO_HR_FILE;
  if (!realPath) console.log("  (hist-hr real: skipped, set ZOHO_HR_FILE to the All Hr.json export to run them)");
  else {
  const realText = readFileSync(realPath, "utf8");
  const real = HI.readSource(realText);
  if (!real.ok) throw new Error(real.error);
  const rs = real.records;
  eq("hist-hr real: 12 records, none with errors", [rs.length, rs.filter((r) => r.errors.length).length], [12, 0]);
  eq("hist-hr real: 10 Approved, 2 Rejected", [rs.filter((r) => r.sourceStatus === "Approved").length, rs.filter((r) => r.sourceStatus === "Rejected").length], [10, 2]);
  eq("hist-hr real: 5 amounts, 7 without", [rs.filter((r) => r.amountPaise !== null).length, rs.filter((r) => r.amountPaise === null).length], [5, 7]);
  eq("hist-hr real: 4 dated, 8 undated (none given a date)", [rs.filter((r) => r.requestedAt).length, rs.filter((r) => !r.requestedAt && !r.financialYear).length], [4, 8]);
  eq("hist-hr real: every undated record has a listing time from its own stages", rs.filter((r) => !r.requestedAt).every((r) => r.listedAt && r.sourceDates.some((x) => x.kind === "listed_by" && x.value)), true);
  eq("hist-hr real: 5 file references", rs.reduce((n, r) => n + r.extra.filter((x) => x.kind === "attachment").length, 0), 5);
  eq("hist-hr real: no email anywhere", rs.every((r) => r.requesterEmail === ""), true);
  eq("hist-hr real: every ID kept", rs.map((r) => r.legacyId).filter((x) => /^1927780000\d+$/.test(x)).length, 12);
  eq("hist-hr real: 5 categories exactly as written", [...new Set(rs.map((r) => r.categorySourceName))].sort(), ["Celebration", "Certificate", "Expenses", "Letter Draft(Offer Letter)", "Other"]);
  eq("hist-hr real: the whole record is kept", rs[0].source, JSON.parse(realText).All_Hr[0]);
  }
}

// Forgot password: link format, limits, https-only links, password rules, the email
{
  const T = "a".repeat(64);
  eq("reset: 64 lowercase hex is a link secret", isResetToken(T), true);
  eq("reset: 32 random bytes in hex is one", isResetToken(randomBytes(32).toString("hex")), true);
  eq("reset: too short is not", isResetToken("a".repeat(63)), false);
  eq("reset: too long is not", isResetToken("a".repeat(65)), false);
  eq("reset: upper case is not", isResetToken("A".repeat(64)), false);
  eq("reset: not hex is not", isResetToken("g".repeat(64)), false);
  eq("reset: not a string is not", isResetToken(undefined), false);
  eq("reset: a link works one hour", RESET_TTL_MS, 3_600_000);
  eq("reset: 3 an hour per email", RESET_LIMITS.perEmail, 3);
  eq("reset: the 3rd request is allowed", overResetLimit(3, 3), false);
  eq("reset: the 4th is not", overResetLimit(4, 4), true);
  eq("reset: 10 from one address allowed", overResetLimit(1, 10), false);
  eq("reset: the 11th from one address is not", overResetLimit(1, 11), true);
  eq("reset: https link", resetLink("https://mcciapune.app", T), `https://mcciapune.app/reset-password?token=${T}`);
  eq("reset: base with a path or slash still lands on /reset-password", resetLink("https://mcciapune.app/", T), `https://mcciapune.app/reset-password?token=${T}`);
  eq("reset: plain http is refused", resetLink("http://mcciapune.app", T), null);
  eq("reset: http only for this computer", resetLink("http://localhost:3000", T), `http://localhost:3000/reset-password?token=${T}`);
  eq("reset: http 127.0.0.1 is this computer", resetLink("http://127.0.0.1:3100", T), `http://127.0.0.1:3100/reset-password?token=${T}`);
  eq("reset: a non-address is refused", resetLink("not a site", T), null);
  eq("reset: javascript: is refused", resetLink("javascript:alert(1)", T), null);
  const ok = (p: string) => resetPasswordSchema.safeParse(p).success;
  eq("reset: Abcdefg1 meets every rule", ok("Abcdefg1"), true);
  eq("reset: 7 characters is too short", ok("Abcdef1"), false);
  eq("reset: no uppercase is refused", ok("abcdefg1"), false);
  eq("reset: no number is refused", ok("Abcdefgh"), false);
  eq("reset: over 128 is refused", ok("A1" + "x".repeat(127)), false);
  eq("reset: rules shown are the three asked for", PASSWORD_RULES.map((r) => r.label), ["Minimum 8 characters", "At least one uppercase letter", "At least one number"]);
  eq("reset: rules tick one by one", PASSWORD_RULES.map((r) => r.test("Abc")), [false, true, false]);
  eq("reset: subject", RESET_SUBJECT, "Reset your MCCIA AppHub password");
  const html = resetEmailHtml("Asha <script>", `https://mcciapune.app/reset-password?token=${T}`);
  eq("reset: email greets by name, escaped", html.includes("Hi Asha &lt;script&gt;,") && !html.includes("<script>"), true);
  eq("reset: email button links to the reset page", html.includes(`href="https://mcciapune.app/reset-password?token=${T}"`) && html.includes("Reset Password →"), true);
  eq("reset: email says it expires in 1 hour", html.includes("This link expires in 1 hour."), true);
  eq("reset: email says what to do if not requested", html.includes("If you didn't request this, ignore this email. Your password will not be changed."), true);
  eq("reset: email signed by the team", html.includes("MCCIA AppHub Team"), true);
}

// Attendance: check-in, calendar, leave, comp-off, regularization, timesheets, feeds, roles (tests/attendance-unit.ts)
attendanceUnit(eq);

// The hub's profile photo and dark mode (tests/hub-profile-unit.ts)
hubProfileUnit(eq);

// Cabs Admin's compact ride tables: the date and time, Location and Return cells (tests/cabs-ride-format-unit.ts)
cabsRideFormatUnit(eq);
// ...and which rides are expired and the order they are listed in (tests/cabs-ride-order-unit.ts)
cabsRideOrderUnit(eq);

Promise.all([ssoTests, eruAsync, eruImports, attendanceUnitAsync(eq)]).then(() => {
  console.log(`\n${ok}/${ok + bad} unit checks passed`);
  process.exit(bad ? 1 : 0);
}, (e) => {
  console.error("FAIL async tests (single sign-on, ERU export and imports, Attendance push signing) crashed:", e);
  process.exit(1);
});

