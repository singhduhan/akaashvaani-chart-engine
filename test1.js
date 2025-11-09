const swe = require("swisseph");
const path = require("path");

swe.swe_set_ephe_path(path.join(__dirname, "ephe"));
swe.swe_set_sid_mode();  // ✅ no arguments

const jd = swe.swe_julday(1983, 4, 10, 2 + 45/60, swe.SE_GREG_CAL);

swe.swe_calc_ut(jd, swe.SE_SUN, swe.SEFLG_SWIEPH | swe.SEFLG_SIDEREAL, (res) => {
    if(res.error) console.error(res.error);
    else console.log("Sun:", res.longitude);
});
