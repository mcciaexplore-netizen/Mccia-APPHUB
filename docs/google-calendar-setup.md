# Google Calendar and Google Meet for Recruitment interviews

When this is set up, scheduling an interview in **Recruitment → Interviews**:

- creates an event on the MCCIA Google calendar, with the interviewer, the candidate and the person scheduling as guests;
- for a **Google Meet** interview, adds a Meet link to the event automatically;
- lets Google email everyone its invitation, and when an interview is cancelled, deletes the event (Google tells the guests).

Without it, Recruitment still works: HR pastes a meeting link ("Other link") or gives a location ("In person"), and every interview email
carries a calendar file (`interview.ics`) that adds the interview to Google Calendar, Outlook or Apple Calendar.

The setup takes about 15 minutes and is done once. Use the Google account whose calendar should hold the interviews (for example the HR or
AI Studio account). The Meet links and invitations come from that account.

---

## 1. Create a Google Cloud project

1. Sign in to <https://console.cloud.google.com> with that Google account.
2. Top bar → project picker → **New project**. Name it `MCCIA AppHub`, then **Create**, and make sure it is the selected project.

## 2. Turn on the Google Calendar API

1. Menu → **APIs & Services → Library**.
2. Search **Google Calendar API**, open it, press **Enable**.

## 3. Create the OAuth credentials

1. **APIs & Services → OAuth consent screen** (on newer consoles: **Google Auth Platform → Branding / Audience**).
   - User type: **Internal** if the account is part of MCCIA's Google Workspace. Otherwise **External**.
   - App name `MCCIA AppHub`, support email and developer email: that account.
   - Scopes: add `https://www.googleapis.com/auth/calendar.events`.
   - If you chose **External**: under **Audience**, press **Publish app** (to *In production*). An app left in *Testing* gets a refresh
     token that stops working after 7 days, and scheduling would then fail with "sign-in has expired".
2. **APIs & Services → Credentials → Create credentials → OAuth client ID**.
   - Application type: **Web application**, name `MCCIA AppHub Recruitment`.
   - Authorised redirect URIs: add `https://developers.google.com/oauthplayground`
   - **Create**, then copy the **Client ID** and **Client secret**.

## 4. Get the refresh token

1. Open <https://developers.google.com/oauthplayground>.
2. Gear icon (top right) → tick **Use your own OAuth credentials** → paste the Client ID and Client secret → close.
3. Left side, under "Input your own scopes", type `https://www.googleapis.com/auth/calendar.events` → **Authorize APIs**.
4. Sign in with the same Google account and allow access ("Google hasn't verified this app" may show: **Advanced → Go to MCCIA AppHub**,
   it is your own app).
5. **Exchange authorization code for tokens**. Copy the **Refresh token** (it starts with `1//`).

## 5. Add to Vercel

Vercel → the App Hub project → **Settings → Environment Variables**, for **Production** (and Preview if you test there):

| Name | Value |
|---|---|
| `GOOGLE_CALENDAR_CLIENT_ID` | the Client ID from step 3 |
| `GOOGLE_CALENDAR_CLIENT_SECRET` | the Client secret from step 3 |
| `GOOGLE_CALENDAR_REFRESH_TOKEN` | the refresh token from step 4 |
| `GOOGLE_CALENDAR_ID` | optional: leave it out to use the account's own calendar (`primary`), or a shared calendar's ID (Google Calendar → the calendar's settings → *Integrate calendar* → Calendar ID) |

Then **Redeploy**. In **Schedule interview**, "Google Meet (auto-generated)" now appears as the first meeting type.

---

## If something goes wrong

The schedule form shows the reason, and nothing is saved, so HR can choose "Other link" and carry on.

- **"Google Calendar's sign-in has expired or was revoked"**: the refresh token no longer works (the app was left in *Testing*, the
  password changed, or access was removed at <https://myaccount.google.com/permissions>). Repeat step 4 and replace
  `GOOGLE_CALENDAR_REFRESH_TOKEN`.
- **"The Google calendar … was not found"**: `GOOGLE_CALENDAR_ID` is wrong, or that account cannot edit the calendar. Remove it to use
  `primary`.
- **"Google Calendar refused the event (403)"**: the Calendar API is not enabled (step 2), or the `calendar.events` scope was not given
  (step 4).
- Details are in Vercel → Logs: search `[recruitment] Google`.

To switch the integration off, delete the `GOOGLE_CALENDAR_*` variables and redeploy. Interviews already scheduled keep their Meet links.
