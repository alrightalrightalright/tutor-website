# Kayla's Tutoring

A mobile-friendly tutoring request site for Qatar. Students choose a year, subject, lesson format and a start time in Doha time. Lesson lengths increase in one-hour increments and must fit within uninterrupted tutor availability. They enter their full name and WhatsApp number. New students check a box to add their map pin. Coursework requests include a description for a quote. Students can opt to remember their contact details in the same browser and clear them from the details screen.

## GitHub Pages

The [public student guide](https://alrightalrightalright.github.io/tutor-website/) is served from `main` → `/docs` under **Settings → Pages**. It uses relative asset paths so it works at the repository URL. Edit `docs/index.html` to update the guide or its link to the booking application. The booking application has its own host and handles student details, availability, and tutor approvals.

## Run the preview on GitHub

[Open this repository in GitHub Codespaces](https://codespaces.new/alrightalrightalright/tutor-website). Select the main branch and create the codespace. It builds and starts the student booking form automatically. In the **Ports** tab, open **Student booking preview** on port **4173**. The preview uses sample availability and does not accept student submissions. Stop the codespace when finished.

## Tutor workflow

Open the private tutor bookmark to see **My calendar** at the top of the tutor desk. Browse by week or jump to a date. Each week starts on Sunday and uses Doha time. The calendar lists confirmed lessons and private time blocks. To close a time, choose **Block time**, enter a date and time range, and save. Choose **Unblock** to release it.

Student requests stay pending until Kayla approves them. Approval reserves the full lesson and adds it to the calendar. Blocks and confirmed lessons remove overlapping start times from student availability. Students only see available times. Kayla can change year groups, subjects, rates and weekly hours in **Booking settings**. Blank rates are quoted individually before approval.

The initial hours are 15:00 to 20:00 every day. Set the tutor's actual hours before opening bookings. Students can request dates within the next 60 days.

## Run locally

Use Node 24 or newer. From this directory run:

```sh
node scripts/build.mjs
node --test
node scripts/preview.mjs
```

Open http://127.0.0.1:4173. This local preview offers example times and keeps submission disabled. The mock integration tests use local SQLite and never contact either provider.

## Connect the live services

The standalone calendar uses the booking database and requires no calendar account. For self-hosting, set the private runtime secret `TUTOR_KEY` to a random value of at least 32 bytes. Open the private bookmark at `https://YOUR-SITE/tutor#YOUR_KEY`. Anyone with that bookmark can manage the site.

Save the tutor's regular WhatsApp number with country code under **Booking settings** to open student requests. The optional `TUTOR_WHATSAPP` environment variable supplies an initial number. Students tap **Send** in WhatsApp after submitting a request. After approving or declining, Kayla can open the decision draft and tap **Send**. Earlier installations with an iCloud connection keep their existing synchronization.

Checking **I’m a new student** opens the location picker and requests the current location. Returning students leave the checkbox clear and submit without sharing a location. Only name and phone are remembered on the device. The student can retry, tap the map, or enter coordinates manually. Each pin displays a Plus Code with a nearby reference city, or a full code for remote locations. Reference city coordinates are rounded from [GeoNames](https://www.geonames.org/QA/largest-cities-in-qatar.html) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)). Selecting or dragging a pin also looks up its building details using [Qatar GIS](https://services.gisqatar.org.qa/server/rest/services/Vector/QARS_WGS84_LOCATOR/GeocodeServer). The student can correct the nearest address or enter one manually. The saved request includes the selected coordinates and the student-reviewed address. Contact details and names are excluded from lookup requests.

## Deploy from GitHub to Cloudflare

The app runs on a Cloudflare Worker with a D1 database. The build embeds the static assets in the Worker. Keep production credentials in the host or GitHub Actions secret settings.

1. Choose the Cloudflare account that will host the student site. Set up its workers.dev subdomain, then create or select the D1 database named `little-study-studio` for this deployment. A new database starts empty.
2. In [GitHub Actions settings](https://github.com/alrightalrightalright/tutor-website/settings/secrets/actions), add the repository variables `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_D1_DATABASE_ID`. Add `CLOUDFLARE_API_TOKEN` as a repository **secret**. Scope the token to the intended account with permission to edit Workers scripts and D1.
3. Open the [Booking website workflow](https://github.com/alrightalrightalright/tutor-website/actions/workflows/website.yml) and select **Run workflow** on main. GitHub tests the app, checks that the preview starts, applies outstanding database migrations and publishes the Worker. Once the account and database variables are set, pushes to main run the same deployment automatically.
4. The deployment log shows the student URL. Configure WhatsApp and the private tutor bookmark in the Cloudflare Worker settings as described above. Use one production database for bookings. [Cloudflare deployment from GitHub Actions](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/)

The included Sites configuration uses the same Worker and D1 binding. Hosting applies its own migrations. GitHub Pages is static and its hosting terms restrict commercial transaction sites. [GitHub Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)
