const swe = require("swisseph");
const path = require("path");

// 1️⃣ Set ephemeris path
const ephePath = path.join(__dirname, "ephe");
swe.swe_set_ephe_path(ephePath);
console.log("Using ephemeris path:", ephePath);

// 2️⃣ Set sidereal mode (Lahiri)
swe.swe_set_sid_mode(swe.SE_SIDM_LAHIRI);
console.log("Sidereal mode set to Lahiri");

// 3️⃣ Birth details example: 10 April 1983, 02:45 AM
const year = 1983, month = 4, day = 10, hour = 2 + 45 / 60.0;

// 4️⃣ Convert to Julian Day
const jd = swe.swe_julday(year, month, day, hour, swe.SE_GREG_CAL);
console.log("Julian Day:", jd);

// 5️⃣ Planets list
const PLANETS = [
  { name: "Sun", id: swe.SE_SUN },
  { name: "Moon", id: swe.SE_MOON },
  { name: "Mars", id: swe.SE_MARS },
  { name: "Mercury", id: swe.SE_MERCURY },
  { name: "Jupiter", id: swe.SE_JUPITER },
  { name: "Venus", id: swe.SE_VENUS },
  { name: "Saturn", id: swe.SE_SATURN },
  { name: "Rahu", id: swe.SE_TRUE_NODE },
  { name: "Ketu", id: swe.SE_TRUE_NODE } // Ketu = 180° opposite Rahu
];

// 6️⃣ Function to calculate planet positions with Promises
function calcPlanet(jd, planetId, isKetu = false) {
  return new Promise((resolve) => {
    swe.swe_calc_ut(jd, planetId, swe.SEFLG_SWIEPH | swe.SEFLG_SIDEREAL, (res) => {
      if (res.error) {
        console.error(`❌ Error calculating planet ${planetId}:`, res.error);
        resolve(null);
      } else {
        let lon = res.longitude; // swisseph v0.5.17 returns `longitude`
        if (isKetu) lon = (lon + 180) % 360;
        resolve(lon.toFixed(6));
      }
    });
  });
}

// 7️⃣ Calculate all planets
async function calculateAllPlanets(jd) {
  const results = {};
  for (const p of PLANETS) {
    const lon = await calcPlanet(jd, p.id, p.name === "Ketu");
    if (lon !== null) {
      results[p.name] = lon;
    }
  }
  return results;
}

// 8️⃣ Run test
(async () => {
  const planets = await calculateAllPlanets(jd);
  console.log("✅ D1 Chart (Planet Longitudes in °):");
  console.table(planets);

  // Compute Ayanamsa
  const ayanamsa = swe.swe_get_ayanamsa_ut(jd);
  console.log("Ayanamsa:", ayanamsa.toFixed(6));
})();
