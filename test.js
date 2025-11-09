const swe = require('swisseph');

// === CONFIG ===
const year = 1983, month = 4, day = 10;
const hour = 2, min = 45;
const lat = 28.7, lon = 77.3; // Delhi example

// === Helper: wrap swe_calc_ut in async style ===
function calcPlanet(jd, planet) {
  return new Promise((resolve) => {
    setImmediate(() => {
      const res = swe.swe_calc_ut(jd, planet, swe.SEFLG_SIDEREAL);
      if (res.error) {
        resolve(null);
      } else {
        resolve(res);
      }
    });
  });
}

// === Division helpers ===
function getSign(degree) {
  const signs = [
    "Aries","Taurus","Gemini","Cancer","Leo","Virgo",
    "Libra","Scorpio","Sagittarius","Capricorn","Aquarius","Pisces"
  ];
  const index = Math.floor(degree / 30);
  return { sign: signs[index], degree: degree % 30 };
}

function getNavamsaSign(degree) {
  const signIndex = Math.floor(degree / 30);
  const navamsaIndex = Math.floor((degree % 30) / 3);
  return (signIndex * 9 + navamsaIndex) % 12;
}

function getDasamsaSign(degree) {
  const signIndex = Math.floor(degree / 30);
  const dasamsaIndex = Math.floor((degree % 30) / 3);
  return (signIndex * 10 + dasamsaIndex) % 12;
}

const signs = [
  "Aries","Taurus","Gemini","Cancer","Leo","Virgo",
  "Libra","Scorpio","Sagittarius","Capricorn","Aquarius","Pisces"
];

// === MAIN ===
(async function main() {
  // set sidereal Lahiri
  swe.swe_set_sid_mode(swe.SE_SIDM_LAHIRI, 0, 0);
  console.log("Sidereal mode set to Lahiri successfully!");

  // calc julian day
  const jdRes = swe.swe_julday(year, month, day, hour + min / 60, swe.SE_GREG_CAL);
  console.log("Julian Day (UT):", jdRes);

  // Houses (for Asc & MC)
  const houseRes = swe.swe_houses(jdRes, lat, lon, 'P');
  const asc = getSign(houseRes.ascendant);
  const mc = getSign(houseRes.mc);
  console.log("\nAscendant (Lagna):", houseRes.ascendant, asc);
  console.log("MC (10th cusp):", houseRes.mc, mc);

  // Planet list
  const planets = [
    { name: "Sun", id: swe.SE_SUN },
    { name: "Moon", id: swe.SE_MOON },
    { name: "Mars", id: swe.SE_MARS },
    { name: "Mercury", id: swe.SE_MERCURY },
    { name: "Jupiter", id: swe.SE_JUPITER },
    { name: "Venus", id: swe.SE_VENUS },
    { name: "Saturn", id: swe.SE_SATURN },
    { name: "Rahu", id: swe.SE_TRUE_NODE },
  ];

  const d1 = {};
  const d9 = {};
  const d10 = {};

  for (let p of planets) {
    const res = await calcPlanet(jdRes, p.id);
    if (!res) {
      d1[p.name] = "Calculation failed";
      continue;
    }
    const signPos = getSign(res.longitude);
    d1[p.name] = `${signPos.sign} ${signPos.degree.toFixed(2)}°`;

    const navSign = getNavamsaSign(res.longitude);
    d9[p.name] = signs[navSign];

    const dasSign = getDasamsaSign(res.longitude);
    d10[p.name] = signs[dasSign];
  }

  // Ketu (opposite Rahu)
  if (d1["Rahu"] && d1["Rahu"] !== "Calculation failed") {
    const rahuDeg = (await calcPlanet(jdRes, swe.SE_TRUE_NODE)).longitude;
    const ketuDeg = (rahuDeg + 180) % 360;
    const ketuPos = getSign(ketuDeg);

    d1["Ketu"] = `${ketuPos.sign} ${ketuPos.degree.toFixed(2)}°`;
    d9["Ketu"] = signs[getNavamsaSign(ketuDeg)];
    d10["Ketu"] = signs[getDasamsaSign(ketuDeg)];
  }

  // === Print Results ===
  console.log("\nD1 (Rāśi) Chart (sidereal Lahiri):");
  console.log(d1);

  console.log("\nD9 (Navamsa) Chart:");
  console.log(d9);

  console.log("\nD10 (Dasamsa) Chart:");
  console.log(d10);

})();
