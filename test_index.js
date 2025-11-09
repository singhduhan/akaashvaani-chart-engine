// index.js
const express = require('express');
const cors = require('cors');
const swe = require('swisseph');
const { DateTime } = require('luxon');

const app = express();
app.use(cors());
app.use(express.json());

// Set sidereal mode Lahiri
swe.swe_set_sid_mode(swe.SE_SIDM_LAHIRI, 0, 0);

// Optional ephemeris path
// swe.swe_set_ephe_path(__dirname + '/ephe');

const PLANETS = [
  { id: swe.SE_SUN, name: 'Sun' },
  { id: swe.SE_MOON, name: 'Moon' },
  { id: swe.SE_MARS, name: 'Mars' },
  { id: swe.SE_MERCURY, name: 'Mercury' },
  { id: swe.SE_JUPITER, name: 'Jupiter' },
  { id: swe.SE_VENUS, name: 'Venus' },
  { id: swe.SE_SATURN, name: 'Saturn' },
  { id: swe.SE_TRUE_NODE, name: 'Rahu' }
];

const SIGN_NAMES = [
  'Aries','Taurus','Gemini','Cancer','Leo','Virgo',
  'Libra','Scorpio','Sagittarius','Capricorn','Aquarius','Pisces'
];

function toJulDayUTC(dt) {
  return swe.swe_julday(dt.year, dt.month, dt.day, dt.hour + dt.minute/60 + dt.second/3600, swe.SE_GREG_CAL);
}

function rasiIndex(longitude) {
  return Math.floor(((longitude % 360) + 360) % 360 / 30);
}

function d9NavamsaSign(long, signIndex) {
  const pada = Math.floor(((long % 30) + 30) % 30 / (30/9));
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

function vimshottariFromBirth(moonLong, birthUTC) {
  const VIM_ORDER = ['Ketu','Venus','Sun','Moon','Mars','Rahu','Jupiter','Saturn','Mercury'];
  const VIM_YEARS = { Ketu:7, Venus:20, Sun:6, Moon:10, Mars:7, Rahu:18, Jupiter:16, Saturn:19, Mercury:17 };
  const N_LEN = 360/27;
  const nk = (((moonLong % 360) + 360) % 360) / N_LEN;
  const nkIndex = Math.floor(nk);
  const nkFrac  = nk - nkIndex;
  const lordIndex = nkIndex % 9;
  const firstLord = VIM_ORDER[lordIndex];
  const remFrac = 1 - nkFrac;
  const firstYears = remFrac * VIM_YEARS[firstLord];

  const out = [];
  let cursor = DateTime.fromJSDate(birthUTC).toUTC();
  let currentLordIndex = lordIndex;

  out.push({ lord: firstLord, start: cursor.toISO(), end: cursor.plus({ years: firstYears }).toISO(), years: firstYears });
  cursor = cursor.plus({ years: firstYears });

  for (let i = 1; i < 9; i++) {
    currentLordIndex = (currentLordIndex + 1) % 9;
    const lord = VIM_ORDER[currentLordIndex];
    const yrs = VIM_YEARS[lord];
    out.push({ lord, start: cursor.toISO(), end: cursor.plus({ years: yrs }).toISO(), years: yrs });
    cursor = cursor.plus({ years: yrs });
  }
  return out;
}

function calculatePlanetPosition(jd, pid) {
  return new Promise(resolve => {
    process.nextTick(() => {
      const result = swe.swe_calc_ut(jd, pid, swe.SEFLG_SIDEREAL);
      if (!result || !result.longitude) {
        resolve(null);
      } else {
        const lon = result.longitude;
        const sign = rasiIndex(lon);
        resolve({ longitude: lon, rasi: SIGN_NAMES[sign], d9: SIGN_NAMES[d9NavamsaSign(lon, sign)], d10: SIGN_NAMES[d10DasamsaSign(lon, sign)] });
      }
    });
  });
}

app.post('/charts', async (req, res) => {
  try {
    const { year, month, day, hour, minute, tzOffsetMinutes = 0, lat = 0, lon = 0 } = req.body;
    const local = DateTime.fromObject({ year, month, day, hour, minute }, { zone: 'utc' }).minus({ minutes: tzOffsetMinutes });
    const jd = toJulDayUTC(local);

    // Houses
    const houseRes = swe.swe_houses(jd, lat, lon, 'P');
    const asc = houseRes.ascendant;
    const mc = houseRes.mc;

    // Planet positions
    const positions = {};
    for (let p of PLANETS) {
      const pos = await calculatePlanetPosition(jd, p.id);
      if (pos) {
        positions[p.name] = pos;
      } else {
        positions[p.name] = null;
      }
    }

    const moonLong = positions['Moon'] ? positions['Moon'].longitude : swe.swe_calc_ut(jd, swe.SE_MOON, swe.SEFLG_SIDEREAL).longitude;
    const dasha = vimshottariFromBirth(moonLong, local.toJSDate());

    res.json({
      ok: true,
      system: 'Lahiri',
      requested: { year, month, day, hour, minute, tzOffsetMinutes, lat, lon },
      jd,
      ascendant: { degrees: asc, sign: SIGN_NAMES[rasiIndex(asc)] },
      mc: { degrees: mc, sign: SIGN_NAMES[rasiIndex(mc)] },
      positions,
      moonNakshatra: { index: Math.floor(moonLong / (360/27)), fraction: (moonLong % (360/27)) / (360/27) },
      vimshottari: dasha
    });
  } catch (e) {
    res.status(500).json({ ok:false, error: String(e) });
  }
});

const PORT = process.env.PORT || 8080;
app.listen(PORT, () => console.log(`Chart engine on :${PORT}`));
