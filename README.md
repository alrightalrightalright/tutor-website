# Kayla's Tutoring

A mobile-friendly tutoring request site for Qatar. Students choose a year, subject, lesson format and a start time in Doha time. Lesson lengths increase in one-hour increments and must fit within uninterrupted tutor availability. They enter their full name and WhatsApp number. New students check a box to add their map pin. Coursework requests include a description for a quote. Students can opt to remember their contact details in the same browser and clear them from the details screen.

## GitHub Pages

The [public student guide](https://alrightalrightalright.github.io/tutor-website/) is served from `main` → `/docs` under **Settings → Pages**. It uses relative asset paths so it works at the repository URL. Edit `docs/index.html` to update the guide or its link to the booking application. The booking application has its own host and handles student details, availability, and tutor approvals.

## Run the preview on GitHub

[Open this repository in GitHub Codespaces](https://codespaces.new/alrightalrightalright/tutor-website). Select the main branch and create the codespace. It builds and starts the student booking form automatically. In the **Ports** tab, open **Student booking preview** on port **4173**. The preview uses sample availability and does not accept student submissions. Stop the codespace when finished.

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

Kayla can connect iCloud from the private tutor dashboard. Select **Connect Apple Calendar**, enter the Apple Account email and an [Apple app-specific password](https://support.apple.com/en-us/102654), then choose **Find my calendars**. Pick a writable calendar and select **Connect selected calendar**. The site checks availability before saving the connection. Save the tutor's WhatsApp number under **Booking settings** to enable student requests.

For self-hosting, set `CALENDAR_STORAGE_KEY` to 32 random bytes encoded as standard base64 in the hosting secret settings before deploying. Keep the key stable so the server can read the encrypted connection stored in D1. The dashboard setup supersedes the manual iCloud variables below. Changing the calendar affects future approvals. Existing Apple events stay in their original calendar.

Configure these runtime variables as secrets in your hosting dashboard. Keep credentials and private calendar collection URLs out of GitHub. Redeploy the same source after setting the values.

| Variable | Value |
| --- | --- |
| TUTOR_KEY | A random 32-byte or longer secret. The tutor's private bookmark is `https://YOUR-SITE/tutor#YOUR_KEY`. Anyone with that link can manage the site. Rotate the key if lost. |
| ICLOUD_USER | Tutor's Apple Account email |
| ICLOUD_APP_PASSWORD | A revocable Apple app-specific password generated at account.apple.com |
| ICLOUD_CALENDAR_URL | HTTPS CalDAV collection URL for the writable tutoring calendar |
| ICLOUD_BUSY_URLS | Optional comma-separated collection URLs for other calendars to check |
| TUTOR_WHATSAPP | Optional initial tutor WhatsApp number with country code. The tutor can set or edit it in the private dashboard. |

1. In Apple Calendar, create or choose a private writable iCloud calendar. Generate an app-specific password. Run `python scripts/find-icloud-calendars.py` locally to list collection URLs. The script prompts for the credential without echoing it. Set the returned collection URL, including its path. A public webcal subscription cannot create events. [Apple account setup](https://support.apple.com/en-us/102654)
2. Open the private tutor bookmark and enter the tutor’s regular WhatsApp number under **Booking settings**. Save the hours and rates. WhatsApp click-to-chat works without a Meta API token, business sender or approved message templates.
3. After saving a request, the site opens a draft addressed to the tutor. The student taps **Send**. After approving or declining, the tutor opens the decision draft from the request and taps **Send**. Opening or closing a draft does not change the saved booking.
4. Test a free time, a competing iCloud block, a decline, and both WhatsApp drafts on a phone in Qatar. Use consenting test recipients.

Checking **I’m a new student** opens the location picker and requests the current location. Returning students leave the checkbox clear and submit without sharing a location. Only name and phone are remembered on the device. The student can retry, tap the map, or enter coordinates manually. Each pin displays a Plus Code with a nearby reference city, or a full code for remote locations. Reference city coordinates are rounded from [GeoNames](https://www.geonames.org/QA/largest-cities-in-qatar.html) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Selecting or dragging a pin also looks up its building details using [Qatar GIS](https://services.gisqatar.org.qa/server/rest/services/Vector/QARS_WGS84_LOCATOR/GeocodeServer). The student can correct the nearest address or enter one manually. The saved request includes the selected coordinates and the student-reviewed address. Contact details and names are excluded from lookup requests.

## Deploy from GitHub to Cloudflare

The app runs on a Cloudflare Worker with a D1 database. The build embeds the static assets in the Worker. Keep production credentials in the host or GitHub Actions secret settings.

1. Choose the Cloudflare account that will host the student site. Set up its workers.dev subdomain, then create or select the D1 database named `little-study-studio` for this deployment. A new database starts empty.
2. In [GitHub Actions settings](https://github.com/alrightalrightalright/tutor-website/settings/secrets/actions), add the repository variables `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_D1_DATABASE_ID`. Add `CLOUDFLARE_API_TOKEN` as a repository **secret**. Scope the token to the intended account with permission to edit Workers scripts and D1.
3. Open the [Booking website workflow](https://github.com/alrightalrightalright/tutor-website/actions/workflows/website.yml) and select **Run workflow** on main. GitHub tests the app, checks that the preview starts, applies outstanding database migrations and publishes the Worker. Once the account and database variables are set, pushes to main run the same deployment automatically.
4. The deployment log shows the student URL. Configure the calendar, WhatsApp and tutor bookmark secrets in the Cloudflare Worker settings as described above. Use one production database for bookings. [Cloudflare deployment from GitHub Actions](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/)

The included Sites configuration uses the same Worker and D1 binding. Hosting applies its own migrations. GitHub Pages is static and its hosting terms restrict commercial transaction sites. [GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)
