// index_debug.js
const fs = require('fs');
const path = require('path');
const swe = require('swisseph');

const EPHE_DIR = path.join(__dirname, 'ephe');
console.log('EPHE_DIR =', EPHE_DIR);

// 1) list ephe folder contents
try {
  const files = fs.readdirSync(EPHE_DIR);
  console.log('ephe folder files (count):', files.length);
  const sample = files.slice(0, 40);
  console.log('sample files:', sample);
} catch (e) {
  console.error('ERROR reading ephe folder:', e.message || e);
}

// 2) set ephe path (explicit)
try {
  swe.swe_set_ephe_path(EPHE_DIR);
  console.log('swe_set_ephe_path -> OK');
} catch (e) {
  console.warn('swe_set_ephe_path -> ERROR:', e.message || e);
}

// 3) try to set sidereal (best-effort)
try {
  // try different common signatures, ignore errors
  try { swe.swe_set_sid_mode(swe.SIDM_LAHIRI, 0, 0); console.log('swe_set_sid_mode(mode,0,0) -> OK'); }
  catch(e1) {
    try { swe.swe_set_sid_mode(swe.SIDM_LAHIRI, 0); console.log('swe_set_sid_mode(mode,0) -> OK'); }
    catch(e2) {
      try { swe.swe_set_sid_mode(swe.SIDM_LAHIRI); console.log('swe_set_sid_mode(mode) -> OK'); }
      catch(e3) { console.warn('swe_set_sid_mode failed (all attempts).'); }
    }
  }
} catch(e){ console.warn('sidereal attempt error:', e.message || e); }

// 4) show functions introspection
console.log('swe.swe_calc_ut typeof:', typeof swe.swe_calc_ut, 'arity:', (swe.swe_calc_ut && swe.swe_calc_ut.length));
console.log('swe.swe_get_ayanamsa_ut exists?', typeof swe.swe_get_ayanamsa_ut);

// 5) helper to attempt multiple calc styles and return raw results
function tryCalcSync(jd, pid, flags) {
  try {
    const res = swe.swe_calc_ut(jd, pid, flags);
    return { ok: true, method: 'sync', res };
  } catch (e) {
    return { ok: false, method: 'sync', error: String(e) };
  }
}

function tryCalcNoFlags(jd, pid) {
  try {
    const res = swe.swe_calc_ut(jd, pid);
    return { ok: true, method: 'sync_noFlags', res };
  } catch (e) {
    return { ok: false, method: 'sync_noFlags', error: String(e) };
  }
}

function tryCalcCallback(jd, pid, flags, timeoutMs=800) {
  return new Promise((resolve) => {
    let done = false;
    try {
      // attempt to call with callback style if supported
      const maybe = swe.swe_calc_ut(jd, pid, flags, (res) => {
        done = true;
        resolve({ ok: true, method: 'callback', res });
      });
      // If callback isn't supported, the call above likely threw or returned undefined;
      // we fallback to timeout and return not-supported after timeout.
    } catch (e) {
      return resolve({ ok: false, method: 'callback', error: String(e) });
    }
    // fallback: if callback wasn't invoked in time, return not-invoked
    setTimeout(() => {
      if (!done) resolve({ ok: false, method: 'callback', error: 'callback-not-invoked/timeout' });
    }, timeoutMs);
  });
}

// 6) pick a sample JD (from testing)
const testJD = swe.swe_julday(1983,4,10, 2 + 45/60, swe.SE_GREG_CAL); // UTC-like
console.log('Test JD:', testJD);

// 7) flags to try
const flags_all = (swe.SEFLG_SWIEPH || 0) | (swe.SEFLG_SPEED || 0) | (swe.SEFLG_SIDEREAL || 0);
const flags_sw = (swe.SEFLG_SWIEPH || 0);
console.log('flags_all:', flags_all, 'flags_sw:', flags_sw);

// 8) planets mapping
const PLANETS = [
  { name: 'Sun', id: swe.SE_SUN },
  { name: 'Moon', id: swe.SE_MOON },
  { name: 'Mercury', id: swe.SE_MERCURY },
  { name: 'Venus', id: swe.SE_VENUS },
  { name: 'Mars', id: swe.SE_MARS },
  { name: 'Jupiter', id: swe.SE_JUPITER },
  { name: 'Saturn', id: swe.SE_SATURN },
  { name: 'Rahu', id: swe.SE_TRUE_NODE },
  { name: 'Ketu', id: swe.SE_TRUE_NODE }
];

(async () => {
  console.log('--- probing planets ---');
  const report = {};
  for (const p of PLANETS) {
    console.log(`Probing ${p.name} (id ${p.id})`);
    const out = { attempts: [] };

    // 1) try sync with flags_all
    const a1 = tryCalcSync(testJD, p.id, flags_all);
    out.attempts.push(a1);
    console.log('  sync(flags_all) ->', summarize(a1));

    // 2) try sync with only SEFLG_SWIEPH
    const a2 = tryCalcSync(testJD, p.id, flags_sw);
    out.attempts.push(a2);
    console.log('  sync(flags_sw) ->', summarize(a2));

    // 3) try sync no flags
    const a3 = tryCalcNoFlags(testJD, p.id);
    out.attempts.push(a3);
    console.log('  sync(noFlags) ->', summarize(a3));

    // 4) try callback style
    const a4 = await tryCalcCallback(testJD, p.id, flags_all);
    out.attempts.push(a4);
    console.log('  callback(flags_all) ->', summarize(a4));

    report[p.name] = out;
  }

  // 9) ayanamsa checks
  try {
    const ay_u = (swe.swe_get_ayanamsa_ut && swe.swe_get_ayanamsa_ut(testJD)) || null;
    const ay = (swe.swe_get_ayanamsa && swe.swe_get_ayanamsa(testJD)) || ay_u;
    console.log('ayanamsa (swe_get_ayanamsa_ut or swe_get_ayanamsa):', ay);
  } catch(e) {
    console.warn('ayanamsa call error:', e.message || e);
  }

  // 10) show compact results and guidance
  console.log('\n=== RAW REPORT SUMMARY ===');
  console.log(JSON.stringify(report, null, 2));

  // 11) try to extract first available longitude per planet
  const extracted = {};
  for (const name of Object.keys(report)) {
    const attempts = report[name].attempts;
    let lon = null;
    let chosen = null;
    for (const a of attempts) {
      if (!a.ok) continue;
      const r = a.res;
      // try many shapes
      if (Array.isArray(r) && typeof r[0] === 'number') { lon = r[0]; chosen = a.method; break; }
      if (r && typeof r.longitude === 'number') { lon = r.longitude; chosen = a.method; break; }
      if (r && r.xx && Array.isArray(r.xx) && typeof r.xx[0] === 'number') { lon = r.xx[0]; chosen = a.method; break; }
      if (typeof r === 'object' && r !== null && Object.keys(r).length>0) {
        // inspect keys for possible numeric 0
        if (typeof r[0] === 'number') { lon = r[0]; chosen = a.method; break; }
      }
    }
    extracted[name] = { longitude: lon, method: chosen };
  }

  console.log('\n=== EXTRACTED LONGITUDES (first found) ===');
  console.log(JSON.stringify(extracted, null, 2));

  // 12) final instructions based on findings
  console.log('\n=== NEXT STEPS ===');
  console.log('1) If all attempts show errors like "no ephemeris file", ensure ephe folder contains sepl_*.se1, semo_*.se1, seas_*.se1 etc and no nested folders.');
  console.log('2) If "callback" returned data but sync did not, we will switch to callback-style swe_calc_ut in your main index.js.');
  console.log('3) Paste the JSON from "RAW REPORT SUMMARY" here and I will produce the exact final fixed index.js for your environment.');

  process.exit(0);
})();

function summarize(attempt) {
  if (!attempt) return 'noAttempt';
  if (!attempt.ok) return `ERR(${attempt.method}): ${attempt.error}`;
  const r = attempt.res;
  let short;
  try {
    if (Array.isArray(r)) short = `Array(len=${r.length}) first=${r[0]}`;
    else if (r && r.xx) short = `obj.xx(len=${r.xx.length}) first=${r.xx[0]}`;
    else if (r && typeof r.longitude !== 'undefined') short = `obj.longitude=${r.longitude}`;
    else short = `raw=${JSON.stringify(r).slice(0,120)}`;
  } catch(e){
    short = 'could-not-summarize';
  }
  return `${attempt.method} -> ${short}`;
}
