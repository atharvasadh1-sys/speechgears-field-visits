# Speechgears – Field Visit Tracking & Geo-Tagged Photo Verification

A mobile-first web app that replaces the WhatsApp photo group. Every field visit is recorded with a **live in-app camera photo**, **device GPS (with accuracy)**, a **server timestamp**, a **unique Visit ID** and an **app-generated watermark**. Each submission then goes through **automated fraud checks**, and managers review the results on a dashboard.

| | |
|---|---|
| Frontend | React 18 + Vite + Tailwind CSS |
| Backend / DB | Supabase (PostgreSQL, Auth, Storage, Edge Function) |
| Maps | OpenStreetMap + Leaflet (no API key needed) |
| Address lookup | OpenStreetMap Nominatim reverse geocoding |
| Excel export | ExcelJS (`.xlsx`) + CSV |

---

## Setup takes about 30–45 minutes. You need:

1. A **Supabase** account (free to start): https://supabase.com
2. A **GitHub** account and a **Vercel** account (free) for the public HTTPS link – or your existing Hostinger hosting (see Step 5C).
3. **Node.js 18+** on your computer only if you want to run or build it locally.

---

## Step 1 – Create the Supabase project

1. Go to https://supabase.com/dashboard → **New project**.
2. Name: `speechgears`. Choose a strong database password (save it). Region: **South Asia (Mumbai)**.
3. Wait about 2 minutes for it to finish setting up.

## Step 2 – Create the database (one copy-paste)

1. In your project, open **SQL Editor** → **New query**.
2. Open `supabase/schema.sql` from this folder, copy **all** of it, paste it in, and click **Run**. You should see "Success. No rows returned".
   This creates the tables, the security rules, the fraud-check logic, the dashboard functions and the private `visit-photos` storage bucket.
3. **Turn off public sign-ups** (important – otherwise anyone with the link could register):
   **Authentication → Sign In / Providers → turn off "Allow new users to sign up"** → Save.
   Only admins will create logins (from the app's Team page).

## Step 3 – Get your keys (where they go)

In Supabase open **Project Settings → API Keys** (some dashboards show it as **Settings → API**). Copy:

| Value | Where to find it | Put it in |
|---|---|---|
| Project URL | `https://xxxx.supabase.co` (Project Settings → Data API, or the top of the API page) | `VITE_SUPABASE_URL` |
| anon / publishable key | "anon public" key (or `sb_publishable_…`) | `VITE_SUPABASE_ANON_KEY` |

- **Running locally:** copy `.env.example` to `.env` and paste the two values.
- **On Vercel / Netlify:** add the same two names under the project's **Environment Variables**.
- **Never** put the `service_role` / secret key in the app or in `.env`. The app doesn't need it. Only the Edge Function uses it, and Supabase supplies it to the function automatically.

## Step 4 – Create the first admin and the user-management function

**4a. Your admin login**

1. Supabase → **Authentication → Users → Add user → Create new user**. Enter your email and a password, and tick **Auto Confirm User**.
2. **SQL Editor** → run (with your own details):
   ```sql
   update public.profiles
      set role = 'admin', full_name = 'Your Name', employee_id = 'SGADMIN1'
    where email = 'you@speechgears.com';
   ```

**4b. Deploy the `admin-users` Edge Function** (this lets admins create salesperson logins and reset passwords from the Team page)

*Option 1 – Dashboard (no install):* Supabase → **Edge Functions → Deploy a new function → Via Editor**. Name it exactly `admin-users`, paste the contents of `supabase/functions/admin-users/index.ts`, and click **Deploy**.

*Option 2 – Command line:*
```bash
npx supabase login
npx supabase link --project-ref YOUR-PROJECT-REF     # the "xxxx" in xxxx.supabase.co
npx supabase functions deploy admin-users
```

If you skip 4b, you can still add people manually in **Authentication → Users → Add user** (they are created as salespeople), then set their name and Employee ID on the app's Team page.

## Step 5 – Publish the app (public HTTPS link)

HTTPS is required: phones only allow camera and GPS access on secure (`https://`) sites.

**A. Vercel (recommended)**
1. Put this folder in a new GitHub repository (on github.com: **New repository → upload files**, or `git push`).
2. https://vercel.com → **Add New → Project** → import the repo. Framework preset: **Vite** (detected automatically).
3. Under **Environment Variables**, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` → **Deploy**.
4. You get a link like `https://speechgears-visits.vercel.app`. You can attach your own domain (for example `visits.speechgears.com`) under **Settings → Domains**.

**B. Netlify:** same idea. Import from GitHub, build command `npm run build`, publish directory `dist`, and add the two environment variables.

**C. Hostinger (or any Apache host) with SSL enabled:**
```bash
npm install
cp .env.example .env      # paste your two values
npm run build
```
Upload the **contents** of the `dist/` folder (including the hidden `.htaccess`) to `public_html` (or a subdomain folder). Make sure SSL is active for the domain.

## Step 6 – Add your team and go live

1. Open your link → sign in as admin → **Team → Add person**. Enter name, Employee ID, email and a temporary password.
2. Send each salesperson the link plus their email and password. On their phone they should open it in **Chrome (Android)** or **Safari (iPhone)** and allow **Location** and **Camera** when asked. Tip: "Add to Home screen" gives them an app-like icon.

### First-run test checklist
- [ ] Salesperson: New Visit shows coordinates, accuracy and address → camera opens → photo shows the watermark → submit → status appears.
- [ ] Deny location in the browser → the visit cannot be submitted, and the error shows up for admins (Visits → Status: "Incomplete").
- [ ] Admin: the visit appears on the Dashboard, in Visits, and on the Map. Open it → inspect the watermarked and original photo → save a decision.
- [ ] Export Excel → open the file and click a photo link.
- [ ] Salesperson B cannot see Salesperson A's visits.

---

## How it works

### Visit flow (salesperson, about 1 minute)
1. **Open New Visit.** The server creates a draft with a **Visit ID** (`SG-YYMMDD-#####`) and records the **server time** the form was opened.
2. **Live location** is captured automatically (high-accuracy GPS, up to 20 s, best fix kept), then shown with accuracy, address, a Google Maps link and a mini map. There is **no way to type or edit coordinates**. Accuracy worse than ±100 m shows a warning.
3. **In-app camera.** The photo is taken from the live camera stream. The app has **no gallery or file upload anywhere**. At the moment of capture the app takes a **fresh GPS fix** and stamps the photo with *Speechgears · name · employee ID · Visit ID · date/time · GPS ± accuracy · address*.
4. **Details:** centre, doctor, contact (optional), city and state (pre-filled from GPS), visit type, purpose and remarks.
5. **Submit.** The **original** and **watermarked** photos are uploaded to a private bucket. The server validates everything, stamps the **server submission time** and runs the fraud checks.

### Automated checks (run on the server, in `evaluate_visit()`)

| Check | Severity |
|---|---|
| Photo byte-identical to an earlier visit (SHA-256) | High |
| Photo nearly identical (perceptual hash ≤ 4/64 bits different) / similar (≤ 10) | High / Medium |
| Coordinates exactly identical (6 decimals) to another visit – typical of mock-GPS apps | High |
| Within 25 m of the same person's earlier visit logged under a *different* centre name (90 days) | Medium (High if 3 or more) |
| Impossible travel since previous visit (> 2 km at > 80 km/h) | High |
| Less than 10 minutes since previous visit | Medium |
| GPS accuracy worse than ±100 m / ±500 m | Medium / High |
| Entered city doesn't match the GPS address (handles Bangalore/Bengaluru, Bombay/Mumbai, etc.) | Medium |
| Device photo time before form-open or after submission (clock tampering) | Medium |
| GPS fix more than 2 minutes apart from photo capture | Medium |
| Location / camera permission errors during capture | Low |
| Photo location more than 500 m from where the form was opened | Low |
| Submitted more than 60 minutes after the photo was taken | Low |

**Status rule – no one is labelled on one signal:** no flags → **Verified**. Any flag → **Needs Review**. **Suspicious** only when there are two or more high flags, or one high plus another flag, or three or more medium flags. **Rejected** is set only by a manager. Every manager decision is logged with who made it, when, and the note.

To change thresholds, edit the numbers in `evaluate_visit()` in `schema.sql` and re-run the file (it is safe to re-run).

### Security
- Row Level Security: salespeople can read **only their own** visits and photos. Admins can read everything.
- Nobody can insert or edit visits directly. Writes only go through server functions that validate input. Salespeople can't change status, coordinates or timestamps after submission, and can't overwrite or delete photos.
- Photos are stored in a **private** bucket and shown through short-lived signed links. Links in Excel exports stay valid for 7 days.
- Roles can't be self-assigned. Only an existing admin (or the service key) can create admins.

---

## Honest limitations (and practical alternatives)

**"Verified" means the automated checks passed, not that physical presence is proven.** The app records where the **device said** it was, and the detail page says this explicitly.

| Limitation | Why | Practical mitigation |
|---|---|---|
| GPS can be spoofed | On Android, "mock location" apps, emulators and browser developer tools can feed fake coordinates. Web browsers can't detect this (native apps can). | The identical-coordinate, impossible-travel, repeated-location and city checks catch common patterns. For stronger assurance, build a small native Android wrapper that uses mock-location detection and Play Integrity. |
| Camera feed can be faked | Virtual-camera software, or photographing an old photo on a screen. | Perceptual-hash matching catches re-shot old photos if they're similar. Ask staff to include the doctor's nameplate or the reception board in every photo, and do spot checks. |
| Photo fingerprints are computed on the phone | A technically skilled user could tamper with the browser. | The server also stores both images. A Supabase Edge Function could re-hash photos server-side if this becomes a concern. |
| Indoor GPS is weaker | Hospitals and basements reduce accuracy. | Staff can tap **Recapture location** near a window. Low-accuracy visits go to review instead of being rejected. |
| Needs internet to submit | Photos and data are sent immediately. | Low data use: one photo pair is about 1 MB. |
| Address lookup uses free OpenStreetMap | Fair-use limit of about 1 request per second, and some Indian addresses are vague. | Fine for a sales team. For high volume, switch `reverseGeocode()` in `src/lib/geo.js` to the Google Geocoding API. |

**Strongest add-on (recommended next step):** *centre geofencing.* Save each centre's coordinates on its first verified visit, then automatically compare later visits against them.

**Storage:** each visit stores two photos (about 1 MB total). Supabase's free plan storage will fill up after roughly 1,000 visits, so plan to move to a paid Supabase plan once you're live (check https://supabase.com/pricing for current limits).

---

## Project structure
```
supabase/schema.sql                    Database, security rules, fraud checks, storage bucket
supabase/functions/admin-users/        Edge Function: create logins / reset passwords (admin only)
src/lib/geo.js                         GPS capture, reverse geocoding
src/lib/image.js                       Watermark, SHA-256 and perceptual hash
src/lib/export.js                      Excel / CSV export (Visits + Daily Summary sheets)
src/components/CameraCapture.jsx       Live in-app camera (no gallery)
src/pages/sales/NewVisit.jsx           Salesperson visit flow
src/pages/sales/MyVisits.jsx           Salesperson's own history
src/pages/admin/Dashboard.jsx          KPIs, 14-day chart, performance, needs-attention
src/pages/admin/Visits.jsx             Visit history, filters, export
src/pages/admin/VisitDetail.jsx        Photo inspection, evidence, manager review
src/pages/admin/MapView.jsx            Map with photo pins
src/pages/admin/Team.jsx               Add / edit / deactivate people, reset passwords
```

Local development: `npm install` → create `.env` → `npm run dev`, then open the printed URL. To test the camera on a phone, use the deployed HTTPS link (phones block camera and GPS on plain `http://` network addresses).
