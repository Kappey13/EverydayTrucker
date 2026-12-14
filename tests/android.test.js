// Runs the real Android app on an emulator (GitHub Actions) and taps through it.
// Needs: a running emulator, adb on PATH, the debug APK installed.
const { _android: android } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');

const PKG = 'com.everydaytrucker.app';
const SHOTS = 'android-shots';
fs.mkdirSync(SHOTS, { recursive: true });
const adb = c => execSync('adb ' + c, { stdio: ['ignore', 'pipe', 'pipe'], timeout: 30000 }).toString();
const step = m => console.log(`[${new Date().toISOString().slice(11, 19)}] ${m}`);
// Never hang the build: give up after 10 minutes and print what happened.
setTimeout(() => { step('test took over 10 minutes, stopping'); for (const r of results) console.log(r[0], r[1], r[2] || ''); report(); process.exit(1); }, 600000).unref();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
let dev, pg, shot = 0;

async function check(name, fn) {
  step(name);
  try { await fn(); results.push(['PASS', name]); }
  catch (e) { results.push(['FAIL', name, String(e.message || e).split('\n').slice(0, 5).join(' / ').slice(0, 600)]); }
  try { await dev.screenshot({ path: `${SHOTS}/${String(++shot).padStart(2, '0')}-${name.replace(/\W+/g, '-').slice(0, 40)}.png` }); } catch (e) {}
}
const ok = (c, m) => { if (!c) throw new Error(m || 'check failed'); };
const trip = async () => JSON.parse(await pg.evaluate(() => localStorage.getItem('rl-data-v1'))).S.trip;
// Tap like a finger; if that is blocked, say what is in the way, then press the button directly.
const tap = async sel => {
  try { await pg.click(sel, { timeout: 6000 }); }
  catch (e) {
    const why = await pg.evaluate(s => { const el = document.querySelector(s); if (!el) return 'missing'; const r = el.getBoundingClientRect(); const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return `rect ${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)} in ${innerWidth}x${innerHeight}, on top: ${top ? top.tagName + '#' + top.id + '.' + top.className : 'none'}, focus: ${document.hasFocus()}, visible: ${document.visibilityState}`; }, sel).catch(x => 'eval failed ' + x.message);
    let win = ''; try { win = adb('shell dumpsys window').split('\n').filter(l => /mCurrentFocus|mFocusedApp/.test(l)).join(' | ').trim(); } catch (x) {}
    console.log(`tap ${sel} blocked: ${e.message.split('\n').slice(0, 6).join(' / ')} || ${why} || ${win}`);
    await pg.$eval(sel, el => el.click());
  }
  await sleep(250);
};
// Emulator GPS: "geo fix" takes longitude first.
const fix = (lat, lon) => adb(`emu geo fix ${lon} ${lat}`);
async function drive(from, to, n, ms = 1200) {
  for (let i = 0; i <= n; i++) {
    fix(from[0] + (to[0] - from[0]) * i / n, from[1] + (to[1] - from[1]) * i / n);
    await sleep(ms);
  }
}

// Crash lines and app messages from the phone's log, to explain any failure.
function report() {
  const sh = c => { try { return execSync(`adb shell "${c}"`, { maxBuffer: 64 << 20, timeout: 30000 }).toString().trim(); } catch (e) { return ''; } };
  console.log('app process:', sh(`pidof ${PKG}`) || 'not running');
  console.log('--- crashes ---\n' + sh('logcat -d -b crash | tail -n 60'));
  console.log('--- process ends ---\n' + sh(`logcat -d -b events | grep -iE 'am_kill|am_proc_died|am_crash|am_anr|am_low_memory' | tail -n 30`));
  console.log('--- system ---\n' + sh(`logcat -d | grep -iE 'everydaytrucker|lowmemorykiller|Killing |ANR in|BackgroundGeolocation|Capacitor|ForegroundService|FATAL' | tail -n 120`));
}
(async () => {
  [dev] = await android.devices();
  ok(dev, 'no Android device');
  for (const p of ['ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'POST_NOTIFICATIONS'])
    try { adb(`shell pm grant ${PKG} android.permission.${p}`); } catch (e) {}
  try { adb('shell cmd location set-location-enabled true'); } catch (e) {}
  // No internet needed (GPS is fed in directly). Without it, Play services can't update itself mid-test.
  for (const c of ['svc wifi disable', 'svc data disable']) try { adb('shell ' + c); } catch (e) {}
  // A fresh emulator's Play services restarts itself for a few minutes after boot. Wait until it has run 30 s unchanged.
  { let last = '', same = 0; const t0 = Date.now();
    while (same < 6 && Date.now() - t0 < 240000) { await sleep(5000); let p = ''; try { p = adb('shell pidof com.google.android.gms.persistent').trim(); } catch (e) {} same = p && p === last ? same + 1 : 0; last = p; }
    console.log(`Play services settled after ${Math.round((Date.now() - t0) / 1000)} s`); }
  fix(35.22, -100.10);
  step('starting the app');
  adb(`shell am start -W -n ${PKG}/.MainActivity`);
  step('connecting to the app screen');
  const wv = await Promise.race([dev.webView({ pkg: PKG }, { timeout: 90000 }), sleep(120000).then(() => { throw new Error('could not connect to the app screen in 2 minutes'); })]);
  pg = await wv.page();
  pg.setDefaultTimeout(30000);
  step('connected');
  await pg.waitForSelector('#nv button', { timeout: 60000 });
  await check('loading screen shows the motto, then clears', async () => {
    const t = await pg.evaluate(() => { const s = document.getElementById('splash'); return s ? s.textContent : 'gone'; });
    ok(t === 'gone' || t.includes('For Truckers, By Truckers'), 'splash text: ' + t);
    await pg.waitForSelector('#splash', { state: 'detached', timeout: 8000 });
  });

  await check('app opens with six tabs at the bottom', async () => {
    ok((await pg.$$('#nv button')).length === 6, 'tab count');
    ok((await pg.$eval('#app', a => a.className)).startsWith('nav-bottom'), 'tabs not at bottom');
  });
  await check('native add-ons are connected', async () => {
    const r = await pg.evaluate(() => [Capacitor.isNativePlatform(), Capacitor.getPlatform(), ['BackgroundGeolocation', 'Filesystem', 'Share', 'LocalNotifications'].filter(n => !Capacitor.isPluginAvailable(n))]);
    ok(r[0] && r[1] === 'android' && !r[2].length, JSON.stringify(r));
  });
  await check('every tab opens', async () => {
    for (const v of ['trip', 'scan', 'pay', 'trucks', 'docs', 'home']) {
      await tap(`#nv [data-v=${v}]`);
      ok(await pg.$eval(`#nv [data-v=${v}]`, b => b.getAttribute('aria-current')) === 'true', v);
    }
  });
  await check('GPS trip starts and shows the trip notification', async () => {
    await tap('#nv [data-v=trip]');
    await tap('[data-a=auto][data-v="0"]');
    await tap('[data-a=starttrip]');
    await tap('[data-a=start2]');
    await sleep(4000);
    ok((await trip()).on, 'trip not running');
    let n = '';
    for (let i = 0; i < 10 && !n.includes(PKG); i++) { n = adb('shell dumpsys notification --noredact'); await sleep(1000); }
    ok(n.includes(PKG), 'no notification from the app');
  });
  await check('miles count from GPS with the screen on (Texas)', async () => {
    await drive([35.22, -100.10], [35.22, -100.04], 33, 1000);
    await sleep(2000);
    const t = await trip();
    ok(t.st.TX > 2.5, JSON.stringify(t.st));
  });
  let before = 0;
  await check('miles keep counting with the screen locked (crosses into Oklahoma)', async () => {
    before = (await trip()).mi;
    adb('shell input keyevent KEYCODE_SLEEP');
    await sleep(2000);
    // Small steps (about 0.1 mile a second): the app rightly ignores jumps a truck can't make.
    await drive([35.22, -100.04], [35.22, -99.96], 45, 1000);
    // Read the result before the screen wakes, so nothing can be filled in on unlock.
    // 4.5 miles were driven, 2.3 of them in Oklahoma. Give the last readings time to arrive (up to 20 s).
    let t = await trip();
    for (let i = 0; i < 20 && t.mi - before < 4; i++) { await sleep(1000); t = await trip(); }
    adb('shell input keyevent KEYCODE_WAKEUP');
    adb('shell wm dismiss-keyguard');
    ok(t.mi - before > 3.6 && t.st.OK > 1.6 && t.cur === 'OK' && !(t.est > 0), `locked miles ${(t.mi - before).toFixed(1)}, est ${t.est}, ${JSON.stringify(t.st)}`);
  });
  await sleep(2000);
  await check('ending the trip saves it and removes the notification', async () => {
    await tap('[data-a=endtrip]');
    await tap('[data-a=end2]');
    await sleep(3000);
    const d = JSON.parse(await pg.evaluate(() => localStorage.getItem('rl-data-v1')));
    ok(d.E.some(e => e.k === 'trip' && e.st && e.st.OK > 0), 'no saved trip with OK miles');
    ok(!d.S.trip.on, 'trip still on');
  });
  await check('reads a fuel receipt photo on the phone', async () => {
    // The reader is built into the app: this runs with the phone's network still off.
    // Draw a receipt like a phone photo (slightly tilted, off-white paper), then run the real text reader on it.
    const r = await pg.evaluate(async () => {
      const lines = ["LOVE'S TRAVEL STOP #284", '2112 E INTERSTATE 40', 'AMARILLO, TX 79118', '12/13/2026  14:22', 'PUMP 07   DIESEL #2', 'GALLONS        142.600', 'PRICE/GAL      $3.899', 'TOTAL          $555.99', 'UNIT 112'];
      const c = document.createElement('canvas'); c.width = 900; c.height = 1200;
      const g = c.getContext('2d'); g.fillStyle = '#5a5a55'; g.fillRect(0, 0, 900, 1200);
      g.translate(450, 600); g.rotate(-0.03); g.fillStyle = '#f4f1e8'; g.fillRect(-330, -520, 660, 1040);
      g.fillStyle = '#222'; g.font = 'bold 30px monospace';
      lines.forEach((l, i) => g.fillText(l, -290, -430 + i * 70));
      // Retry briefly in case the reader is still starting up.
      let p, err = '';
      for (let i = 0; i < 3 && !p; i++) {
        try { p = await window.ETreadReceipt(c.toDataURL('image/jpeg', 0.85), 'fuel'); }
        catch (e) { err = String(e && e.message || e); await new Promise(r => setTimeout(r, 10000)); }
      }
      if (!p) return { err };
      return { v: p.values, sure: p.sure, rows: p.rows };
    });
    console.log('  read:', JSON.stringify(r.v || r));
    ok(!r.err, 'text reader failed: ' + r.err);
    ok(r.v.Total === '$555.99' && r.v.Gallons === '142.6' && r.v['Price/gal'] === '$3.899' && r.v.Address === 'Amarillo, TX', JSON.stringify(r));
    ok(r.sure.includes('Total'), 'gallons × price did not match the total');
  });
  await check('Save backup opens the Android share menu', async () => {
    await tap('header [data-v=set]');
    await tap('[data-a=backup]');
    let a = '';
    for (let i = 0; i < 10 && !/chooser|ResolverActivity|sharesheet/i.test(a); i++) { await sleep(1000); a = adb('shell dumpsys activity activities'); }
    ok(/chooser|ResolverActivity|sharesheet/i.test(a), 'share menu did not open');
    adb('shell input keyevent KEYCODE_BACK');
    await sleep(1500);
  });

  for (const r of results) console.log(r[0], r[1], r[2] ? '— ' + r[2] : '');
  report();
  const fail = results.filter(r => r[0] === 'FAIL').length;
  console.log(`\n${results.length - fail}/${results.length} passed on Android`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('Android test crashed:', e); report(); for (const r of results) console.log(r[0], r[1], r[2] || ''); process.exit(1); });
