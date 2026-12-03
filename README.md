# Little Study Studio

A mobile-friendly tutoring request site for Qatar. Students choose a year, subject, lesson format and a start time in Doha time. Lesson lengths increase in one-hour increments and must fit within uninterrupted tutor availability. They enter their full name, school, WhatsApp number and map pin. Coursework requests include a description for a quote. Students can opt to remember their contact details in the same browser and clear them from the details screen.

## Tutor workflow

Open the private tutor bookmark. The tutor desk lists incoming requests and lets you change year groups, subjects, hourly rates and weekly hours. Blank rates are quoted individually. Agree the coursework price with the student before entering it on approval. Pending requests do not create events. Approval checks iCloud again and adds one event. A conflicting event keeps the request pending. Declines leave the calendar untouched. Put appointments and time off in the connected Apple Calendar collection. Extra calendars can also contribute busy time.

The initial hours are 15:00–20:00 every day. Set the tutor's actual hours before opening bookings. Dates are offered for 60 days. On providers without free/busy reports, matching calendar events (including transparent events) conservatively block the affected slot. The tutor must use an iCloud calendar, rather than a local “On My iPhone” calendar.

## Run locally

Use Node 24 or newer. From this directory run:

```sh
node scripts/build.mjs
node --test
node scripts/preview.mjs
```

Open http://127.0.0.1:4173. This local preview offers example times and keeps submission disabled. The mock integration tests use local SQLite and never contact either provider.

## Connect the live services

Configure these runtime variables as secrets in your hosting dashboard. Keep credentials and private calendar collection URLs out of GitHub. Redeploy the same source after setting the values.

| Variable | Value |
| --- | --- |
| TUTOR_KEY | A random 32-byte or longer secret. The tutor's private bookmark is `https://YOUR-SITE/tutor#YOUR_KEY`. Anyone with that link can manage the site. Rotate the key if lost. |
| ICLOUD_USER | Tutor's Apple Account email |
| ICLOUD_APP_PASSWORD | A revocable Apple app-specific password generated at account.apple.com |
| ICLOUD_CALENDAR_URL | HTTPS CalDAV collection URL for the writable tutoring calendar |
| ICLOUD_BUSY_URLS | Optional comma-separated collection URLs for other calendars to check |
| WA_PHONE_ID | Registered WhatsApp Business Platform sender's phone number ID |
| WA_TOKEN | WhatsApp Business Platform access token with messaging permission |
| WA_GRAPH_VERSION | Supported Graph API version including the v prefix |
| TUTOR_WHATSAPP | Tutor's opted-in recipient number with country code, separate from the sending number |
| WA_REQUEST_TEMPLATE | Approved utility template name for tutor requests |
| WA_DECISION_TEMPLATE | Approved utility template name for student decisions |
| WA_LANGUAGE | Exact approved template language code, defaults to en |

1. In Apple Calendar, create or choose a private writable iCloud calendar. Generate an app-specific password. Run `python scripts/find-icloud-calendars.py` locally to list collection URLs. The script prompts for the credential without echoing it. Set the returned collection URL, including its path. A public webcal subscription cannot create events. [Apple account setup](https://support.apple.com/en-us/102654)
2. In Meta WhatsApp Manager, register a business sender and submit the two utility templates below in your chosen language. Use positional text parameters. Configure the approved names and a server-side access token. Confirm that the tutor consents to notifications. Students opt in on the form. [WhatsApp Business Platform](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview)
3. Configure the private tutor bookmark, set teaching hours and check the rates. A new request alerts the tutor. An approval or decline alerts the student. Failed submissions to the WhatsApp API stay in the tutor's retry queue. Acceptance by Meta does not establish handset delivery. Cloudflare cron retries the queue every ten minutes when deployed with the supplied Wrangler configuration. On Sites, use the tutor desk's retry button.
4. Before sharing with students, run an end-to-end booking on a phone in Qatar. Use a consenting test recipient. Add a competing busy block before approval, verify the conflict, then try a free time. Check that exactly one event appears and both WhatsApp messages arrive. Test decline and the returning-student option.

### WhatsApp template bodies

**Tutor request**

New tutoring request from {{1}}. School {{2}}. Phone {{3}}. Year group {{4}}. Subject {{5}}. Format {{6}}. Requested time {{7}}. Rate {{8}}. Location {{9}}. Lesson notes {{10}}. Please review in your tutor desk.

**Student decision**

Hi {{1}}, your tutoring request has been {{2}}. Subject {{3}}. Time {{4}}. Format {{5}}. Rate {{6}}. Contact your tutor if you need to discuss this lesson.

## Deploy from GitHub to Cloudflare

The app runs on a Cloudflare Worker with a D1 database. The build embeds the static assets in the Worker. Use a private repository for source and expose only the booking website publicly.

1. Sign in to your Cloudflare account and create a D1 database named `little-study-studio`. Copy its database ID into `wrangler.jsonc`, replacing the placeholder.
2. With Wrangler authenticated, run `npx wrangler d1 migrations apply DB --remote`. Apply future new migrations before deploying code that uses them.
3. Connect the GitHub repository using Workers Builds. Use `node scripts/build.mjs` as the build command and `npx wrangler deploy` as the deploy command. Set the runtime secrets above in the Worker settings, and deploy. Use a single production deployment to avoid splitting requests across databases.
4. The student link is the Worker URL or an attached domain. Give only the tutor the private bookmark. [Cloudflare GitHub integration](https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/github-integration/)

The included Sites configuration uses the same Worker and D1 binding. Hosting applies its own migrations. GitHub Pages is static and its hosting terms restrict commercial transaction sites. [GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)
