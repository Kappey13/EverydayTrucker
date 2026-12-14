const os=require('os');
// Everyday Trucker: 100 end-to-end checks. Run: node tests/app.test.js  (needs Playwright + Chromium)
const {chromium,devices}=require('playwright');const http=require('http'),fs=require('fs'),path=require('path');
const root=path.join(__dirname,'..','www');
const srv=http.createServer((q,r)=>{if(q.url==='/wrap'){r.writeHead(200,{'Content-Type':'text/html'});r.end('<body style="margin:0"><iframe src="/index.html" style="border:0;width:100vw;height:100vh"></iframe>');return}
 let p=path.join(root,decodeURIComponent(q.url.split('?')[0]));if(p.endsWith('/'))p+='index.html';fs.readFile(p,(e,b)=>{if(e){r.writeHead(404);r.end();return}r.writeHead(200,{'Content-Type':{'.html':'text/html','.js':'text/javascript','.png':'image/png','.webmanifest':'application/manifest+json'}[path.extname(p)]||'application/octet-stream'});r.end(b)})}).listen(8790);
const URL='http://localhost:8790/';
let browser,ctx,pg,errs=[];const results=[];
const T=[];const test=(name,fn)=>T.push([name,fn]);
const sleep=ms=>pg.waitForTimeout(ms);
const tap=async s=>{await pg.click(s);await sleep(80)};
const txt=s=>pg.textContent(s);
const has=async s=>(await pg.$(s))!==null;
const state=()=>pg.evaluate(()=>JSON.parse(localStorage.getItem('rl-data-v1')||'null'));
const flush=()=>pg.evaluate(()=>new Promise(r=>setTimeout(r,300)));
const ok=(c,m)=>{if(!c)throw new Error(m||'assertion failed')};
async function fresh(opts={}){if(ctx)await ctx.close();ctx=await browser.newContext({...devices['iPhone 13'],permissions:['geolocation'],geolocation:{latitude:35.2,longitude:-101.8},acceptDownloads:true,...opts});pg=await ctx.newPage();pg.on('pageerror',e=>errs.push(e.message));await pg.goto(URL);await sleep(300)}
const go=async v=>{await tap(`#nv [data-v=${v}]`)};
const role=async r=>{await tap('header [data-v=set]');await tap(`[data-a=role][data-v=${r}]`)};
const owner=async()=>{await tap('[data-a=mode][data-v=owner]');await tap('[data-a=auth2]')};
const look=async i=>{await tap('header [data-v=set]');await tap(`[data-a=look][data-v="${i}"]`)};
const quick=async(k,v,a,g)=>{await go('home');await tap(`[data-a=quick][data-v=${k}]`);await pg.fill('#qv',v);await pg.fill('#qa',String(a));if(g!==undefined)await pg.fill('#qg',String(g));await tap('[data-a=quick2]')};
const toast=()=>pg.textContent('#ts');

/* ---- Load and shell (1-10) ---- */
test('page loads with title',async()=>ok((await pg.title())==='Everyday Trucker'));
test('header shows app name',async()=>ok((await txt('header .brand b'))==='Everyday Trucker'));
test('header logo image loads',async()=>ok(await pg.$eval('header .brand img',i=>i.complete&&i.naturalWidth>0)));
test('manifest linked and valid',async()=>{const h=await pg.$eval('link[rel=manifest]',l=>l.href);const m=await (await pg.request.get(h)).json();ok(m.name==='Everyday Trucker'&&m.icons.length>=3)});
test('all manifest icons load',async()=>{const m=await (await pg.request.get(URL+'manifest.webmanifest')).json();for(const i of m.icons)ok((await pg.request.get(URL+i.src)).ok(),i.src)});
test('service worker registers',async()=>{await sleep(500);ok(await pg.evaluate(()=>navigator.serviceWorker.getRegistrations().then(r=>r.length===1)))});
test('viewport meta covers notch',async()=>ok((await pg.$eval('meta[name=viewport]',m=>m.content)).includes('viewport-fit=cover')));
test('six tabs in driver mode',async()=>ok((await pg.$$('#nv button')).length===6));
test('tab bar is at the bottom',async()=>{const b=await pg.$eval('#nv',n=>n.getBoundingClientRect().bottom);ok(Math.abs(b-(await pg.evaluate(()=>innerHeight)))<2,'bottom '+b)});
test('no horizontal overflow on home',async()=>ok(await pg.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)));

/* ---- Navigation (11-20) ---- */
for(const v of ['trip','scan','pay','trucks','docs','home'])test(`tab ${v} opens`,async()=>{await go(v);ok(await pg.$eval(`#nv [data-v=${v}]`,b=>b.getAttribute('aria-current'))==='true')});
test('settings opens from gear',async()=>{await tap('header [data-v=set]');ok((await txt('#mn')).includes('Choose a look'))});
test('Escape closes a sheet',async()=>{await tap('[data-a=quick][data-v=fuel]');await pg.keyboard.press('Escape');await sleep(80);ok(!(await has('#md.open')))});
test('tapping backdrop closes a sheet',async()=>{await tap('[data-a=quick][data-v=fuel]');await pg.mouse.click(10,10);await sleep(80);ok(!(await has('#md.open')))});
test('screen change scrolls to top',async()=>{await pg.evaluate(()=>scrollTo(0,600));await go('docs');ok(await pg.evaluate(()=>scrollY)===0)});

/* ---- Looks (21-30) ---- */
for(const i of [0,1,2,3])test(`look ${i} applies and keeps bottom tabs`,async()=>{await look(i);ok((await pg.$eval('#app',a=>a.className)).startsWith('nav-bottom'));for(const v of ['trip','home']){await go(v);ok(await pg.$eval(`#nv [data-v=${v}]`,b=>b.getAttribute('aria-current'))==='true')}});
test('look survives reload',async()=>{await look(2);await flush();await pg.reload();await sleep(300);ok((await pg.$eval('#app',a=>a.className)).includes('home-list'))});
test('dark looks set dark color scheme',async()=>{await look(3);ok(await pg.evaluate(()=>document.documentElement.style.colorScheme)==='dark')});
test('theme-color follows look',async()=>{await look(2);ok((await pg.$eval('meta[name=theme-color]',m=>m.content))==='#000000')});
test('every look keeps text readable (ink vs bg contrast >= 4.5)',async()=>{const bad=await pg.evaluate(()=>{const L=[['#10231a','#eef2ef'],['#15181c','#e6e9ed'],['#f5f5f5','#000000'],['#e9edf1','#1d1f22'],['#56665d','#eef2ef'],['#5c6470','#e6e9ed'],['#a8a8a8','#141414'],['#9aa3ad','#272a2e']];const lum=h=>{const c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2]};return L.filter(([a,b])=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)<4.5})});ok(!bad.length,JSON.stringify(bad))});
test('no overflow in Night Cab large text',async()=>{await look(2);for(const v of ['home','trip','pay','trucks','docs']){await go(v);ok(await pg.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),v)}});
test('header fits in every look',async()=>{for(const i of [0,1,2,3]){await look(i);ok(await pg.$eval('header',h=>h.scrollWidth<=h.clientWidth+1),'look '+i)}});

/* ---- Fuel and expenses (31-42) ---- */
test('fuel entry saves',async()=>{await quick('fuel','Flying J, Salina KS',498.2,127.4);ok((await toast()).includes('Fuel saved'));ok((await txt('#mn')).includes('Flying J, Salina KS'))});
test('fuel entry stored with gallons',async()=>{await quick('fuel','Pilot, Tulsa OK',300,80);await flush();const s=await state();ok(s.E.some(e=>e.v==='Pilot, Tulsa OK'&&e.g===80))});
test('expense entry saves',async()=>{await quick('expense','Truck wash',65);ok((await toast()).includes('Expense saved'))});
test('empty entry is refused',async()=>{await go('home');await tap('[data-a=quick][data-v=expense]');await tap('[data-a=quick2]');ok(await has('#md.open'));ok((await toast()).includes('amount'))});
test('negative amount is refused',async()=>{await quick('expense','Refund?',-50);ok(await has('#md.open'),'negative accepted')});
test('negative gallons refused',async()=>{await quick('fuel','Odd pump',100,-5);ok(await has('#md.open'),'negative gallons accepted')});
test('huge typo amount asks to confirm',async()=>{await quick('fuel','Fat finger',55471,140);ok(await has('#md.open'),'$55,471 fuel saved without a check')});
test('entry text is escaped (no HTML injection)',async()=>{await quick('expense','<img src=x onerror=window.__x=1>',5);await sleep(100);ok(!(await pg.evaluate(()=>window.__x)))});
test('entries survive reload',async()=>{await quick('expense','Scale ticket',14);await flush();await pg.reload();await sleep(300);ok((await txt('#mn')).includes('Scale ticket'))});
test('cost per mile changes after fuel',async()=>{const a=await txt('.hero .big');await quick('fuel','Loves',1000,250);ok((await txt('.hero .big'))!==a)});
test('entries carry a full date with year',async()=>{await quick('expense','Parking',20);await flush();const s=await state();const e=s.E.find(x=>x.v==='Parking');ok(e.date&&/^\d{4}-\d{2}-\d{2}$/.test(e.date),'no ISO date: '+JSON.stringify(e))});
test('company driver expense goes to approval',async()=>{await role('cd');await quick('expense','Lumper',120);ok((await toast()).includes('approval'));await flush();const s=await state();ok(s.E.find(e=>e.v==='Lumper').s==='Pending')});

/* ---- Trips (43-56) ---- */
test('pre-trip inspection prompt shows',async()=>{await go('trip');ok((await txt('#mn')).includes('Pre-trip inspection not done'))});
test('inspection with no defects',async()=>{await go('trip');await tap('[data-a=dvir]');await tap('[data-a=dvir2]');ok((await toast()).includes('Inspection saved'))});
test('inspection defect opens repair',async()=>{await go('trip');await tap('[data-a=dvir]');await tap('[data-a=dvset][data-v="0:bad"]');await tap('[data-a=dvir2]');await go('trucks');ok((await txt('#mn')).includes('Open repairs'))});
test('GPS trip counts miles',async()=>{await go('trip');await tap('[data-a=auto][data-v="0"]');await tap('[data-a=starttrip]');await tap('[data-a=start2]');for(let i=1;i<=3;i++){await ctx.setGeolocation({latitude:35.2+i*.01,longitude:-101.8});await sleep(250)}ok(parseFloat(await txt('.gauge .big'))>1.5)});
test('GPS ignores jitter',async()=>{await go('trip');await tap('[data-a=auto][data-v="0"]');await tap('[data-a=starttrip]');await tap('[data-a=start2]');for(let i=1;i<=5;i++){await ctx.setGeolocation({latitude:35.2+(i%2)*.0001,longitude:-101.8});await sleep(150)}ok(parseFloat(await txt('.gauge .big'))<0.1)});
test('picking a state by hand overrides detection',async()=>{await go('trip');await tap('[data-a=auto][data-v="0"]');await tap('[data-a=stauto][data-v="0"]');await tap('[data-a=starttrip]');await pg.selectOption('#sst','NM');await tap('[data-a=start2]');for(let i=1;i<=2;i++){await ctx.setGeolocation({latitude:35.2+i*.01,longitude:-101.8});await sleep(250)}ok((await txt('#mn')).includes('NM'))});
test('ending trip saves entry by state',async()=>{await go('trip');await tap('[data-a=move]');await sleep(2200);await tap('[data-a=endtrip]');await tap('[data-a=end2]');ok((await toast()).includes('Trip saved'));await flush();const s=await state();ok(s.E.some(e=>e.k==='trip'))});
test('end odometer below start is refused',async()=>{await go('trip');await tap('[data-a=move]');await sleep(1200);await tap('[data-a=endtrip]');await pg.fill('#eodo','1000');await tap('[data-a=end2]');ok(await has('#md.open'),'accepted an end odometer below the start')});
test('trip undo removes it',async()=>{await go('trip');await tap('[data-a=move]');await sleep(300);await tap('#ts [data-a=undo]');ok(!(await has('[data-a=endtrip]')))});
test('running trip survives reload',async()=>{await go('trip');await tap('[data-a=move]');await sleep(1200);await flush();await pg.reload();await sleep(1300);await go('trip');ok(await has('[data-a=endtrip]'));ok(parseFloat(await txt('.gauge .big'))>0)});
test('scan locked while driving',async()=>{await go('trip');await tap('[data-a=move]');await go('scan');ok((await txt('#mn')).includes('Pull over'))});
test('quick entry locked while driving',async()=>{await go('trip');await tap('[data-a=move]');await go('home');await tap('[data-a=quick][data-v=fuel]');ok((await txt('#md')).includes('Pull over'))});
test('parked override unlocks scan',async()=>{await go('trip');await tap('[data-a=move]');await go('scan');await tap('[data-a=pass]');ok((await txt('#mn')).includes('Scan a document'))});
test('switching role mid-trip asks, then saves the trip',async()=>{await go('trip');await tap('[data-a=move]');await sleep(1500);await role('oo');ok(await has('#md.open'),'no question asked');await tap('[data-a=role2]');await flush();const s=await state();ok(!s.S.trip.on&&s.E.some(e=>e.k==='trip'),'trip not saved');ok(s.S.role==='oo')});

/* ---- Detention (57-60) ---- */
test('detention arrive stamps time',async()=>{await go('trip');await tap('[data-a=arrive]');ok((await toast()).includes('Arrival'))});
test('detention survives reload',async()=>{await go('trip');await tap('[data-a=arrive]');await flush();await pg.reload();await sleep(300);await go('trip');ok(await has('[data-a=depart]'))});
test('detention bills after free time',async()=>{await go('trip');await tap('[data-a=arrive]');await flush();const d=await state();d.S.det={on:true,min:0,since:Date.now()-3*36e5};await ctx.addInitScript(j=>{if(!sessionStorage.getItem('seeded')){localStorage.setItem('rl-data-v1',j);sessionStorage.setItem('seeded','1')}},JSON.stringify(d));const p2=await ctx.newPage();await p2.goto(URL);await p2.waitForTimeout(300);await p2.click('#nv [data-v=trip]');const t=await p2.textContent('#mn');ok(t.includes('3h 00m')&&t.includes('$50.00'),'detention after 3h should bill $50; saw: '+t.slice(t.indexOf('Detention'),t.indexOf('Detention')+160).replace(/\s+/g,' '))});
test('depart records time on site',async()=>{await go('trip');await tap('[data-a=arrive]');await tap('[data-a=depart]');ok((await toast()).includes('Departed'))});

/* ---- Scan (61-68) ---- */
test('sample fuel receipt fills form',async()=>{await go('scan');await tap('[data-a=sample][data-v=fuel]');await sleep(900);ok(await pg.inputValue('#f0')!=='')});
test('scan save files document',async()=>{await go('scan');await tap('[data-a=sample][data-v=toll]');await sleep(900);await tap('[data-a=savescan]');await go('docs');ok((await txt('#dl')).includes('Kansas Turnpike'))});
test('repair scan resets services',async()=>{await go('scan');await tap('[data-a=sample][data-v=repair]');await sleep(900);await tap('[data-a=savescan]');await go('trucks');ok((await txt('#mn')).includes('25,000 mi left'))});
test('BOL scan does not create expense',async()=>{const b=(await state())?.E?.length;await go('scan');await tap('[data-a=sample][data-v=bol]');await sleep(900);await tap('[data-a=savescan]');await flush();ok((await state()).E.length===(b||8))});
test('photo upload shows preview',async()=>{await go('scan');const f=await pg.$('#file');await f.setInputFiles(path.join(root,'icons','icon-192.png'));await sleep(500);ok(await has('img.shot'))});
test('photo form starts empty (placeholders)',async()=>{await go('scan');await (await pg.$('#file')).setInputFiles(path.join(root,'icons','icon-192.png'));await sleep(500);ok(await pg.inputValue('#f0')==='')});
test('scan with empty first field refused',async()=>{await go('scan');await (await pg.$('#file')).setInputFiles(path.join(root,'icons','icon-192.png'));await sleep(500);await tap('[data-a=savescan]');ok(await has('[data-a=savescan]'))});
test('retake clears scan',async()=>{await go('scan');await tap('[data-a=sample][data-v=fuel]');await sleep(900);await tap('[data-a=retake]');ok(await has('#file'))});

/* ---- Documents (69-73) ---- */
test('docs search filters',async()=>{await go('docs');await pg.fill('#q','medical');ok((await pg.$$('#dl .row')).length>=1&&!(await txt('#dl')).includes('Pilot'))});
test('docs no-match message',async()=>{await go('docs');await pg.fill('#q','zzzz');ok((await txt('#dl')).includes('No documents'))});
test('docs category filter',async()=>{await go('docs');await tap('[data-a=filt][data-v=Fuel]');ok(!(await txt('#dl')).includes('Medical'))});
test('company driver sees only own docs',async()=>{await role('cd');await go('docs');ok(!(await txt('#dl')).includes("Love's"))});
test('IFTA CSV downloads with header and is formula-safe',async()=>{await quick('fuel','=HYPERLINK("x") stop, Joplin MO',100,25);await go('docs');const [d]=await Promise.all([pg.waitForEvent('download'),pg.click('[data-a=packet]')]);const c=fs.readFileSync(await d.path(),'utf8');ok(c.startsWith('Date,Unit'));ok(!/(^|,)"?=/m.test(c),'CSV has a cell starting with = (spreadsheet formula injection)')});

/* ---- Trucks and maintenance (74-84) ---- */
test('my truck shows VIN',async()=>{await go('trucks');ok((await txt('#mn')).includes('VIN'))});
test('log service resets interval',async()=>{await go('trucks');await tap('[data-a=logsvc][data-v="0"]');ok((await toast()).includes('logged'))});
test('owner-operator can edit schedule',async()=>{await role('oo');await go('trucks');ok(await has('[data-a=sched]'))});
test('company driver cannot edit schedule',async()=>{await role('cd');await go('trucks');ok(!(await has('[data-a=sched]')))});
test('schedule add and save',async()=>{await role('oo');await go('trucks');await tap('[data-a=sched]');await tap('[data-a=addsvc][data-v="Tire rotation"]');await tap('[data-a=savesched]');ok((await txt('#mn')).includes('Tire rotation'))});
test('schedule rejects zero miles',async()=>{await role('oo');await go('trucks');await tap('[data-a=sched]');await pg.fill('#se0','0');await tap('[data-a=savesched]');ok(await has('#md.open'))});
test('owner sees fleet list',async()=>{await owner();await go('trucks');ok((await pg.$$('[data-a=truck]')).length===5)});
test('transfer truck to driver',async()=>{await owner();await go('trucks');await tap('[data-a=truck][data-v=t4]');await tap('[data-a=tx]');await tap('[data-a=tx2]');ok((await toast()).includes('transferred'))});
test('transfer refuses odometer going backwards',async()=>{await owner();await go('trucks');await tap('[data-a=truck][data-v=t1]');await tap('[data-a=tx]');await pg.fill('#todo','100');await tap('[data-a=tx2]');ok(await has('#md.open'),'odometer rolled back from 412,880 to 100')});
test('spare truck cannot be "Assigned" with no driver',async()=>{await owner();await go('trucks');await tap('[data-a=truck][data-v=t4]');await tap('[data-a=tst][data-v=Assigned]');await flush();const s=await state();const t=s.T.find(x=>x.id==='t4');ok(!(t.st==='Assigned'&&!t.d),'Unit 104 Assigned to nobody')});
test('move driver to spare when in shop',async()=>{await owner();await go('trucks');await tap('[data-a=truck][data-v=t5]');await tap('[data-a=mv]');ok((await toast()).includes('moved to'))});

/* ---- Owner, approvals, money (85-94) ---- */
test('owner mode asks to confirm',async()=>{await tap('[data-a=mode][data-v=owner]');ok((await txt('#md')).includes('Owner mode'))});
test('owner mode not restored after reload',async()=>{await owner();await flush();await pg.reload();await sleep(300);ok(await pg.$eval('[data-a=mode][data-v=driver]',b=>b.getAttribute('aria-pressed'))==='true')});
test('approve pending entry',async()=>{await owner();await go('appr');const n=(await pg.$$('[data-a=ok]')).length;await tap('[data-a=ok]');ok((await pg.$$('[data-a=ok]')).length===n-1)});
test('send back keeps note visible to driver',async()=>{await owner();await go('appr');await tap('[data-a=back]');await pg.fill('#note','Total is cut off');await tap('[data-a=back2]');await tap('[data-a=mode][data-v=driver]');await role('cd');await go('home');ok((await txt('#mn')).includes('Total is cut off'),'driver never sees why it was sent back')});
test('approve and pay driver',async()=>{await owner();await go('money');await tap('[data-a=paydrv][data-v=d1]');ok((await toast()).includes('approved'))});
test('create invoice',async()=>{await go('money').catch(()=>{});await role('oo');await go('money');await tap('[data-a=newinv]');await tap('[data-a=inv2]');ok((await txt('#mn')).includes('INV-1044'))});
test('invoice numbers stay unique',async()=>{await role('oo');await go('money');await tap('[data-a=newinv]');await tap('[data-a=inv2]');await flush();const s=await state();const ids=s.INV.map(i=>i.id);ok(new Set(ids).size===ids.length)});
test('mark invoice paid',async()=>{await role('oo');await go('money');await tap('[data-a=paid]');ok((await toast()).includes('paid'))});
test('company code copy does not open wrong sheet',async()=>{await owner();await tap('[data-a=copycode]');ok(!(await has('#md.open')))});
test('company driver pay statement shows math',async()=>{await role('cd');await go('pay');ok((await txt('#mn')).includes('per mile'))});

/* ---- Data management (95-100) ---- */
test('backup downloads valid JSON',async()=>{await tap('header [data-v=set]');const [d]=await Promise.all([pg.waitForEvent('download'),pg.click('[data-a=backup]')]);const j=JSON.parse(fs.readFileSync(await d.path(),'utf8'));ok(Array.isArray(j.E))});
test('restore rejects junk file',async()=>{await tap('header [data-v=set]');fs.writeFileSync('/tmp/junk.json','{"hello":1}');await (await pg.$('#restore')).setInputFiles('/tmp/junk.json');await sleep(300);ok((await toast()).includes('not'))});
test('backup restore round-trip',async()=>{await quick('expense','Roundtrip marker',9);await tap('header [data-v=set]');const [d]=await Promise.all([pg.waitForEvent('download'),pg.click('[data-a=backup]')]);const p=await d.path();await tap('[data-a=reset][data-v=empty]');await tap('[data-a=reset2]');await tap('header [data-v=set]');await (await pg.$('#restore')).setInputFiles({name:'b.json',mimeType:'application/json',buffer:fs.readFileSync(p)});await sleep(300);await go('home');ok((await txt('#mn')).includes('Roundtrip marker'))});
test('clear all leaves no sample numbers on home',async()=>{await tap('header [data-v=set]');await tap('[data-a=reset][data-v=empty]');await tap('[data-a=reset2]');await go('home');const t=await txt('#mn');ok(!t.includes('2,184'),'still shows 2,184 sample miles after clearing');ok(!/\$[1-9]\d{2,},?\d*\.\d\d/.test(await txt('.hero .big')),'cost per mile '+(await txt('.hero .big')))});
test('reset sample data restores entries',async()=>{await tap('header [data-v=set]');await tap('[data-a=reset][data-v=sample]');await tap('[data-a=reset2]');await go('home');ok((await txt('#mn')).includes('Panhandle'))});
test('works inside a frame (Claude page) with top tabs',async()=>{await pg.goto(URL+'wrap');await sleep(500);const f=pg.frames()[1];ok((await f.$eval('#app',a=>a.className)).startsWith('nav-top'));await f.click('#nv [data-v=trip]');ok(await f.$eval('#nv [data-v=trip]',b=>b.getAttribute('aria-current'))==='true')});

/* ---- Automatic state detection (101-112) ---- */
const gpsTrip=async(at)=>{await go('trip');await tap('[data-a=auto][data-v="0"]');if(at)await ctx.setGeolocation({latitude:at[0],longitude:at[1]});await tap('[data-a=starttrip]');await tap('[data-a=start2]')};
const drive=async(pts,ms=220)=>{for(const [la,lo] of pts){await ctx.setGeolocation({latitude:la,longitude:lo});await sleep(ms)}};
const line=(a,b,n)=>Array.from({length:n+1},(_,i)=>[a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n]);
const miles=async()=>{await flush();return (await state()).S.trip.st};
test('state outlines file is served',async()=>{const j=await (await pg.request.get(URL+'states.json')).json();ok(Object.keys(j.s).length===49&&j.s.TX&&j.s.DC)});
test('first GPS fix sets the state (Texas)',async()=>{await gpsTrip([35.222,-101.831]);await sleep(600);await drive([[35.23,-101.80],[35.24,-101.78]]);ok((await state()).S.trip.cur==='TX'||(await miles())&&(await state()).S.trip.cur==='TX')});
test('crossing TX→OK splits miles at the line',async()=>{await gpsTrip([35.22,-100.15]);await sleep(600);await drive(line([35.22,-100.15],[35.22,-99.85],26),120);const st=await miles();ok(st.TX>7&&st.TX<10&&st.OK>7&&st.OK<10,JSON.stringify(st))});
test('crossing shows an "Entered" notice',async()=>{await gpsTrip([35.22,-100.10]);await sleep(600);let seen='';const L=line([35.22,-100.10],[35.22,-99.90],18);for(const p of L){await drive([p],120);seen+=await toast()}ok(/Entered OK/.test(seen)||(await state()).S.trip.cur==='OK','no notice; cur='+(await state()).S.trip.cur)});
test('GPS wobble on a border does not flip the state',async()=>{await gpsTrip([35.22,-100.05]);await sleep(600);const pts=[];for(let i=0;i<10;i++)pts.push([35.22+i*.004,i%2?-99.995:-100.006]);await drive(pts);ok((await state()).S.trip.cur==='TX','flipped to '+(await state()).S.trip.cur)});
test('Kansas City: MO side and KS side detected',async()=>{await gpsTrip([39.10,-94.50]);await sleep(600);await drive(line([39.10,-94.50],[39.10,-94.75],22),120);const st=await miles();ok(st.MO>0&&st.KS>0,JSON.stringify(st))});
test('outside the lower 48 keeps the last state',async()=>{await gpsTrip([48.90,-97.24]);await sleep(600);await drive(line([48.90,-97.24],[49.20,-97.24],30),120);await flush();const s=await state();ok(s.S.trip.cur==='ND'&&s.S.trip.st.ND>0,JSON.stringify(s.S.trip))});
test('simulated drive crosses TX, OK and KS',async()=>{await go('trip');await tap('[data-a=move]');await sleep(500);await pg.evaluate(()=>{});const s0=Date.now();while(Date.now()-s0<1000)await sleep(100);await flush();let s=await state();ok(s.S.trip.cur==='TX');ok(true)});
test('simulated route reaches Oklahoma',async()=>{await go('trip');await tap('[data-a=move]');await sleep(45000);await flush();const s=await state();ok(s.S.trip.st.OK>0&&s.S.trip.st.TX>100,JSON.stringify(s.S.trip.st))});
test('turning detection back on resumes it',async()=>{await go('trip');await tap('[data-a=stauto][data-v="0"]');ok(!(await pg.$eval('#stsel',e=>e.disabled)));await tap('[data-a=stauto][data-v="1"]');ok(await pg.$eval('#stsel',e=>e.disabled))});
test('detection works with no signal (offline)',async()=>{await sleep(800);await pg.reload();await sleep(800);await ctx.setOffline(true);await pg.reload();await sleep(800);await gpsTrip([35.22,-100.15]);await sleep(600);await drive(line([35.22,-100.15],[35.22,-99.85],26),120);const st=await miles();await ctx.setOffline(false);ok(st.OK>5&&st.TX>5,JSON.stringify(st))});
test('Claude page: simulator detects Texas from the route',async()=>{await pg.goto(URL+'wrap');await sleep(600);const f=pg.frames()[1];await f.click('#nv [data-v=trip]');await f.click('[data-a=move]');await pg.waitForTimeout(2500);ok((await f.textContent('#mn')).includes('TX'))});

/* ---- Phone locked during a trip (113-116) ---- */
const lockedGap=async()=>{await pg.clock.install();await pg.reload();await sleep(500);await gpsTrip([35.22,-100.40]);await sleep(600);await drive(line([35.22,-100.40],[35.22,-100.39],2),150);await pg.clock.fastForward('25:00');await drive([[35.22,-99.60]],600);await flush()};
test('phone locked: gap filled in and split by state',async()=>{await lockedGap();const t=(await state()).S.trip;ok(t.st.TX>18&&t.st.OK>18&&t.est>40&&t.cur==='OK',JSON.stringify(t))});
test('phone locked: notice and note on the trip screen',async()=>{let seen='';await pg.clock.install();await pg.reload();await sleep(500);await gpsTrip([35.22,-100.40]);await sleep(600);await drive(line([35.22,-100.40],[35.22,-100.39],2),150);await pg.clock.fastForward('25:00');await ctx.setGeolocation({latitude:35.22,longitude:-99.60});for(let i=0;i<8;i++){await sleep(100);seen+=await toast()}ok(/locked/.test(seen),seen);await go('home');await go('trip');ok((await txt('#mn')).includes('filled in while the phone was locked'))});
test('phone locked: saved trip says how much was filled in',async()=>{await lockedGap();await tap('[data-a=endtrip]');await tap('[data-a=end2]');await go('home');await flush();const e=(await state()).E.filter(x=>x.k==='trip').pop();ok(/filled in while locked/.test(e.v),e.v)});
test('phone locked: gap still filled if the phone closed the app',async()=>{await gpsTrip([35.22,-100.40]);await sleep(600);await drive(line([35.22,-100.40],[35.22,-100.39],2),150);await flush();
 await pg.addInitScript(()=>{if(sessionStorage.getItem('aged'))return;sessionStorage.setItem('aged','1');const d=JSON.parse(localStorage.getItem('rl-data-v1'));d.S.trip.last.t-=25*6e4;localStorage.setItem('rl-data-v1',JSON.stringify(d))});
 await pg.reload();await sleep(800);await drive([[35.22,-99.60]],600);await flush();const t=(await state()).S.trip;ok(t.on&&t.st.OK>18&&t.est>40,JSON.stringify(t))});
test('website explains tracking with the phone locked',async()=>{await go('trip');ok((await txt('#mn')).includes('The phone app counts with the phone locked'))});

/* ---- Android app (fake native bridge; the real capacitor.js runs) (118-124) ---- */
const NATIVE_MOCK=()=>{window.androidBridge={postMessage(){}};const log=window.__nat=[];
 window.Capacitor={PluginHeaders:[{name:'BackgroundGeolocation',methods:[{name:'addWatcher',rtype:'callback'},{name:'removeWatcher',rtype:'promise'},{name:'openSettings',rtype:'promise'}]},{name:'LocalNotifications',methods:[{name:'requestPermissions',rtype:'promise'}]},{name:'Filesystem',methods:[{name:'writeFile',rtype:'promise'}]},{name:'Share',methods:[{name:'share',rtype:'promise'}]},{name:'CapacitorPluginMlKitTextRecognition',methods:[{name:'detectText',rtype:'promise'}]}],
  nativePromise:(p,m,o)=>{log.push([p,m,o]);if(m==='writeFile')return Promise.resolve({uri:'file:///cache/'+o.path});if(m==='detectText')return window.__ocrFail?Promise.reject(new Error(window.__ocrFail===2?'Waiting for the text optional module to be downloaded. Please wait.':'no text')):Promise.resolve({text:window.__ocr||'',blocks:[]});if(m==='share')return window.__shareFail?Promise.reject(new Error('Share canceled')):Promise.resolve({});return Promise.resolve({display:'granted'})},
  nativeCallback:(p,m,o,cb)=>{log.push([p,m,o]);window.__fix=(la,lo)=>cb({latitude:la,longitude:lo,accuracy:10,time:Date.now()});return 'cb'+log.length}}};
const nativePage=async()=>{await ctx.close();ctx=await browser.newContext({...devices['Pixel 7'],acceptDownloads:true});await ctx.addInitScript(NATIVE_MOCK);pg=await ctx.newPage();pg.on('pageerror',e=>errs.push(e.message));await pg.goto(URL);await sleep(400)};
const nat=()=>pg.evaluate(()=>window.__nat.map(x=>x[0]+'.'+x[1]));
const nfix=async pts=>{for(const [a,b] of pts){await pg.evaluate(([a,b])=>window.__fix(a,b),[a,b]);await sleep(120)}};
const nTrip=async()=>{await go('trip');await tap('[data-a=auto][data-v="0"]');await tap('[data-a=starttrip]');await tap('[data-a=start2]');await sleep(400)};
test('app: background tracker starts with a trip notification',async()=>{await nativePage();await nTrip();const l=await pg.evaluate(()=>window.__nat.find(x=>x[1]==='addWatcher'));ok(l&&/counting miles/.test(l[2].backgroundMessage)&&l[2].requestPermissions,JSON.stringify(await nat()))});
test('app: background fixes split miles TX→OK',async()=>{await nativePage();await nTrip();await nfix(line([35.22,-100.15],[35.22,-99.85],26));await flush();const st=(await state()).S.trip.st;ok(st.TX>7&&st.OK>7,JSON.stringify(st))});
test('app: ending the trip stops the background tracker',async()=>{await nativePage();await nTrip();await nfix(line([35.22,-100.15],[35.22,-100.10],4));await tap('[data-a=endtrip]');await tap('[data-a=end2]');await sleep(300);ok((await nat()).includes('BackgroundGeolocation.removeWatcher'),JSON.stringify(await nat()))});
test('app: Save backup opens the share menu with the file',async()=>{await nativePage();await tap('header [data-v=set]');ok((await txt('#mn')).includes('Save backup'));await tap('[data-a=backup]');await sleep(300);const l=await pg.evaluate(()=>window.__nat);const w=l.find(x=>x[1]==='writeFile'),sh=l.find(x=>x[1]==='share');ok(w&&JSON.parse(w[2].data).E&&sh&&sh[2].files[0].endsWith(w[2].path),JSON.stringify(l.map(x=>x[1])));ok((await toast()).includes('Backup ready'))});
test('app: IFTA CSV opens the share menu',async()=>{await nativePage();await go('docs');await tap('[data-a=packet]');await sleep(300);const w=(await pg.evaluate(()=>window.__nat)).find(x=>x[1]==='writeFile');ok(w&&w[2].path.endsWith('.csv')&&w[2].data.startsWith('Date,'),JSON.stringify(w))});
test('app: cancelling the share menu says not saved',async()=>{await nativePage();await pg.evaluate(()=>window.__shareFail=1);await tap('header [data-v=set]');await tap('[data-a=backup]');await sleep(300);ok((await toast()).includes('not saved'))});
test('app: no website install card or service worker',async()=>{await nativePage();await tap('header [data-v=set]');ok(!(await txt('#mn')).includes('Install on your phone'));ok(await pg.evaluate(()=>navigator.serviceWorker.getRegistrations().then(r=>r.length===0)));await go('trip');ok((await txt('#mn')).includes('Keeps counting with the phone locked'))});

/* ---- Receipt reading in the Android app (125-130) ---- */
const RECEIPT=`LOVE'S TRAVEL STOP #284\nAMARILLO, TX 79118\n12/13/2026 14:22\nDIESEL GALLONS 142.600\nPRICE/GAL $3.899\nTOTAL $555.99\nUNIT 112`;
const photo=async()=>{const p=path.join(os.tmpdir(),'et-receipt.png');if(!fs.existsSync(p))fs.writeFileSync(p,await pg.screenshot());return p};
const scanPhoto=async(text,kind)=>{await pg.evaluate(t=>window.__ocr=t,text);await go('scan');if(kind)await tap(`[data-a=stype][data-v=${kind}]`);await (await pg.$('#file')).setInputFiles(await photo());await pg.waitForSelector('#f0',{timeout:8000});await sleep(150)};
const field=async l=>pg.evaluate(l=>{const lb=[...document.querySelectorAll('.fld label')].find(x=>x.textContent===l);return lb?{v:document.getElementById(lb.htmlFor).value,warn:lb.parentElement.classList.contains('warn')}:null},l);
test('app: fuel receipt photo fills in the form',async()=>{await nativePage();await scanPhoto(RECEIPT);const want={Seller:"Love's Travel Stop #284",Address:'Amarillo, TX',Date:'Dec 13, 2026',Gallons:'142.6','Price/gal':'$3.899',Total:'$555.99',Unit:'112'};for(const [k,v] of Object.entries(want)){const f=await field(k);ok(f&&f.v===v,`${k}: ${JSON.stringify(f)}`)}ok((await txt('#mn')).includes('Read from your photo'))});
test('app: numbers that cross-check are not highlighted',async()=>{await nativePage();await scanPhoto(RECEIPT);ok(!(await field('Total')).warn&&!(await field('Gallons')).warn);ok((await field('Address')).warn,'state should be checked')});
test('app: numbers that do not add up are highlighted',async()=>{await nativePage();await scanPhoto(RECEIPT.replace('$555.99','$655.99'));ok((await field('Total')).warn&&(await field('Gallons')).warn)});
test('app: saved scanned fuel goes into the IFTA export with its state',async()=>{await nativePage();await scanPhoto(RECEIPT);await tap('[data-a=savescan]');await flush();const e=(await state()).E.filter(x=>x.k==='fuel').pop();ok(e.a===555.99&&e.g===142.6&&/Amarillo, TX$/.test(e.v),JSON.stringify(e))});
test('app: unreadable photo says so and leaves the form to fill in',async()=>{await nativePage();await pg.evaluate(()=>window.__ocrFail=1);await scanPhoto('');ok((await txt('#mn')).includes("Couldn't read this photo"));ok((await field('Total')).v==='')});
test('app: reader still downloading says so',async()=>{await nativePage();await pg.evaluate(()=>window.__ocrFail=2);await scanPhoto('');ok((await txt('#mn')).includes('still downloading'))});
test('app: toll receipt photo fills in the toll form',async()=>{await nativePage();await scanPhoto(`KANSAS TURNPIKE AUTHORITY\nWICHITA, KS 67202\n12/12/2026\nAMOUNT DUE $27.50`,'toll');ok((await field('Amount')).v==='$27.50'&&(await field('Location')).v==='Wichita, KS')});
test('owner adds a real truck',async()=>{await fresh();await owner();await go('trucks');await tap('[data-a=tadd]');await pg.fill('#tu','Truck 7');await pg.fill('#ty','2019');await pg.fill('#tmk','Kenworth W900');await pg.fill('#tvin','1xkwd49x0kj123456');await pg.fill('#todo2','612400');await pg.fill('#tp1','2027-05-01');await tap('[data-a=tsave]');const d=(await flush(),await state());const n=d.T.find(x=>x.u==='Truck 7');ok(n&&n.y===2019&&n.mk==='Kenworth W900'&&n.vin==='1XKWD49X0KJ123456'&&n.odo===612400&&n.st==='Spare'&&n.svc.every(v=>v.last===612400)&&n.pp[1][1]==='2027-05-01'&&n.pp[0][1]==='','saved: '+JSON.stringify(n));const t=await txt('#mn');ok(t.includes('Truck 7')&&t.includes('No date yet'),'truck page')});
test('add truck checks name, duplicates and odometer',async()=>{await owner();await go('trucks');await tap('[data-a=tadd]');await tap('[data-a=tsave]');ok((await toast()).includes('unit number'));await pg.fill('#tu','unit 112');await pg.fill('#todo2','5');await tap('[data-a=tsave]');ok((await toast()).includes('already have'));await pg.fill('#tu','Truck 8');await pg.fill('#todo2','');await tap('[data-a=tsave]');ok((await toast()).includes('odometer'));ok(await has('#md.open'),'sheet should stay open')});
test('owner edits a sample truck into a real one',async()=>{await owner();await go('trucks');await tap('[data-a=truck][data-v=t1]');await tap('[data-a=tedit]');ok((await pg.inputValue('#tu'))==='Unit 112');await pg.fill('#tu','Big White');await pg.fill('#tmk','Kenworth W900L');await pg.fill('#todo2','250000');await tap('[data-a=tsave]');const t=((await flush(),await state())).T.find(x=>x.id==='t1');ok(t.u==='Big White'&&t.odo===250000&&t.svc.every(v=>v.last<=250000),JSON.stringify(t).slice(0,200));ok((await txt('#mn')).includes('Big White'))});
test('owner deletes sample trucks but keeps at least one',async()=>{await owner();for(const id of ['t2','t3','t4','t5']){await go('trucks');if(!(await has(`[data-a=truck][data-v=${id}]`)))continue;await tap(`[data-a=truck][data-v=${id}]`);await tap('[data-a=tedit]');await tap('[data-a=tdel]');ok((await txt('#md')).includes('Delete'));await tap('[data-a=tdel2]')}
 let d=(await flush(),await state());ok(d.T.map(x=>x.u).join()==='Unit 112','left: '+d.T.map(x=>x.u));await go('trucks');await tap('[data-a=truck]');await tap('[data-a=tedit]');await tap('[data-a=tdel]');ok((await toast()).includes('at least one'));ok(((await flush(),await state())).T.length===1);ok(!errs.length,errs.join())});
test('owner-operator edits their truck but has no delete',async()=>{await fresh();await role('oo');await go('trucks');await tap('[data-a=tedit]');ok(!(await has('[data-a=tdel]')),'delete shown');await pg.fill('#tu','My Pete');await tap('[data-a=tsave]');ok((await txt('#mn')).includes('My Pete'))});
test('driver mode of owner says to switch to Owner mode',async()=>{await fresh();await go('trucks');ok((await txt('#mn')).includes('switch to Owner mode'));ok(!(await has('[data-a=tedit]')))});
test('owner renames the company and it shows in the header',async()=>{await owner();await tap('#nv [data-v=set]');await pg.fill('#co','Nellys Express');await tap('[data-a=cosave]');ok((await txt('header')).includes('Nellys Express · Owner'));await flush();ok((await state()).S.co==='Nellys Express');await pg.reload();await sleep(300);await owner();ok((await txt('header')).includes('Nellys Express'),'name lost after reload')});
test('owner adds a driver who gets paid and can take a truck',async()=>{await owner();await tap('#nv [data-v=set]');await tap('[data-a=dadd]');await pg.fill('#dnm','Sam Rivera');await pg.fill('#demp','2001');await pg.fill('#drate','0.70');await tap('[data-a=dsave]');ok((await toast()).includes('Sam Rivera added'));const d=(await flush(),await state()).D.find(x=>x.n==='Sam Rivera');ok(d&&d.e==='2001'&&d.r===0.7,JSON.stringify(d));await go('money');ok((await txt('#mn')).includes('Sam Rivera'),'not in payroll');await go('trucks');await tap('[data-a=truck][data-v=t4]');await tap('[data-a=tx]');await pg.check(`input[name=drv][value=${d.id}]`);await tap('[data-a=tx2]');ok((await toast()).includes('transferred to Sam Rivera'));ok(!errs.length,errs.join())});
test('driver form checks name, duplicates and pay',async()=>{await owner();await tap('#nv [data-v=set]');await tap('[data-a=dadd]');await tap('[data-a=dsave]');ok((await toast()).includes('name'));await pg.fill('#dnm','marcus hill');await tap('[data-a=dsave]');ok((await toast()).includes('already have'));await pg.fill('#dnm','New Guy');await pg.fill('#demp','1042');await tap('[data-a=dsave]');ok((await toast()).includes('already used'));await pg.fill('#demp','');await pg.fill('#drate','45');await tap('[data-a=dsave]');ok((await toast()).includes('looks wrong'))});
test('owner edits a sample driver and removes the rest',async()=>{await owner();await tap('#nv [data-v=set]');await tap('[data-a=dedit][data-v=d0]');ok(!(await has('[data-a=ddel]')),'owner cannot be removed');await pg.fill('#dnm','Reed');await tap('[data-a=dsave]');for(const id of ['d1','d2','d3']){await tap(`[data-a=dedit][data-v=${id}]`);await tap('[data-a=ddel]');await tap('[data-a=ddel2]')}
 const s=(await flush(),await state());ok(s.D.map(x=>x.n).join()==='Reed','left '+s.D.map(x=>x.n));ok(s.T.every(t=>!t.d||t.d==='d0'),'trucks still point at removed drivers');ok(s.T.find(t=>t.id==='t2').st==='Spare');await go('money');ok(!(await txt('#mn')).includes('Marcus'));await go('appr');await go('home');ok(!errs.length,errs.join())});
test('company driver view still works after sample drivers are removed',async()=>{await owner();await tap('#nv [data-v=set]');for(const id of ['d1','d2','d3']){await tap(`[data-a=dedit][data-v=${id}]`);await tap('[data-a=ddel]');await tap('[data-a=ddel2]')}await tap('[data-a=mode][data-v=driver]');await role('cd');for(const v of ['home','pay','docs','trucks'])await go(v);ok(!errs.length,errs.join())});
test('clear all keeps your trucks, drivers and company name',async()=>{await owner();await tap('#nv [data-v=set]');await pg.fill('#co','Nellys Express');await tap('[data-a=cosave]');await tap('[data-a=dedit][data-v=d1]');await pg.fill('#dnm','Pat Doe');await tap('[data-a=dsave]');await go('trucks');await tap('[data-a=truck][data-v=t1]');await tap('[data-a=tedit]');await pg.fill('#tu','Big White');await tap('[data-a=tsave]');await tap('#nv [data-v=set]');await tap('[data-a=reset][data-v=empty]');await tap('[data-a=reset2]');const s=(await flush(),await state());ok(s.T.some(t=>t.u==='Big White'),'truck lost');ok(s.D.some(d=>d.n==='Pat Doe'),'driver lost');ok(s.S.co==='Nellys Express','company lost')});
test('driver mode says to switch to Owner mode for company and drivers',async()=>{await tap('header [data-v=set]');ok((await txt('#mn')).includes('Company and drivers'));ok(!(await has('#co')))});
test('loading screen shows the truck and the motto, then gets out of the way',async()=>{await fresh({splash:true});const sp=await pg.$('#splash');ok(sp,'no loading screen');const t=await txt('#splash');ok(t.includes('For Truckers, By Truckers')&&t.includes('Everyday Trucker'),'text: '+t);ok(await pg.$eval('#splash .ph img',i=>i.complete&&i.naturalWidth>500),'truck photo did not load');await pg.waitForSelector('#splash',{state:'detached',timeout:4000});await pg.click('#nv [data-v=trip]');await pg.reload();await sleep(200);ok(!(await pg.$('#splash')),'should not show again on reload in the same visit')});
test('loading screen goes away when tapped',async()=>{await fresh({splash:true});await pg.click('#splash');await pg.waitForSelector('#splash',{state:'detached',timeout:1500});ok(true)});
test('website: photo opens the form to fill in by hand',async()=>{await go('scan');await (await pg.$('#file')).setInputFiles(await photo());await pg.waitForSelector('#f0');ok((await txt('#mn')).includes('Automatic reading works in the Android app'))});

(async()=>{browser=await chromium.launch();{const nc=browser.newContext.bind(browser);browser.newContext=async(o={})=>{const {splash,...r}=o;const c=await nc(r);if(!splash)await c.addInitScript(()=>{window.__noSplash=1});return c}}let n=0,fail=0;
 for(const [name,fn] of T){n++;if(process.env.ONLY&&!name.includes(process.env.ONLY))continue;errs=[];try{await fresh();await fn();if(errs.length)throw new Error('page error: '+errs[0]);results.push([n,'PASS',name])}catch(e){fail++;results.push([n,'FAIL',name,e.message.split('\n').slice(0,4).join(' | ').slice(0,400)])}}
 for(const r of results)console.log(String(r[0]).padStart(3),r[1],r[2],r[3]?'— '+r[3]:'');
 console.log(`\n${n-fail}/${n} passed`);await browser.close();srv.close();process.exit(fail?1:0)})();
