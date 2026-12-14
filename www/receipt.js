/* Everyday Trucker: turns text read from a receipt photo into form values.
   Works on plain text, or on the word boxes the phone's text reader returns
   (those are put back into rows first, because receipts often print the label
   in one column and the amount in another). Nothing here needs a connection. */
(function (root) {
  const STATES = 'AL AZ AR CA CO CT DC DE FL GA ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ');
  const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const BRANDS = [
    [/LOVE'?S/, "Love's Travel Stop"], [/PILOT|FLYING\s*J/, 'Pilot Flying J'], [/\bPETRO\b/, 'Petro'],
    [/SAPP\s*BRO/, 'Sapp Bros'], [/KWIK\s*TRIP/, 'Kwik Trip'],
    [/\bTA\b|TRAVEL\s*CENTERS\s+OF\s+AMERICA/, 'TA'], [/MAVERIK/, 'Maverik'], [/CASEY'?S/, "Casey's"], [/QU[I1L]K\s*TR[\W\s]*[I1L]?[\W\s]*P\b|\bQT\b/, 'QuikTrip'], [/BUC-?EE'?S/, "Buc-ee's"],
    [/ROAD\s*RANGER/, 'Road Ranger'], [/BOSSELMAN/, 'Bosselman'], [/ROADY'?S/, "Roady's"], [/AMBEST/, 'AMBEST'],
    [/TOWN\s*PUMP/, 'Town Pump'], [/SPEEDWAY/, 'Speedway'], [/CIRCLE\s*K/, 'Circle K'], [/SHELL/, 'Shell'],
    [/CHEVRON/, 'Chevron'], [/EXXON/, 'Exxon'], [/MOBIL/, 'Mobil'], [/\bBP\b/, 'BP'], [/SINCLAIR/, 'Sinclair'],
    [/MARATHON/, 'Marathon'], [/PHILLIPS\s*66/, 'Phillips 66'], [/CONOCO/, 'Conoco'], [/VALERO/, 'Valero'], [/MURPHY/, 'Murphy USA'],
    [/KANSAS\s+TURNPIKE|TURNPIKE|TOLLWAY|E-?ZPASS|PIKEPASS|TXTAG/, null]
  ];

  // Word boxes → rows of text, left to right, top to bottom.
  function rows(result) {
    if (!result) return [];
    if (typeof result === 'string') return result.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const lines = [];
    for (const b of result.blocks || []) for (const l of b.lines || []) if (l.boundingBox && l.text) lines.push(l);
    if (!lines.length) return rows(result.text || '');
    lines.sort((a, b) => a.boundingBox.top - b.boundingBox.top);
    const out = [];
    for (const l of lines) {
      const bb = l.boundingBox, mid = (bb.top + bb.bottom) / 2, h = Math.max(1, bb.bottom - bb.top);
      const row = out.find(r => Math.abs(r.mid - mid) < Math.min(r.h, h) * 0.55);
      if (row) { row.items.push(l); row.mid = (row.mid * (row.items.length - 1) + mid) / row.items.length; }
      else out.push({ mid, h, items: [l] });
    }
    out.sort((a, b) => a.mid - b.mid);
    return out.map(r => r.items.sort((a, b) => a.boundingBox.left - b.boundingBox.left).map(l => l.text.trim()).join('  '));
  }

  // "1,234.56", "$554.71", "554.71-" → numbers; OCR often reads O for 0 and S for 5 inside numbers.
  const NUM = /\$?\s?(\d{1,3}(?:,\d{3})+|\d+)(?:[.,](\d{1,3}))?(?!\d)/g;
  function nums(s) {
    const fixed = s.replace(/(?<=\d)[Oo](?=[\d.,])|(?<=[\d.,])[Oo](?=\d|\b)/g, '0').replace(/(?<=\d[.,]\d?)S\b/g, '5');
    const out = [];
    let m;
    NUM.lastIndex = 0;
    while ((m = NUM.exec(fixed))) {
      const whole = m[1].replace(/,/g, ''), dec = m[2];
      out.push({ v: parseFloat(whole + (dec ? '.' + dec : '')), dec: dec ? dec.length : 0, money: /\$/.test(m[0]), at: m.index });
    }
    return out;
  }
  const round = (v, d) => Math.round(v * 10 ** d) / 10 ** d;

  function fmtDate(d) { return MONTHS[d.getMonth()][0] + MONTHS[d.getMonth()].slice(1).toLowerCase() + ' ' + d.getDate() + ', ' + d.getFullYear(); }
  function findDate(rs, now) {
    const ok = d => d && !isNaN(d) && d.getFullYear() > 2000 && d - now < 2 * 864e5 && now - d < 5 * 366 * 864e5;
    for (const r of rs) {
      let m = r.match(/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})\b/);
      if (m) { let y = +m[3]; if (y < 100) y += 2000; const d = new Date(y, +m[1] - 1, +m[2]); if (ok(d)) return d; }
      m = r.match(/\b(20\d{2})[\/\-.](\d{1,2})[\/\-.](\d{1,2})\b/);
      if (m) { const d = new Date(+m[1], +m[2] - 1, +m[3]); if (ok(d)) return d; }
      m = r.toUpperCase().match(/\b(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*\.?\s+(\d{1,2}),?\s+(20\d{2})\b/);
      if (m) { const d = new Date(+m[3], MONTHS.indexOf(m[1]), +m[2]); if (ok(d)) return d; }
      m = r.toUpperCase().match(/\b(\d{1,2})[\s\-]?(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*[\s\-]?(20\d{2}|\d{2})\b/);
      if (m) { let y = +m[3]; if (y < 100) y += 2000; const d = new Date(y, MONTHS.indexOf(m[2]), +m[1]); if (ok(d)) return d; }
    }
    return null;
  }

  function findPlace(rs) {
    for (const r of rs) {
      const u = r.toUpperCase();
      let m = u.match(/([A-Z][A-Z .'\-]{1,30}?)[,\s]+([A-Z]{2})[\s.]+(\d{5})(?:-\d{4})?\b/);
      if (m && STATES.includes(m[2])) return { city: title(m[1].replace(/^.*\d+\s+/, '')), st: m[2] };
    }
    for (const r of rs) {
      const m = r.toUpperCase().match(/([A-Z][A-Z .'\-]{1,30}),\s*([A-Z]{2})\b/);
      if (m && STATES.includes(m[2])) return { city: title(m[1].replace(/^.*\d+\s+/, '')), st: m[2] };
    }
    return null;
  }
  const title = s => s.trim().toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase()).replace(/\bMc([a-z])/g, (_, c) => 'Mc' + c.toUpperCase());

  function findSeller(rs) {
    const top = rs.slice(0, 8).join(' \n ').toUpperCase();
    for (const [re, name] of BRANDS) if (re.test(top)) {
      if (!name) break;
      const store = top.match(/(?:STORE|STR|LOCATION|LOC|#)\s*#?\s*(\d{2,5})\b/);
      return name + (store ? ' #' + store[1] : '');
    }
    const first = rs.slice(0, 5).find(r => /[A-Za-z]{3}/.test(r) && !/receipt|welcome|thank|copy|customer|merchant|^\W*$/i.test(r) && (r.match(/\d/g) || []).length < 4);
    return first ? title(first.replace(/\s{2,}/g, ' ')).slice(0, 40) : '';
  }

  // The money total: a "total" row (not a subtotal or tax line), else the largest money amount.
  function findTotal(rs) {
    const cands = [];
    rs.forEach((r, i) => {
      const u = r.toUpperCase();
      if (/SUB\s*-?TOTAL|TAX|CHANGE|DISCOUNT|SAVINGS|POINTS|REWARD|BALANCE\s+REMAINING|LIMIT|AVAILABLE/.test(u)) return;
      const strong = /\bTOTAL\b|TOTAL\s+SALE|SALE\s+TOTAL|AMOUNT\s+DUE|BALANCE\s+DUE|GRAND|TOTAL\s+DUE|PURCHASE\s+AMOUNT|AMOUNT\b|\bAMT\b|\bSALE\b|CHARGED?|DEBIT|CREDIT|FLEET\s+CARD|COMCHEK|EFS|TCH|WEX/.test(u);
      if (!strong) return;
      let ns = nums(r).filter(n => n.dec === 2);
      if (!ns.length && rs[i + 1] && !/[A-Za-z]{3}/.test(rs[i + 1])) ns = nums(rs[i + 1]).filter(n => n.dec === 2);
      for (const n of ns) cands.push({ v: n.v, w: /\bTOTAL\b|DUE|GRAND/.test(u) ? 3 : 1 });
    });
    if (cands.length) { cands.sort((a, b) => b.w - a.w || b.v - a.v); return cands[0].v; }
    const all = rs.flatMap(r => /TAX|CHANGE|DISCOUNT|PPG|PRICE|\/\s*GAL/i.test(r) ? [] : nums(r).filter(n => n.dec === 2 && n.money)).map(n => n.v);
    return all.length ? Math.max(...all) : null;
  }

  function findGallons(rs) {
    for (const want of [/DIESEL|ULSD|DSL|#2|NO\.?\s*2|FUEL/, /./]) {
      for (const r of rs) {
        const u = r.toUpperCase();
        if (/DEF\b|REEFER|RFR/.test(u) && want.source !== '.') continue;
        if (!want.test(u) && want.source !== '.') continue;
        if (!/GAL|GALS|GALLONS?|VOLUME|VOL\b|QTY|QUANTITY|\bG\b|\d\s*G\b/.test(u)) continue;
        const m = u.match(/(\d{1,4}[.,]\d{1,3})\s*(?:G\b|GAL)/) || u.match(/(?:GALLONS?|GALS?|VOLUME|VOL|QTY|QUANTITY)\s*:?\s*(\d{1,4}[.,]\d{1,3})/);
        if (m) { const v = parseFloat(m[1].replace(',', '.')); if (v > 0.5 && v < 400) return v; }
      }
    }
    return null;
  }

  function findPpg(rs) {
    for (const r of rs) {
      const u = r.toUpperCase();
      const m = u.match(/(?:PRICE\s*\/?\s*GAL(?:LON)?|PPG|PPU|PRICE\s+PER\s+GAL(?:LON)?|UNIT\s+PRICE|PRICE|\$\/G(?:AL)?|@)\s*:?\s*\$?\s*(\d{1,2}[.,]\d{2,3})/) || u.match(/\$?\s*(\d{1,2}[.,]\d{2,3})\s*\/\s*G(?:AL)?\b/);
      if (m) { const v = parseFloat(m[1].replace(',', '.')); if (v >= 1 && v <= 10) return v; }
    }
    return null;
  }

  function fuelType(rs) {
    const all = rs.join(' ').toUpperCase();
    if (/DIESEL|ULSD|\bDSL\b|#2\b|NO\.?\s*2/.test(all)) return 'Diesel';
    if (/REEFER|\bRFR\b/.test(all)) return 'Reefer diesel';
    if (/\bDEF\b|EXHAUST\s+FLUID/.test(all)) return 'DEF';
    if (/UNLEADED|UNL\b|REGULAR|GASOLINE/.test(all)) return 'Gasoline';
    return '';
  }

  function findUnit(rs) {
    for (const r of rs) {
      const m = r.toUpperCase().match(/(?:UNIT|TRUCK|TRK|TRACTOR|VEH(?:ICLE)?)\s*(?:#|NO\.?|NUM(?:BER)?)?\s*:?\s*([A-Z]?\d{1,6})\b/);
      if (m) return m[1];
    }
    return '';
  }

  // Common reading mistakes: O for 0 inside numbers, ")" or "]" for a final 1 ($400.0) → $400.01),
  // 1 or I for l in "Gallons", and big bold words read with spaces between the letters (T o t a l).
  function fix(r) {
    let prev;
    do { prev = r; r = r.replace(/(?<=[\d.,$])[Oo]|(?<![A-Za-z])[Oo](?=[.,]?\d)/g, '0'); } while (r !== prev);
    return r.replace(/(\d[.,]\d)[)\]|]/g, '$11')
      .replace(/\bG\s?A\s?[1lI|]\s?[1lI|]\s?O\s?N(\s?S)?\b/gi, 'GALLONS')
      .replace(/\bT ?O ?T ?A ?L\b/gi, 'TOTAL').replace(/\bS ?U ?B\s*-?\s*T ?O ?T ?A ?L\b/gi, 'SUBTOTAL');
  }

  // Returns { values: {label: value}, sure: [labels that cross-checked], found: count }.
  function parse(result, kind, now = new Date()) {
    // OCR often reads a zero as the letter O inside numbers (12O.415, $3.8O9).
    const rs = rows(result).map(fix);
    const date = findDate(rs, now), place = findPlace(rs), seller = findSeller(rs);
    let total = findTotal(rs);
    const values = {}, sure = [];
    if (kind === 'fuel') {
      let gal = findGallons(rs), ppg = findPpg(rs);
      // Gallons × price should match the total (within 3%, for discounts and rounding); fill in the one that is missing.
      if (gal && ppg && total && Math.abs(gal * ppg - total) / total < 0.03) sure.push('Gallons', 'Price/gal', 'Total');
      else if (gal && ppg && !total) total = round(gal * ppg, 2);
      else if (gal && total && !ppg && total / gal >= 1 && total / gal <= 10) ppg = round(total / gal, 3);
      else if (ppg && total && !gal) gal = round(total / ppg, 3);
      if (seller) values.Seller = seller;
      if (place) values.Address = place.city + ', ' + place.st;
      if (date) values.Date = fmtDate(date);
      if (gal) values.Gallons = String(gal);
      if (ppg) values['Price/gal'] = '$' + ppg.toFixed(ppg * 1000 % 10 ? 3 : 2);
      if (total) values.Total = '$' + total.toFixed(2);
      const ft = fuelType(rs); if (ft) values['Fuel type'] = ft;
      const unit = findUnit(rs); if (unit) values.Unit = unit;
    } else if (kind === 'repair') {
      if (seller) values.Shop = seller;
      if (date) values.Date = fmtDate(date);
      if (total) values.Total = '$' + total.toFixed(2);
      const odo = rs.map(r => r.toUpperCase().match(/(?:ODOMETER|ODO|MILEAGE|MILES)\s*:?\s*(\d{1,3}(?:,\d{3})+|\d{4,7})/)).find(Boolean);
      if (odo) values.Odometer = Number(odo[1].replace(/,/g, '')).toLocaleString('en-US');
    } else if (kind === 'toll') {
      const vendor = rs.slice(0, 6).find(r => /TURNPIKE|TOLL|EXPRESSWAY|BRIDGE|TUNNEL|AUTHORITY|PASS/i.test(r));
      if (vendor || seller) values.Vendor = title((vendor || seller).replace(/\s{2,}/g, ' ')).slice(0, 40);
      if (date) values.Date = fmtDate(date);
      if (place) values.Location = place.city + ', ' + place.st;
      if (total) values.Amount = '$' + total.toFixed(2);
    } else if (kind === 'bol') {
      const bol = rs.map(r => r.toUpperCase().match(/(?:BOL|B\/L|BILL\s+OF\s+LADING)\s*(?:#|NO\.?|NUMBER)?\s*:?\s*([A-Z0-9\-]{4,})/)).find(Boolean);
      if (bol) values['BOL #'] = bol[1];
      const wt = rs.map(r => r.toUpperCase().match(/(\d{1,3}(?:,\d{3})+|\d{3,6})\s*(?:LBS?|POUNDS)\b/)).find(Boolean);
      if (wt) values.Weight = Number(wt[1].replace(/,/g, '')).toLocaleString('en-US') + ' lb';
    }
    return { values, sure, found: Object.keys(values).length, rows: rs };
  }

  root.Receipt = { rows, parse };
})(typeof window !== 'undefined' ? window : globalThis);
