# Fleet Sharing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let trucking companies share one fleet's data across the owner's and drivers' phones through Firebase, walled off per company, working offline, with solo use unchanged.

**Architecture:** The app keeps its in-memory arrays (`E, T, D, DOCS, INV, MI`) as the single source the screens read. A sync module diffs those arrays against what was last sent on every `save()` and writes only changed records to Firestore; Firestore listeners merge other phones' changes back into the arrays and re-render. Firestore's offline cache queues writes with no signal. Security rules, not the app, enforce company walls and owner-only actions.

**Tech Stack:** Firebase JS SDK v11 (Auth, Firestore, Storage) bundled with esbuild into one local file; `@capacitor-firebase/authentication` for native phone/Google sign-in on Android; Firebase Emulator Suite + `@firebase/rules-unit-testing` + Playwright for tests.

**Spec:** `docs/superpowers/specs/2026-12-14-fleet-sharing-design.md`

## Global Constraints

- Solo mode (sharing never turned on) must behave exactly as today: no account, no network calls to Firebase, all 179 tests in `tests/app.test.js` pass unchanged.
- No runtime loading from a CDN: the SDK is bundled to `www/fb.js` and loaded only when `window.FB_CONFIG` is set.
- Sharing UI is hidden when `window.FB_CONFIG` is `null` (the default in `www/fb-config.js` until the real project exists).
- Drivers sign in with phone number + 6-digit text code; owners with email + password or Google. Owners never use phone sign-in.
- Phone sign-in limited to US + Canada (+1 numbers); the UI accepts 10-digit US/Canada numbers and normalises to `+1XXXXXXXXXX`.
- One owner per company; one company per account.
- Sample data (`S.sample` true) is never uploaded.
- Firestore paths exactly as the spec: `companies/{cid}`, `companies/{cid}/members/{uid}`, `.../drivers/{id}`, `.../trucks/{id}`, `.../entries/{id}`, `.../docs/{id}`, `.../invoices/{id}`, `codes/{code}`, `users/{uid}`; photos at Storage `companies/{cid}/photos/{id}.jpg`. Plus `.../miles/{driverId}` (builder call, see Task 3).
- Copy in the app's plain style; messages named in the spec are used verbatim: "Waiting for {company} to approve you", "You're no longer connected to {company}".
- Commits end with the session's attribution lines; never commit `signing/`, `google-services.json`, or a real `fb-config.js` with keys from a non-demo project (the demo config is fine).
- Bump `www/sw.js` cache version once per task that changes `www/`.

## Review Focus

1. **Two phones edit the same truck at once** (owner edits odometer while driver submits an inspection adding a defect): both changes survive, because writes merge per field. Test in Task 5.
2. **Remote change arrives while a form is open**: typing is never lost; the screen catches up when the form closes (`soft()`). Test in Task 5.
3. **Driver's app is tampered to write another driver's entry or approve its own**: rules reject it, and the app rolls the local copy back to the server copy instead of showing a fake "Approved". Tests in Task 2 and Task 5.
4. **Phone goes offline mid-trip and the app is closed and reopened offline**: entries made offline are still there after reopen and are sent on reconnect. Test in Task 5.
5. **Owner turns sharing on with sample data still loaded**: nothing sample-related is uploaded and the owner is told to clear sample data or start fresh. Test in Task 6.

---

### Task 1: Firebase tooling, bundle and emulator test harness

**Files:**
- Modify: `package.json` (devDependencies `firebase@^11`, `firebase-tools@^13`, `esbuild`, `@firebase/rules-unit-testing@^4`; scripts below)
- Create: `src/fb-entry.js`, `www/fb-config.js`, `firebase.json`, `.firebaserc` (project `demo-everyday-trucker`), `firestore.rules` (deny-all placeholder), `storage.rules` (deny-all placeholder), `firestore.indexes.json`
- Create: `www/fb.js` (build output, committed so the static site and Capacitor need no build step)
- Create: `tests/fleet.test.js` (Playwright, two contexts helper; first smoke test)
- Modify: `www/index.html` (load `fb-config.js`; load `fb.js` lazily only when `FB_CONFIG` is set)

**Interfaces:**
- Produces: `window.FBK` — the bundled SDK surface: `{initializeApp, getAuth, connectAuthEmulator, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, GoogleAuthProvider, signInWithPopup, signInWithCredential, PhoneAuthProvider, RecaptchaVerifier, signInWithPhoneNumber, onAuthStateChanged, signOut, deleteUser, initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator, doc, collection, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot, query, where, writeBatch, serverTimestamp, getStorage, connectStorageEmulator, ref, uploadString, getDownloadURL}`.
- Produces: `window.FB_CONFIG` (object or `null`) and `window.FB_EMU` (`true` when served with `?emu=1`, connects all three emulators on default ports 9099/8080/9199).
- Produces: `loadFB(): Promise<typeof FBK>` in `index.html` — injects `fb.js` once.
- Produces npm scripts: `build:fb` (esbuild `src/fb-entry.js` → `www/fb.js`, IIFE, minified), `test:rules` and `test:fleet` (each wrapped in `firebase emulators:exec --only auth,firestore,storage --project demo-everyday-trucker`).

- [ ] **Step 1:** Write `tests/fleet.test.js` with harness `twoPhones()` (owner + driver contexts, both opening `http://localhost:8790/?emu=1`) and test `fleet: sharing code loads only when configured` — asserts `window.FBK` is undefined in a page without `?emu=1`, and defined after `loadFB()` with `?emu=1`.
- [ ] **Step 2:** Run `npm run test:fleet` → FAIL (`fb.js` missing).
- [ ] **Step 3:** Add files above; `www/fb-config.js` sets `FB_CONFIG=null` unless `location.search` has `emu=1`, in which case it uses `{apiKey:'demo',projectId:'demo-everyday-trucker',authDomain:'demo-everyday-trucker.firebaseapp.com',storageBucket:'demo-everyday-trucker.appspot.com'}`.
- [ ] **Step 4:** `npm run build:fb && npm run test:fleet` → PASS; `node tests/app.test.js` → 179/179.
- [ ] **Step 5:** Commit.

### Task 2: Security rules with tests

**Files:**
- Modify: `firestore.rules`, `storage.rules`
- Create: `tests/rules.test.js` (node, `@firebase/rules-unit-testing`)

**Interfaces:**
- Produces the data contract later tasks write to:
  - `companies/{cid}`: `{name, code, ownerUid, goal, created}`
  - `members/{uid}`: `{role:'owner'|'driver', status:'pending'|'active'|'removed', name, phone?, driverId?}`
  - `entries/{id}`: E record fields + `d` (driverId) + `s` status; `trucks/{id}`: T record (`d` = assigned driverId); `drivers/{id}`: D record; `docs/{id}`: DOCS record + optional `o` (driverId); `miles/{driverId}`: `{mi}`
  - `codes/{code}`: `{cid}`; `users/{uid}`: `{cid, role}`
- Rule helpers: `isMember(cid)`, `isOwner(cid)`, `myDriver(cid)` (returns `members/{uid}.driverId`).

- [ ] **Step 1:** Write tests (all must exist and fail against deny-all only where they expect allow):
  - `owner can create company + codes + own member + users doc in one batch`
  - `other company's owner cannot read company A's entries, trucks, drivers, members`
  - `pending member reads only own member doc and company name`
  - `driver reads own entries, not another driver's (d mismatch)`
  - `driver reads assigned truck only; reads own driver record, not others' (pay rate private)`
  - `driver creates entry with d=myDriver and s='Pending'; rejected with s='Approved' or other d`
  - `driver updates own entry only while s in ['Pending','Sent back'] and cannot change s to anything but 'Pending'`
  - `driver updates assigned truck only in fields open, notes, dvir, odo, h`
  - `driver adds papers: may update own drivers/{id} only in field pp and ph`
  - `driver writes own miles/{driverId}; not others`
  - `only owner approves (changes s to 'Approved'/'Sent back'/'Reimbursed'), edits trucks/drivers/invoices/company`
  - `signed-in non-member can read codes/{code}, cannot list codes`
  - `non-member can create members/{uid} for self with status pending, role driver only`
  - `only owner sets a member active/removed and sets driverId`
  - `removed member reads nothing`
  - Storage: `member writes and reads companies/{cid}/photos/*; non-member cannot; max 2 MB, image/jpeg only`
- [ ] **Step 2:** `npm run test:rules` → failures.
- [ ] **Step 3:** Write rules to pass.
- [ ] **Step 4:** `npm run test:rules` → all pass.
- [ ] **Step 5:** Commit.

### Task 3: Sync diff engine (pure)

**Files:**
- Create: `www/sync-core.js` (no Firebase; loads in browser and in node)
- Create: `tests/sync-core.test.js` (node assert)

**Interfaces:**
- Produces `SyncCore` (global in browser, `module.exports` in node):
  - `COLS = {entries:'E', trucks:'T', drivers:'D', docs:'DOCS', invoices:'INV'}`
  - `docId(rec, col) -> string` — `String(rec.id)`; DOCS have no id today, so `ensureIds(arrays)` gives each DOCS record `id = 'doc'+base36 time+random4` once.
  - `hashRec(rec) -> string` — stable JSON (sorted keys, `undefined` dropped).
  - `diff(prev:{[col]:{[id]:hash}}, arrays:{E,T,D,DOCS,INV,MI}, allow:(col,rec)=>bool) -> {puts:[{col,id,data}], dels:[{col,id}], next}` — `miles` derived from `MI` as one record per driver `{id:driverId, mi}`; records failing `allow` are skipped and left out of `next` (so they're retried if permission changes).
  - `applyRemote(arrays, col, changes:[{type:'added'|'modified'|'removed', id, data}], prev) -> {changed:boolean}` — mutates arrays in place (keeps array identity), keeps order (new entries unshift into `E`/`DOCS`, push for others), and sets `prev[col][id]` to the remote hash so remote changes are not echoed back.
- Builder call (recorded in spec deviations): miles sync as `miles/{driverId}` instead of being recomputed, because `MI` includes live trip miles not yet in entries.

- [ ] **Step 1:** Tests: `diff finds new, changed, deleted`; `diff skips disallowed and retries later`; `hash ignores key order and undefined`; `applyRemote adds, modifies, removes in place and suppresses echo` (diff right after applyRemote → no puts); `ensureIds gives DOCS stable ids once`; `numeric and string ids round-trip` (E id `1734200000000` → doc id `'1734200000000'` → back to number in array).
- [ ] **Step 2:** `node tests/sync-core.test.js` → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** → PASS.
- [ ] **Step 5:** Commit.

### Task 4: Accounts — owner email/Google, driver phone, company create, join, approve

**Files:**
- Create: `www/account.js` (loaded with `fb.js`)
- Modify: `www/index.html` (Settings › Company sharing card; welcome card third choice "I drive for a company"; sign-in and join sheets; owner Requests list)
- Test: `tests/fleet.test.js`

**Interfaces:**
- Consumes: `loadFB()`, `FBK` (Task 1); rules contract (Task 2).
- Produces `Acct`:
  - `init() -> Promise<void>` — initialise app, auth, Firestore with `persistentLocalCache({tabManager: persistentMultipleTabManager()})`, emulators when `FB_EMU`.
  - `ownerEmail(email, pw, isNew) -> Promise<User>`; `ownerGoogle() -> Promise<User>` (native plugin on Android, popup on web); `resetPassword(email)`.
  - `phoneStart(digits10) -> Promise<void>`; `phoneConfirm(code6) -> Promise<User>`.
  - `me() -> {uid, cid, role, status, driverId, company}|null` — from `users/{uid}` + member doc, kept live with `onSnapshot`; calls `window.onAcct(me)` on every change.
  - `createCompany(name) -> Promise<cid>` — batch: company, `codes/{S.code}` (if taken, regenerate with existing `newCode(name)`), owner member, `users/{uid}`.
  - `requestJoin(code, name) -> Promise<{company}>` — throws `'NO_CODE'` for unknown code.
  - `approve(uid, driverId|null)` — `null` creates a new driver from the member's name; sets member active + `driverId`, and `users/{uid}`.
  - `decline(uid)`, `removeMember(uid)`, `signOut()`, `deleteAccount(typedCompanyName?)`.
- Produces in `index.html`: `S.acct` (the `me()` value, not persisted) and `sharing() -> boolean` (`!!(S.acct&&S.acct.status==='active')`).
- Test-only: phone codes are read from `http://localhost:9099/emulator/v1/projects/demo-everyday-trucker/verificationCodes`; `auth.settings.appVerificationDisabledForTesting = true` when `FB_EMU`.

- [ ] **Step 1:** Tests in `fleet.test.js`:
  - `owner signs up with email and creates company` — Settings shows `Sharing: on` and `Join code: <S.code>`.
  - `owner signs in with Google` (emulator credential) — same result.
  - `driver joins by phone`: enters `LOF-4827`-style code, name, `5555550142`, code from emulator → sees `Waiting for Lone Oak Freight to approve you`; owner sees `Marcus Hill wants to join`.
  - `owner approves as existing driver` → driver phone leaves the waiting screen, header shows the linked driver's truck, no Owner toggle on the driver phone.
  - `unknown code` → toast `No company uses that code`.
  - `phone number not 10 digits` → toast `Enter a 10-digit US or Canada number`.
  - `owner declines` → driver sees `Lone Oak Freight declined your request`.
  - `sharing card hidden when FB_CONFIG is null` (page without `?emu=1`).
  - `owner forgot password` → toast `Reset email sent`, and the emulator's OOB codes endpoint lists one PASSWORD_RESET for that email.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement `www/account.js` and the UI. With sharing on, `auth2` (owner PIN) is skipped for the owner account and the Owner toggle is not rendered for driver accounts; `S.role` is forced to `'cd'` for drivers and `'od'` for owners.
- [ ] **Step 4:** `npm run test:fleet` → PASS; `node tests/app.test.js` → 179/179.
- [ ] **Step 5:** Commit.

### Task 5: Live sync of fleet data

**Files:**
- Create: `www/sync.js`
- Modify: `www/index.html` (`save()` calls `Sync.push()` when `sharing()`; sync status line in Settings; header dot when writes are waiting)
- Test: `tests/fleet.test.js`

**Interfaces:**
- Consumes: `SyncCore` (Task 3), `Acct.me()` (Task 4).
- Produces `Sync`:
  - `start(me)` — subscribes: owner → all five collections + `miles`; driver → `entries where d==driverId`, `docs where o==driverId`, `trucks where d==driverId`, `drivers/{driverId}`, `miles/{driverId}`. Remote changes → `SyncCore.applyRemote` → `soft()` (or `render()` when no form is open and nothing focused).
  - `push()` — `SyncCore.diff` with `allow` from role (driver: only own entries/docs/driver record/assigned truck/miles); writes with `setDoc(..., {merge:true})`, deletes with `deleteDoc`; on `permission-denied` for a doc, re-reads it and restores the server copy locally, then toast `That change wasn't allowed`.
  - `stop({clear})` — unsubscribes; with `clear` empties arrays and the Firestore cache (`clearIndexedDbPersistence` after `terminate`).
  - `status() -> {waiting:number, online:boolean, last:number|null}` — `waiting` from pending writes (`hasPendingWrites` metadata), `online` from `navigator.onLine`.
- While sharing is on, local `rl-data-v1` still saves device-only state (`look`, tour, `trip`, time zone); fleet arrays come from Firestore cache.

- [ ] **Step 1:** Tests (owner + driver phones, both signed in from Task 4 helper `joinedFleet()`):
  - `driver fuel entry reaches owner Approvals` within 5 s.
  - `owner approves; driver sees Approved`.
  - `owner sends back with note; driver sees Office note`.
  - `driver offline: entry made offline, app reloaded offline, still there; back online → reaches owner` (`ctx.setOffline`).
  - `owner edits truck odometer while driver submits inspection with a defect: both kept` (Review Focus 1).
  - `remote change while driver is typing in the fuel form doesn't wipe the form` (Review Focus 2).
  - `tampered driver write of another driver's entry is rejected and rolled back` (call `Sync.push` after editing `E` in page; Review Focus 3).
  - `driver does not receive other drivers' entries or pay rates` (check arrays in driver page).
  - `driver papers added on driver phone appear on owner's Docs`.
  - `status shows "1 waiting to send · no signal" offline and clears when back`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm run test:fleet` → PASS; `node tests/app.test.js` → 179/179.
- [ ] **Step 5:** Commit.

### Task 6: Moving in — upload on turning sharing on

**Files:**
- Modify: `www/account.js` (`createCompany` gains upload), `www/index.html` (confirm sheet)
- Test: `tests/fleet.test.js`

**Interfaces:**
- Consumes: `SyncCore.ensureIds`, `SyncCore.diff` with empty `prev` (Task 3), `Sync.start` (Task 5).
- Produces: `Acct.createCompany(name, {upload:boolean})`. When `upload`, after the company batch, writes every record via the normal `Sync.push()` (empty baseline) so the upload path is the same as everyday sync.

- [ ] **Step 1:** Tests:
  - `owner with own trucks and drivers turns on sharing → driver phone joining later sees its assigned truck and papers`.
  - `owner with sample data: sheet says "Sample data stays behind" and offers Start fresh; nothing uploaded has sample ids t1..t4/d1..d3` (Review Focus 5).
  - `upload while offline completes on reconnect`.
- [ ] **Step 2–4:** fail → implement → pass (`npm run test:fleet`, `node tests/app.test.js`).
- [ ] **Step 5:** Commit.

### Task 7: Photos to company storage

**Files:**
- Modify: `www/sync.js` (photo queue), `www/index.html` (scan save paths for receipts, papers, BOLs; driver profile photo stays inline in the driver record, it's already ≤ 80 KB)
- Test: `tests/fleet.test.js`

**Interfaces:**
- Produces: `Sync.photo(id, dataUrl) -> void` — shrinks to max 1600 px JPEG q0.8, queues upload to `companies/{cid}/photos/{id}.jpg`, sets record field `img` (storage path) when done; the entry is written immediately and never waits for the photo. Queue survives reload in IndexedDB key `et-photo-q`.

- [ ] **Step 1:** Tests: `scanned receipt on driver phone shows its photo on owner's Docs`; `entry appears on owner before photo finishes (photo upload delayed)`; `offline scan uploads on reconnect after reload`.
- [ ] **Step 2–4:** fail → implement → pass.
- [ ] **Step 5:** Commit.

### Task 8: Leaving — remove driver, sign out, delete account

**Files:**
- Modify: `www/account.js`, `www/index.html` (Settings › Account: Sign out, Delete account; driver sheet "Remove from company")
- Test: `tests/fleet.test.js`

**Interfaces:**
- Consumes: `Sync.stop({clear:true})`, `Acct.removeMember`, `Acct.deleteAccount`.

- [ ] **Step 1:** Tests:
  - `owner removes driver → driver phone shows "You're no longer connected to Lone Oak Freight", arrays empty, back to solo welcome`.
  - `removed driver's past entries stay on owner`.
  - `driver signs out → company data gone from phone; solo data from before joining is back`.
  - `driver deletes account → can't sign in with same number without joining again; entries stay`.
  - `owner deletes account only after typing company name; company, codes and members gone; driver phone shows disconnected`.
- [ ] **Step 2–4:** fail → implement → pass.
- [ ] **Step 5:** Commit.

### Task 9: Android — native sign-in plugin and CI

**Files:**
- Modify: `package.json` (`@capacitor-firebase/authentication@^7`), `capacitor.config.json` (plugin config: `skipNativeAuth: false`, `providers: ["phone","google.com"]`), `android/` via `npx cap sync`
- Modify: `www/account.js` (use plugin when `NATIVE`: `FirebaseAuthentication.signInWithPhoneNumber` + `phoneCodeSent`/`phoneVerificationCompleted` listeners, `signInWithGoogle`; then `signInWithCredential` in the JS SDK)
- Modify: `.github/workflows/android.yml` (build must pass with no `google-services.json`)
- Modify: `tests/android.test.js` (one check)

**Interfaces:**
- Consumes: `Acct.phoneStart/phoneConfirm/ownerGoogle` signatures unchanged (Task 4).

- [ ] **Step 1:** Add android test `app starts with sharing code present and sharing hidden (no config)`.
- [ ] **Step 2:** Push; CI run → FAIL or plugin missing.
- [ ] **Step 3:** Install plugin, sync, confirm `android/app/build.gradle` applies `google-services` only when the file exists (Capacitor template does; keep it).
- [ ] **Step 4:** Push; CI green (`gh run watch`), emulator test passes. Rerun once on Maven 429.
- [ ] **Step 5:** Commit (part of push).

### Task 10: Setup guide, publish, hand-off

**Files:**
- Create: `docs/firebase-setup.md` — numbered steps: create project; enable Email/Password, Google, Phone (SMS region policy: allow US + CA only); add Android app `com.everydaytrucker.app` with SHA-1 and SHA-256 from the release keystore (`keytool -list -v -keystore signing/...` run by the owner); download `google-services.json` → add as GitHub secret `GOOGLE_SERVICES_JSON` (workflow writes it at build); create Firestore (us-central) and Storage; `npx firebase deploy --only firestore:rules,storage` ; paste web config into `www/fb-config.js`; set a budget alert; authorize the GitHub Pages domain in Auth settings; privacy policy URL.
- Modify: `.github/workflows/android.yml` (write `GOOGLE_SERVICES_JSON` secret to `android/app/google-services.json` when present)
- Modify: `README.md` (Fleet sharing section linking the guide)
- Publish: gh-pages rebuild; artifact republish (`fb-config.js` with `null` there).

- [ ] **Step 1:** Run all suites: `node tests/app.test.js`, `node tests/receipt.test.js`, `npm run test:rules`, `npm run test:fleet`, `node tests/sync-core.test.js` → all pass.
- [ ] **Step 2:** Write guide + README; commit; push; watch Android CI green.
- [ ] **Step 3:** Rebuild gh-pages; publish artifact (`index.html`, `sw.js`, `fb-config.js`, `sync-core.js`).
- [ ] **Step 4:** Report to the user with the setup guide link and what they must do (create project, add secret, paste config).
