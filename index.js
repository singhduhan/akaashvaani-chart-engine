// index.js — Akaashvaani AI Chart Engine
// --------------------------------------
// Generates D1, D9, D10 divisional charts, Ascendant, MC, Nakshatra, and Vimshottari Dasha
// Built with Node.js + Express + swisseph@0.5.17 (Lahiri Ayanamsa)

const express = require('express');
const cors = require('cors');
const swe = require('swisseph');
const { DateTime } = require('luxon');

const app = express();
app.use(cors());
app.use(express.json());

// -------------------------------
// Swiss Ephemeris Configuration
// -------------------------------
//swe.swe_set_ephe_path(__dirname + '/ephe'); // Path to ephemeris files
swe.swe_set_ephe_path(''); // use built-in path from swisseph npm package
swe.swe_set_sid_mode(swe.SE_SIDM_LAHIRI, 0, 0);
console.log('Sidereal mode -> Lahiri');

// -------------------------------
// Constants
// -------------------------------
const PLANETS = [
  swe.SE_SUN, swe.SE_MOON, swe.SE_MARS, swe.SE_MERCURY,
  swe.SE_JUPITER, swe.SE_VENUS, swe.SE_SATURN, swe.SE_TRUE_NODE
];

const SIGN_NAMES = [
  'Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo',
  'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces'
];

const VIM_ORDER = ['Ketu', 'Venus', 'Sun', 'Moon', 'Mars', 'Rahu', 'Jupiter', 'Saturn', 'Mercury'];
const VIM_YEARS = { Ketu: 7, Venus: 20, Sun: 6, Moon: 10, Mars: 7, Rahu: 18, Jupiter: 16, Saturn: 19, Mercury: 17 };

// -------------------------------
// Utility Functions
// -------------------------------
function toJulDayUTC(dt) {
  return swe.swe_julday(
    dt.year, dt.month, dt.day,
    dt.hour + dt.minute / 60 + dt.second / 3600,
    swe.SE_GREG_CAL
  );
}

function rasiIndex(longitude) {
  return Math.floor(((longitude % 360) + 360) % 360 / 30);
}

function d9NavamsaSign(long, signIndex) {
  const pada = Math.floor(((long % 30) + 30) % 30 / (30 / 9));
  const type = signIndex % 3;
  let startFrom = 0;
  if (type === 0) startFrom = signIndex;
  if (type === 1) startFrom = (signIndex + 8) % 12;
  if (type === 2) startFrom = (signIndex + 4) % 12;
  return (startFrom + pada) % 12;
}

function d10DasamsaSign(long, signIndex) {
  const part = Math.floor(((long % 30) + 30) % 30 / 3);
  const isOdd = (signIndex % 2) === 0;
  const startFrom = isOdd ? signIndex : (signIndex + 8) % 12;
  return (startFrom + part) % 12;
}

function nakshatraIndex(moonLong) {
  return Math.floor(((moonLong % 360) + 360) % 360 / (360 / 27));
}

// -------------------------------
// Vimshottari Dasha Calculation
// -------------------------------
function vimshottariFromBirth(moonLong, birthUTC) {
  const N_LEN = 360 / 27;
  const nk = (((moonLong % 360) + 360) % 360) / N_LEN;
  const nkIndex = Math.floor(nk);
  const nkFrac = nk - nkIndex;
  const lordIndex = nkIndex % 9;
  const firstLord = VIM_ORDER[lordIndex];
  const remFrac = 1 - nkFrac;
  const firstYears = remFrac * VIM_YEARS[firstLord];

  const out = [];
  let cursor = DateTime.fromJSDate(birthUTC).toUTC();
  let currentLordIndex = lordIndex;

  // Initial dasha (partial)
  out.push({
    lord: firstLord,
    start: cursor.toISO(),
    end: cursor.plus({ years: firstYears }).toISO(),
    years: firstYears
  });
  cursor = cursor.plus({ years: firstYears });

  // Remaining 8 dashas
  for (let i = 1; i < 9; i++) {
    currentLordIndex = (currentLordIndex + 1) % 9;
    const lord = VIM_ORDER[currentLordIndex];
    const yrs = VIM_YEARS[lord];
    out.push({
      lord,
      start: cursor.toISO(),
      end: cursor.plus({ years: yrs }).toISO(),
      years: yrs
    });
    cursor = cursor.plus({ years: yrs });
  }
  return out;
}

// -------------------------------
// Asynchronous wrapper for swe_calc_ut
// -------------------------------
function sweCalcAsync(jd, pid, flags) {
  return new Promise((resolve) => {
    setImmediate(() => {
      try {
        const result = swe.swe_calc_ut(jd, pid, flags);
        resolve(result);
      } catch (err) {
        resolve({ error: err.message });
      }
    });
  });
}

// -------------------------------
// Main Route: /charts
// -------------------------------
app.post('/charts', async (req, res) => {
  try {
    const { year, month, day, hour, minute, tzOffsetMinutes = 0, lat = 0, lon = 0 } = req.body;

    const utc = DateTime.fromObject({ year, month, day, hour, minute }, { zone: 'utc' })
      .minus({ minutes: tzOffsetMinutes });

    const jd = toJulDayUTC(utc);
    const flags = swe.SEFLG_SWIEPH | swe.SEFLG_SIDEREAL;

    // Houses (Ascendant + MC)
    const houseRes = swe.swe_houses(jd, lat, lon, 'P');
    const asc = houseRes.ascendant;
    const mc = houseRes.mc;

    // Planetary calculations (non-blocking)
    const positions = {};
    for (const pid of PLANETS) {
      const result = await sweCalcAsync(jd, pid, flags);
      if (result.error || !result.longitude) {
        positions[pid] = { error: result.error || 'Failed' };
        continue;
      }
      const long = result.longitude;
      const signIndex = rasiIndex(long);
      positions[getPlanetName(pid)] = {
        longitude: long,
        rasi: SIGN_NAMES[signIndex],
        d9: SIGN_NAMES[d9NavamsaSign(long, signIndex)],
        d10: SIGN_NAMES[d10DasamsaSign(long, signIndex)]
      };
    }

    // Moon Nakshatra & Dasha
    const moonLong = positions.Moon.longitude;
    const moonNakshatra = {
      index: nakshatraIndex(moonLong),
      fraction: (moonLong % (360 / 27)) / (360 / 27)
    };
    const dasha = vimshottariFromBirth(moonLong, utc.toJSDate());

    res.json({
      ok: true,
      system: 'Lahiri',
      requested: { year, month, day, hour, minute, tzOffsetMinutes, lat, lon },
      jd,
      ascendant: { degrees: asc, sign: SIGN_NAMES[rasiIndex(asc)] },
      mc: { degrees: mc, sign: SIGN_NAMES[rasiIndex(mc)] },
      positions,
      moonNakshatra,
      vimshottari: dasha
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e) });
  }
});

// -------------------------------
// Helper: Planet name mapping
// -------------------------------
function getPlanetName(pid) {
  switch (pid) {
    case swe.SE_SUN: return 'Sun';
    case swe.SE_MOON: return 'Moon';
    case swe.SE_MARS: return 'Mars';
    case swe.SE_MERCURY: return 'Mercury';
    case swe.SE_JUPITER: return 'Jupiter';
    case swe.SE_VENUS: return 'Venus';
    case swe.SE_SATURN: return 'Saturn';
    case swe.SE_TRUE_NODE: return 'Rahu';
    default: return `Planet_${pid}`;
  }
}

// -------------------------------
// Server Start
// -------------------------------
const PORT = process.env.PORT || 8080;
app.listen(PORT, () => console.log(`Chart engine on :${PORT}`));
