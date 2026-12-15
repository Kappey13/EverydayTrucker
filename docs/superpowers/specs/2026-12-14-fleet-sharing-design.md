# Fleet sharing with Firebase — design

Date: 2026-12-14 · Status: approved 2026-12-15

## Why

Everyday Trucker is going to be offered to other trucking companies to run their fleets. Today every phone keeps its own private copy of the data, so an owner can't see a driver's fuel receipt, approve it, or know a medical card is about to expire unless they're holding the driver's phone. Sharing turns the fleet features that already exist (company code, owner/driver roles, Pending → Approved / Sent back, driver papers, fleet alerts) into something real companies can run on: drivers' phones and the office stay in step, and each company's data is walled off from every other company's.

Success looks like: a company that has never heard of us installs the app, the owner turns on sharing, three drivers join with the code, and from then on a driver's receipt scanned at a truck stop with one bar of signal lands in the owner's Approvals, gets approved, and shows as approved on the driver's phone — with nobody ever losing an entry.

## Goals

1. **Company accounts.** An owner creates a company online; the company gets a join code (the existing `S.code`, e.g. `LOF-4827`).
2. **Drivers join with the code.** A driver signs in, enters the code and their name; the owner approves the request and links it to a driver profile (an existing one or a new one).
3. **Everything syncs both ways, live**: trucks, drivers, entries (fuel, expenses, repairs, trips, inspections), driver and truck papers, documents, invoices, company settings (name, goal, services).
4. **Works with no signal.** Every action works offline and is sent when signal returns. Opening the app offline shows the last known data.
5. **Each company is walled off** by server-side security rules, not just by the app hiding things.
6. **Drivers see only their own things**: their profile, their truck, their entries, their papers, their pay. Owners see everything in their company.
7. **Approvals are real**: only owners can approve, send back or mark paid. A driver can't approve their own entry, even with a modified app.
8. **Scanned photos** (receipts, papers, BOLs) upload to company storage, shrunk first.
9. **Solo use is untouched.** Someone who never turns on sharing uses the app exactly as today: no account, all on the phone.
10. **Moving in.** Turning on sharing uploads the owner's existing trucks, drivers, papers and entries. Sample data is never uploaded.
11. **Leaving.** An owner can remove a driver (their phone loses access to company data and clears it). Any user can sign out. Any user can delete their account from inside the app (Google Play requires this for apps with accounts).
12. **Live in all three places**: website, Android app, and the Claude artifact (the artifact may stay solo-only if its sandbox blocks Firebase — see Constraints).

## Non-goals (for this project)

- Charging companies (subscriptions, billing). Planned next, not now.
- Office staff / dispatcher roles beyond "owner". One owner per company for now; a second owner login is a later step.
- A driver belonging to two companies at once.
- Hours of service / ELD, load tracking, IFTA quarterly return — separate projects, in that order after this one.
- A web dashboard separate from the app. The owner uses the same app (it already works on a computer in a browser).
- Real-time location sharing of trucks on a map.

## Anti-goals (would make this a failure even if it "works")

- **A driver's entry is ever silently lost** — e.g. two phones overwrite each other, or an offline entry disappears on reconnect.
- **One company can read another company's data**, by any means.
- **Solo users are forced to make an account** or see their app get slower or more complicated.
- **A driver can see other drivers' pay** or approve their own expenses.
- The app becomes unusable without signal.

## Constraints

- The app is a single-file vanilla JS PWA (`www/index.html`) with no build step, plus Capacitor 7 for Android/iOS. Data lives in memory arrays `E, T, D, DOCS, INV, MI` and object `S`, saved as one JSON blob in localStorage key `rl-data-v1`. Sharing must fit in without rewriting the app.
- Network from this build environment reaches `*.googleapis.com` (Firestore, Auth, Storage APIs) and npm, but not `www.gstatic.com`, so the Firebase JS SDK is installed from npm and bundled into one local file (`www/fb.js`) with esbuild; nothing is loaded from a CDN at runtime.
- Tests run against the **Firebase Emulator Suite** (Auth, Firestore, Storage) locally — Java 21 is available. No real Firebase project is needed to build or test.
- The real Firebase project must be created by the owner of the business under their Google account (about 10 minutes, guided). Until then the app ships with sharing hidden unless a project config is present.
- The Claude artifact runs in a sandbox that may block Firebase's servers; if so, the artifact shows sharing as "available in the app and website".
- Google Play requires in-app account deletion and a privacy policy URL for apps with sign-in.

## Approaches considered

1. **Google Firebase (Firestore + Auth + Storage)** — chosen. Offline persistence and sync are built in (the critical feature for drivers), per-company walls are enforced by security rules, free tier to start then pay-as-you-go. Trade-offs: lock-in to Google; fleet-wide reports (e.g. a quarter's IFTA) are clumsier than SQL and may later need a scheduled export.
2. **Supabase (Postgres)** — better for reports and accounting, but offline queue-and-catch-up would have to be hand-built (risk of lost entries) and its hosts are blocked from this environment.
3. **Own server** — full control, most work, ongoing upkeep (security updates, backups, outages). Makes sense at hundreds of fleets, not now.

The business owner chose Firebase on 2026-12-14.

## How it works

### What people see

**Owner, turning on sharing** (Settings › Company):

```
Company
  Lone Oak Freight                     [Save name]
  Sharing: off
  [ Turn on sharing ]   Lets your drivers use the app on their own phones.
```
→ sign in with email + password or "Continue with Google" (owners never use phone sign-in) → "Upload your trucks, drivers and papers? (Sample data stays behind.)" → sharing on:
```
  Sharing: on · 3 drivers joined · last synced 2 min ago
  Join code: LOF-4827   [Share code]
  Requests: Marcus Hill wants to join   [Approve as… ▾] [Decline]
```

**Driver, joining** (first-run welcome card gets a third choice, "I drive for a company"; also in Settings):
```
Join your company
  Company code  [ LOF-4827 ]
  Your name     [ Marcus Hill ]
  Cell number   [ (555) 555-0142 ]
  [ Text me a code ]  →  Code [ ______ ]  [ Send request ]
→ "Waiting for Lone Oak Freight to approve you"
→ once approved: their truck, papers and pay appear; the app is in company-driver view.
```

**Sync status** is a small line in Settings and a dot in the header only when something is waiting to send ("2 waiting to send · no signal"). No spinners blocking work.

### Sign-in (decided by the business owner, 2026-12-15)

- **Drivers sign in with their phone number** and a 6-digit text code. Nothing to remember; signing in again on a new phone is the same steps.
- **Owners sign in with email + password or "Continue with Google"**, so they can also use the office computer. A "Forgot password" link sends a reset email.
- On Android, phone and Google sign-in use the native Firebase plugin (`@capacitor-firebase/authentication`), which reads the text code automatically on most phones and handles Google's account picker; the result is passed into the web Firebase SDK so the rest of the app is the same everywhere. On the website, phone sign-in uses Firebase's invisible robot check (reCAPTCHA) and Google uses a popup.
- Text messages cost a small amount each after Firebase's free allowance; the setup checklist turns on a budget alert and limits text sign-in to the US and Canada to stop abuse.
- A driver's account is their phone number. If a driver gets a new number, the owner removes the old member and approves the new one, then links it to the same driver profile, so history is kept.
- Tests use the Auth emulator, which accepts phone sign-in without sending real texts (codes are read from the emulator).

### Data online (Firestore)

```
companies/{cid}                 name, code, ownerUid, goal, services, created
companies/{cid}/members/{uid}   role: owner|driver, status: pending|active|removed, name, driverId
companies/{cid}/drivers/{id}    the D record (n, e, r, ph, pp papers)
companies/{cid}/trucks/{id}     the T record (unit, VIN, odo, services, papers, open repairs, notes, d = driverId)
companies/{cid}/entries/{id}    the E record + by (uid), driverId, created, updated
companies/{cid}/docs/{id}       the DOCS record (+ driverId when it's a driver's paper)
companies/{cid}/invoices/{id}   the INV record
codes/{code}                    cid — lets a driver find a company by code
users/{uid}                     cid, role (so the app knows where to go after sign-in)
```
Photos: Storage `companies/{cid}/photos/{id}.jpg`.

Each record is its own document, so two phones changing different records never collide. Edits to the same record: the last change wins per field (Firestore merge); entries are only ever created by one phone and then changed by status, so real conflicts are rare.

Record ids become globally unique strings (today some ids are numbers like `Date.now()`); a small migration converts on upload.

### Who can do what (security rules, enforced by Firebase)

- Only active members of a company can read anything in it.
- Drivers can read: the company doc, their own member doc, their own driver record, the truck assigned to them, their own entries and docs. Not other drivers' records or pay.
- Drivers can create entries for themselves with status Pending, edit their own Pending/Sent-back entries, add papers to their own profile, and submit inspections (which add defects/notes to their own truck).
- Only the owner can: approve/send back/mark paid, add/edit/remove trucks and drivers, transfer trucks, approve join requests, change company settings.
- `codes/{code}` is readable by any signed-in user (to join); writing it is owner-only.
- Rules get their own test file run against the emulator.

### In the app

- A new sync layer (`www/sync.js`, loaded only when sharing is on) listens to the company's collections and keeps the in-memory arrays `E, T, D, DOCS, INV` up to date, then calls `render()` (or `soft()` when a form is open so typing is never lost).
- Every place that changes data (`E.push`, `Object.assign(dd, …)`, status changes, deletes) goes through small helpers (`putRec(kind, rec)`, `delRec(kind, id)`) that update memory, save locally, and — when sharing is on — write to Firestore. In solo mode the helpers just do what the app does today.
- Firestore's offline cache (IndexedDB) keeps everything readable and writable with no signal; writes queue and send on reconnect.
- localStorage keeps device-only things: look, tour state, trip in progress, time zone setting, the solo-mode data.
- `MI` (miles per driver) syncs as `miles/{driverId}`, written by that driver's phone (builder call, 2026-12-15: MI includes live trip miles not yet saved as entries, so it can't be recomputed from entries alone). Pay statements are computed from entries and MI as today.
- The current "Owner" toggle (`auth2`) becomes real: with sharing on, the Owner view exists only for the owner's account; driver accounts get the company-driver view and no toggle.

### Leaving and deleting

- Owner removes a driver → member status `removed`; that phone's listener gets refused, the app clears company data from the phone, and shows "You're no longer connected to Lone Oak Freight". Their past entries stay with the company.
- Sign out → company data cleared from the phone; solo data (if any) untouched.
- Delete account → for a driver: account deleted, entries stay with the company. For an owner: must confirm deleting the company and all its data (typed company name), or hand it over later (not in this project).

### Firebase project setup (for the business owner)

A short guided checklist (in the README and as a one-page walkthrough): create project → enable Email/Password, Google and Phone sign-in (US + Canada only), add the Android app's signing fingerprint (needed for phone and Google sign-in) → create Firestore and Storage → paste the web config into `www/fb-config.js` → deploy rules with one command. Budget alert set at a small amount so there are no surprise bills.

## Testing

- Rules tests against the emulator: every "who can do what" line above, including a second company trying to read the first.
- End-to-end Playwright tests with two browser contexts (owner phone, driver phone) against the emulator: join flow, entry sync both ways, approval reaching the driver, offline entry sent on reconnect (context set offline), removal clearing data.
- The existing 179 tests keep passing unchanged in solo mode.
- Android emulator test in CI gains one check that the app starts with sharing code present and sharing off.

## Left to the builder

- Exact module split, helper names, and bundling details.
- How photos are named and when they upload (before or after the entry; the entry must never wait on the photo).
- Exact wording of messages, within the app's existing plain style.
- Index definitions Firestore asks for.
