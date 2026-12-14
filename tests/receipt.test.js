// Checks the receipt reader's number-picking on practice receipts in different layouts.
// Run: node tests/receipt.test.js
require('../www/receipt.js');
const { parse, rows } = globalThis.Receipt;
const NOW = new Date(2026, 11, 14, 12);
let pass = 0, fail = 0;
function t(name, text, kind, want) {
  const got = parse(text, kind, NOW).values, bad = [];
  for (const [k, v] of Object.entries(want)) if (got[k] !== v) bad.push(`${k}: wanted ${JSON.stringify(v)}, got ${JSON.stringify(got[k])}`);
  if (bad.length) { fail++; console.log('FAIL', name, '—', bad.join('; ')); } else { pass++; console.log('PASS', name); }
}

t("Love's, label and value on one line", `LOVE'S TRAVEL STOP #284
2112 E INTERSTATE 40
AMARILLO, TX 79118
12/13/2026 14:22
PUMP 07   DIESEL #2
GALLONS        142.600
PRICE/GAL      $3.899
FUEL SALE      $555.99
TOTAL          $555.99
FLEET CARD ****4417
UNIT 112`, 'fuel', { Seller: "Love's Travel Stop #284", Address: 'Amarillo, TX', Date: 'Dec 13, 2026', Gallons: '142.6', 'Price/gal': '$3.899', Total: '$555.99', 'Fuel type': 'Diesel', Unit: '112' });

t('Pilot, quantity written as 98.214 G @ 3.759', `PILOT TRAVEL CENTER
STORE 391
1400 S 1ST ST
OKLAHOMA CITY OK 73129
DATE: 12-12-26  TIME: 06:41
ULSD   98.214 G @ 3.759/G
AMOUNT   $369.19
SUBTOTAL  369.19
TAX       0.00
TOTAL DUE  $369.19
TRUCK # 118`, 'fuel', { Seller: 'Pilot Flying J #391', Address: 'Oklahoma City, OK', Date: 'Dec 12, 2026', Gallons: '98.214', 'Price/gal': '$3.759', Total: '$369.19', Unit: '118' });

t('TA, total shown before the gallons, with DEF line', `TA TRAVEL CENTER #212
WICHITA, KS 67219
Dec 11, 2026
TOTAL SALE   $612.48
DIESEL  VOLUME 151.230  PPG $3.899
DEF     VOLUME 2.500 PPG $4.199
DEF TOTAL $10.50`, 'fuel', { Seller: 'TA #212', Address: 'Wichita, KS', Date: 'Dec 11, 2026', Gallons: '151.23', 'Price/gal': '$3.899', Total: '$612.48' });

t('Small stop, no gallons label: works it out from total and price', `BIG TEX FUEL & DINER
HWY 287  CHILDRESS TX 79201
2026-12-10
DSL   PRICE 3.659
TOTAL  $402.49
THANK YOU`, 'fuel', { Seller: 'Big Tex Fuel & Diner', Address: 'Childress, TX', Date: 'Dec 10, 2026', 'Price/gal': '$3.659', Total: '$402.49', Gallons: '110' });

t('Petro, OCR read some zeros as O', `PETRO STOPPING CENTER 341
ELK CITY, OK 73644
12/9/2026
DIESEL GALLONS 12O.415
PRICE/GAL $3.8O9
TOTAL $458.66`, 'fuel', { Seller: 'Petro', Address: 'Elk City, OK', Gallons: '120.415', 'Price/gal': '$3.809', Total: '$458.66' });

t('Subtotal and tax are not the total', `KWIK TRIP #1022
LA CROSSE WI 54601
12/08/26
DIESEL 80.000 GAL  $3.599/G
SUBTOTAL $287.92
SALES TAX $0.00
TOTAL $287.92`, 'fuel', { Seller: 'Kwik Trip #1022', Address: 'La Crosse, WI', Total: '$287.92', Gallons: '80', 'Price/gal': '$3.599' });

// Two-column receipt: the phone's text reader returns labels and amounts as separate boxes.
const box = (text, left, top) => ({ text, boundingBox: { left, top, right: left + text.length * 18, bottom: top + 30 } });
const twoCol = { text: '', blocks: [
  { lines: [box("LOVE'S TRAVEL STOP #511", 60, 20), box('JOPLIN, MO 64804', 90, 60), box('12/12/2026', 120, 100)] },
  { lines: [box('DIESEL GALLONS', 20, 180), box('PRICE/GAL', 20, 220), box('TOTAL', 20, 262)] },
  { lines: [box('131.850', 420, 182), box('$3.749', 420, 223), box('$494.31', 420, 260)] }
] };
t('Two columns put back into rows', twoCol, 'fuel', { Seller: "Love's Travel Stop #511", Address: 'Joplin, MO', Gallons: '131.85', 'Price/gal': '$3.749', Total: '$494.31' });
{ const r = rows(twoCol); if (r[3] === 'DIESEL GALLONS  131.850' && r[5] === 'TOTAL  $494.31') { pass++; console.log('PASS rows keep label and amount together'); } else { fail++; console.log('FAIL rows', JSON.stringify(r)); } }

t('Total on the line after its label', `SAPP BROS TRAVEL CENTER
OMAHA, NE 68137
12/07/2026
DIESEL 64.120 GAL
TOTAL
$243.01`, 'fuel', { Seller: 'Sapp Bros', Total: '$243.01', Gallons: '64.12', 'Price/gal': '$3.79' });

t('Date far in the future is ignored', `SHELL
DALLAS, TX 75201
01/05/2031
DIESEL 50.000 GAL @ $3.500
TOTAL $175.00`, 'fuel', { Seller: 'Shell', Date: undefined, Total: '$175.00' });

t('Toll receipt', `KANSAS TURNPIKE AUTHORITY
EXIT 42  WICHITA, KS 67202
12/12/2026 09:14
CLASS 5   TOLL
AMOUNT DUE  $27.50`, 'toll', { Vendor: 'Kansas Turnpike Authority', Location: 'Wichita, KS', Date: 'Dec 12, 2026', Amount: '$27.50' });

t('Repair invoice', `PANHANDLE DIESEL REPAIR
AMARILLO, TX 79107
INVOICE DATE 12/03/2026
ODOMETER: 412,610
OIL AND FILTER     212.40
LABOR              165.00
TOTAL DUE        $377.40`, 'repair', { Shop: 'Panhandle Diesel Repair', Date: 'Dec 3, 2026', Odometer: '412,610', Total: '$377.40' });

t('Bill of lading', `STRAIGHT BILL OF LADING
BOL # BL-448210
SHIPPER: HIGH PLAINS FOODS
22 PALLETS   41,800 LBS`, 'bol', { 'BOL #': 'BL-448210', Weight: '41,800 lb' });

t('Nothing readable gives nothing', 'blurry\n###', 'fuel', { Total: undefined, Gallons: undefined });

{ const r = parse(`LOVE'S #1\nAMARILLO, TX 79118\nDIESEL 100.000 GAL\nPRICE/GAL $3.500\nTOTAL $350.00`, 'fuel', NOW);
  if (r.sure.includes('Total') && r.sure.includes('Gallons')) { pass++; console.log('PASS gallons × price matching the total marks them checked'); } else { fail++; console.log('FAIL cross-check', JSON.stringify(r.sure)); } }

// ---- A real QuikTrip diesel ticket (West Memphis, AR), read three ways ----
const QT_WANT = { Seller: 'QuikTrip #07151', Address: 'West Memphis, AR', Date: 'Jan 8, 2024', Gallons: '125.434', 'Price/gal': '$3.189', Total: '$400.01', 'Fuel type': 'Diesel' };
// 1. As the phone's text reader returns it: separate boxes for the left labels and the right-hand amounts.
const qt = { text: '', blocks: [
  { lines: [box('Welcome to QuikTrip', 185, 240)] },
  { lines: [box('QuikTrip #07151', 285, 455), box('1701 N 7th St', 500, 510), box('West Memphis,AR', 470, 568), box('(870) 394-7590', 495, 625)] },
  { lines: [box('16:53:01', 190, 725)] }, { lines: [box('01-08-2024', 875, 750)] }, { lines: [box('Register #0021', 490, 790)] },
  { lines: [box('Misc Sales:', 185, 895)] }, { lines: [box('$.00', 1005, 915)] },
  { lines: [box('Gas Sale:', 185, 1005)] }, { lines: [box('$400.01', 935, 1025)] },
  { lines: [box('Grade:  DIESEL', 255, 1060), box('Pump:  5', 250, 1118), box('Gallons: 125.434', 250, 1175), box('PPU:     3.189/Gal', 250, 1232)] },
  { lines: [box('Sub-Total:', 180, 1345), box('Tax:', 180, 1395), box('Total:', 180, 1450)] },
  { lines: [box('$400.01', 925, 1360), box('$.00', 990, 1410), box('$400.01', 770, 1462)] },
  { lines: [box('Payment Methods', 165, 1620), box('MasterCard Debit Sale', 135, 1740), box('APP: US Debit', 125, 1810)] },
  { lines: [box('$400.01', 930, 1745)] }
] };
t('QuikTrip ticket as the phone reads it (two columns)', qt, 'fuel', QT_WANT);
t('QuikTrip ticket as plain text', `Welcome to QuikTrip
QuikTrip #07151
1701 N 7th St
West Memphis,AR
(870) 394-7590
16:53:01 01-08-2024
Register #0021
Misc Sales: $.00
Gas Sale: $400.01
Grade: DIESEL
Pump: 5
Gallons: 125.434
PPU: 3.189/Gal
Sub-Total: $400.01
Tax: $.00
T o t a l : $400.01
MasterCard Debit Sale $400.01`, 'fuel', QT_WANT);
// 3. A rough read of the same photo by a weaker reader: misread letters, ")" for "1", the bold Total line missed.
t('QuikTrip ticket read badly', `We lcome CO QuikTr; p
Whur dk tel #07151
| 1/01 N 7th St
WeSt Menphis, AR
(6/0) 394-7599
16:53:01] 01-08-2024
Register #0021
Misc Sales: $00
Gas Sale: $400.0)
Grade; DIESEL
Ga1lons: 125.434
ub-Tota $400.01`, 'fuel', { Seller: 'QuikTrip #07151', Address: 'West Menphis, AR', Date: 'Jan 8, 2024', Total: '$400.01', Gallons: '125.434', 'Price/gal': '$3.189' });

t('"NO.2 DIESEL" keeps its letters', `CONOCO\nTULSA, OK 74107\nNO.2 DIESEL  GALLONS 50.000\nTOTAL $180.00`, 'fuel', { 'Fuel type': 'Diesel', Gallons: '50', Total: '$180.00' });
console.log(`\n${pass}/${pass + fail} receipt checks passed`);
process.exit(fail ? 1 : 0);
