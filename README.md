# Everyday Trucker

Fuel, trips, GPS miles by state (IFTA), maintenance, expenses, pay and documents for owner-operators, company drivers and small-fleet owners. Built from the Everyday Trucker prototype.

## Getting started (first-time users)

The app opens with sample data so you can look around. The same steps are in the app: tap **Take the tour** on the welcome card, or **Settings (gear) › How to use the app › Start the tour**.

1. **Set it up.** On the welcome card tap **I drive my own truck** or **I run a fleet**. Enter your name, your company or business name, and your truck's unit and odometer. This clears the sample data.
2. **Add your papers.** Go to **Docs › Your papers**. Tap **Type it in**, or **Scan it** to take a photo of your CDL or medical card. Enter the expiration date. The app counts the days left and warns you 30 days before a paper expires.
3. **Renew a paper.** When you get a new one, even after the old one expired, tap **Renew** (or **Update**) and enter the new date. The days left start over and the warning goes away.
4. **Truck papers.** Go to **My Truck** (or **Trucks** in Owner mode), tap **Update** or **Renew** next to the IRP cab card, insurance or annual DOT inspection.
5. **Log fuel and expenses.** On **Home**, tap **Fuel** or **Expense**. Pick the state you fueled in so it counts for IFTA. Or scan the receipt.
6. **Track trips.** On **Trip**, do the pre-trip inspection, then **Start trip**. Miles split by state as you drive. Tap **Arrived** at a shipper to start the detention timer.
7. **Bill a load.** In **Money**, tap **New invoice**. Detention from the timer is filled in.
8. **Fleet owners.** Switch to **Owner**. Add trucks in **Trucks** and drivers in **Settings**, then use **Transfer** to put a driver in a truck.
9. **Back up.** In **Settings**, tap **Download backup** now and then. **Restore backup** puts it all on a new phone.

## What's here

| Folder | What it is |
| --- | --- |
| `www/` | The app itself: `index.html`, offline worker `sw.js`, `manifest.webmanifest`, icons |
| `android/` | Android Studio project (Capacitor) for the Google Play Store |
| `ios/` | Xcode project (Capacitor) for the Apple App Store |
| `assets/` | Source icon and splash images used to generate the store icons |

## Tests
```
node tests/receipt.test.js  # 15 practice receipts through the receipt reader
node tests/app.test.js      # 131 end-to-end checks in a phone-sized browser (needs Playwright)
node tests/android.test.js  # the real Android app on an emulator (run by GitHub Actions)
```
Every Android build runs `android.test.js` on a virtual phone before it is published: it opens the app, taps every tab, drives across the Texas–Oklahoma line with the screen locked and checks the miles, the trip notification, the saved trip, reading a receipt photo with the phone's text reader, and the share menu. If any check fails, nothing is published.

## Updating the website
After changing anything in `www/`, publish it with:
```
git subtree split --prefix www -b gh-pages && git push -f origin gh-pages
```
Also bump the cache name in `www/sw.js` (`et-v2` → `et-v3`) so phones pick up the new version.

## Tracking with the phone locked

Phones pause location for websites when the screen locks, so the website (option 2) can't count miles in the background. When you unlock, it fills in the locked stretch as a straight line, split by state and marked as filled in. That is a little under the real road miles.

The phone apps (options 3 and 4) keep counting with the phone locked. They use `@capacitor-community/background-geolocation`. On Android a "Trip running" notification stays up while a trip runs; on iPhone the blue location pill shows.

## Reading receipts

In the Android app, a photo of a fuel receipt, toll receipt, repair invoice or BOL is read on the phone by Google's ML Kit text reader, built into the app, so it works with no signal and nothing is uploaded. `www/receipt.js` puts the words back into rows and picks out the seller, city and state, date, gallons, price per gallon, total, fuel type and unit. When gallons × price matches the total, those numbers are taken as checked; anything else read from the photo is highlighted for the driver to check before saving. On the website the form opens to fill in by hand.

## Ways to run it

**1. Try it on your computer**
```
npm run serve        # then open http://localhost:8080
```

**2. Install it on a phone from the web (fastest, free).** It's live at **https://kappey13.github.io/EverydayTrucker/** (GitHub Pages serves the `gh-pages` branch, which holds the `www/` folder). On the phone, open the link:
- Android (Chrome): menu ⋮ → **Install app**
- iPhone (Safari): Share → **Add to Home Screen**

It opens full screen and works with no signal.

**3. Android app without the store.** Every push to `main` builds it on GitHub (`.github/workflows/android.yml`). On an Android phone open **https://github.com/Kappey13/EverydayTrucker/releases/latest**, tap **EverydayTrucker.apk**, allow installs from your browser when asked, then **Install**. In the app, **Save backup** and the IFTA export open the share menu, so you can save to Files or Google Drive or email it. When it asks for location, choose **Allow all the time** or **While using the app**, and allow notifications.

Builds are signed with a permanent key kept in two repository secrets (Settings → Secrets and variables → Actions): `ANDROID_KEYSTORE_B64` (a keystore with alias `everydaytrucker`, base64-encoded) and `ANDROID_KEYSTORE_PASSWORD`, so updates install over the old app. Keep a copy of the keystore outside GitHub: if it is lost, phones must uninstall and reinstall to update.

**4. Build the store apps**
```
npm install
npx cap sync                 # copy www/ into the native projects after any change
npx cap open android         # Android Studio → Build → Generate Signed Bundle (.aab) → Play Console
npx cap open ios             # Xcode (Mac only) → Product → Archive → App Store Connect
```
You need Android Studio for Android. You need a Mac with Xcode, CocoaPods and an Apple Developer account ($99/year) for iPhone. A Google Play developer account is a one-time $25. For iPhone background tracking, Info.plist already has the `location` background mode and the "Always" location text; Apple reviews apps that track in the background, so describe the trip tracking in the review notes.

## What works now
- Every screen from the prototype: home, trips, scan, My Pay, money, trucks, docs, approvals, settings, four looks
- **Saved on the phone**: entries, trips, documents, invoices, schedules, inspections and settings survive closing the app
- **Real GPS trip miles** (with the app open), with **automatic state detection**: each stretch is credited to the state it was driven in, split at the state line, offline (lower 48 + DC; switch to "Pick myself" to choose by hand). Boundaries in `www/states.json` come from US Census cartographic boundaries via [us-atlas](https://github.com/topojson/us-atlas) (ISC licence), simplified; IFTA odometer prompts at start and end
- **Real fuel and expense entry**, real detention clock based on actual time, daily pre-trip inspection
- **Photo capture** for documents (you type in the details)
- **IFTA CSV export** of trip miles by state and fuel, **backup and restore** (JSON), reset or clear data
- Works offline; installable on Android and iPhone

## Before release

- **Shrink the Android app (about 48 MB now).** Most of the size is the built-in receipt reader, which ships for four phone chip types. Real phones only need `arm64-v8a` (and `armeabi-v7a` for old phones); `x86`/`x86_64` are only there for the GitHub emulator test. When testing is done: set `ndk { abiFilters 'arm64-v8a', 'armeabi-v7a' }` for the published build, give the emulator test its own build, and for the Play Store upload an app bundle (`.aab`), which sends each phone only what it needs.
- Delete the leftover `diag-mlkit` branch on GitHub.

## Not built yet (needs a server or native plugins)
- **Company accounts and syncing**: drivers joining by company code, approvals reaching the owner's phone, server-enforced roles. Today each phone keeps its own data, and the role is picked in Settings. Next step: a backend such as Supabase or Firebase.
- Real Face ID before Owner mode (`@capacitor-community/biometric-auth` or similar).
