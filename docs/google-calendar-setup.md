# Google Calendar and Google Meet for Recruitment interviews (service account)

The App Hub signs in to Google Calendar as a **service account**: a robot Google account with its own key. Unlike a person's sign-in, it
does not expire, so nothing has to be renewed.

When this is set up, scheduling an interview in **Recruitment → Interviews** creates an event on the MCCIA interview calendar, and
cancelling the interview deletes it. What else happens depends on one choice, made in step 6:

| | Calendar only (steps 1 to 5) | With a Workspace user to act as (step 6) |
|---|---|---|
| Event on the MCCIA calendar | yes | yes |
| Interviewer, candidate and HR as guests, Google's invitation emails | no | yes |
| "Google Meet (auto-generated)" meeting type | offered (see below) | yes |
| Our own interview emails (Join / Add to Calendar buttons, `interview.ics`) | yes | yes |

Google does not let a service account invite guests on its own. That needs step 6, which only a **Google Workspace** admin can do (it
is not possible with a personal Gmail account). Everyone still gets our emails, with the Join button and the calendar file, which adds
the interview to Google Calendar, Outlook or Apple Calendar.

"Google Meet (auto-generated)" is offered as soon as steps 1 to 5 are done: the App Hub asks Google for a Meet link on the event, saves
it with the interview and puts it in the emails. Google often refuses Meet links to a service account acting as itself; then the
schedule form says so, nothing is saved, and HR picks "Other link" (a link from meet.google.com/new) or "In person". Step 6 makes Meet
links reliable.

Without any of this, Recruitment works as before: HR pastes a meeting link or gives a location, and the emails carry the calendar file.

---

## 1. Create a Google Cloud project

1. Sign in to <https://console.cloud.google.com> (ideally with an MCCIA Google Workspace account).
2. Top bar → project picker → **New project**. Name it `MCCIA AppHub`, then **Create**, and make sure it is the selected project.

## 2. Turn on the Google Calendar API

**APIs & Services → Library** → search **Google Calendar API** → open it → **Enable**.

## 3. Create the service account and its key

1. **IAM & Admin → Service Accounts → Create service account**.
   - Name `apphub-recruitment`. **Create and continue**, skip the optional roles, **Done**.
2. Open the new service account. Copy its **email** (it ends in `@…iam.gserviceaccount.com`).
3. **Keys → Add key → Create new key → JSON → Create.** A `.json` file downloads. Keep it safe: it is the password of this account.
   (If **Create new key** is greyed out, your organisation blocks service-account keys: a Google Cloud admin must allow it, policy
   `iam.disableServiceAccountKeyCreation`.)

## 4. Share the interview calendar with the service account

1. In Google Calendar (as an MCCIA user), create a calendar for interviews (**Other calendars → + → Create new calendar**, e.g.
   `MCCIA Interviews`), or pick an existing shared one.
2. That calendar's **Settings and sharing → Share with specific people → Add people**: paste the service account's email, permission
   **Make changes to events** → **Send**.
3. On the same page, under **Integrate calendar**, copy the **Calendar ID** (e.g. `c_abc123…@group.calendar.google.com`).

## 5. Add to Vercel

Vercel → the App Hub project → **Settings → Environment Variables**, for **Production** (and Preview if you test there):

| Name | Value |
|---|---|
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | the service account's email (step 3) |
| `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` | from the JSON file, the value of `"private_key"`: everything from `-----BEGIN PRIVATE KEY-----` to `-----END PRIVATE KEY-----\n`. Paste it as it is, with the `\n` in it (the App Hub turns them into line breaks), or with real line breaks. |
| `GOOGLE_CALENDAR_ID` | the Calendar ID from step 4 |

Delete the old `GOOGLE_CALENDAR_CLIENT_ID`, `GOOGLE_CALENDAR_CLIENT_SECRET` and `GOOGLE_CALENDAR_REFRESH_TOKEN` if they are there: they
are no longer read.

Then **Redeploy**. Scheduled interviews now appear on that calendar.

## 6. (Optional, Google Workspace only) Guests, invitations and Google Meet

This lets the service account act as one MCCIA user (for example `aistudio@mcciapune.com`), so its events can have guests and Meet links are reliable.
A **Google Workspace super admin** does it once:

1. In Google Cloud, open the service account → **Details** → copy the **Unique ID** (a long number; also the `client_id` in the JSON file).
2. <https://admin.google.com> → **Security → Access and data control → API controls → Manage Domain Wide Delegation → Add new**.
   - Client ID: that Unique ID.
   - OAuth scopes: `https://www.googleapis.com/auth/calendar`
   - **Authorise**.
3. In Vercel add `GOOGLE_CALENDAR_IMPERSONATE` = the MCCIA user to act as (e.g. `aistudio@mcciapune.com`). That user must be able to edit
   the calendar in `GOOGLE_CALENDAR_ID`. Its own calendar also works: then `GOOGLE_CALENDAR_ID` can be that user's email or `primary`.
4. **Redeploy**. Guests now get Google's invitations, from that user.

---

## If something goes wrong

The schedule form shows the reason, and nothing is saved, so HR can choose "Other link" and carry on. Details are in Vercel → Logs,
search `[recruitment] Google`.

- **"Google refused the service account's sign-in"**: the email or private key is wrong or incomplete. Paste the whole `private_key`
  again, including the BEGIN and END lines.
- **"The Google calendar … was not found, or it is not shared with the service account"**: check `GOOGLE_CALENDAR_ID`, and that step 4
  shared it with the service account's email.
- **"The service account may not change that calendar"**: the share in step 4 must be **Make changes to events**, and the Calendar API
  must be on (step 2).
- **"Google refused to let the service account act as GOOGLE_CALENDAR_IMPERSONATE"**: step 6.2 was not done, used another Client ID, or
  a different scope.
- **"Google would not create a Meet link on this calendar for the service account"**: Google refuses Meet to a service account acting
  as itself on this calendar. Use "Other link" with a link from meet.google.com/new, or set up step 6.
- **"Google does not let the service account invite guests"**: step 6 is missing; schedule with "Other link" or "In person", or set it up.

To switch the integration off, delete the `GOOGLE_*` variables and redeploy. Interviews already scheduled keep their links.
