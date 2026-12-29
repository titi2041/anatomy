export const MODEL = {
  cupRevPerMs: 1,
  slow: 10,
  tipMm: 0.2,
  funnelCm2: 200,
  pyraUv: 10,
  panelWp: 20,
  panelEff: 0.85,
  battV: 12,
  battAh: 7,
  loadW: 0.6,
};

export const WEATHER = [
  { id: "napos", name: "Napos", G: 850, v: 3.2, dir: 225, T: 24.5, RH: 42, p: 1018.4, rain: 0 },
  { id: "szeles", name: "Szeles", G: 420, v: 11.5, dir: 310, T: 14.2, RH: 55, p: 1004.2, rain: 0 },
  { id: "zivatar", name: "Zivataros", G: 60, v: 8, dir: 250, T: 16.8, RH: 93, p: 996.5, rain: 30 },
];

const POINTS = ["É", "ÉK", "K", "DK", "D", "DNy", "Ny", "ÉNy"];
export const compass = (deg) => POINTS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
export const hu = (value, digits = 0) => value.toFixed(digits).replace(".", ",");
export const revPerSecond = (v) => v * MODEL.cupRevPerMs;
export const tipsPerHour = (rain) => rain / MODEL.tipMm;
export const tipMl = () => (MODEL.funnelCm2 * MODEL.tipMm) / 10;
export const pyraMv = (G) => (G * MODEL.pyraUv) / 1000;
export const panelW = (G) => (MODEL.panelWp * MODEL.panelEff * G) / 1000;
export const battWh = () => MODEL.battV * MODEL.battAh;
export const reserveDays = () => battWh() / MODEL.loadW / 24;

export function valuesOf(w, tips) {
  return {
    anemo: `${hu(w.v, 1)} m/s · ${hu(revPerSecond(w.v), 1)} fordulat/s`,
    vane: `${compass(w.dir)} · ${hu(((w.dir % 360) + 360) % 360)}°`,
    shield: `${hu(w.T, 1)} °C · ${hu(w.RH)} % · ${hu(w.p, 1)} hPa`,
    temp: `${hu(w.T, 1)} °C`,
    rh: `${hu(w.RH)} %`,
    baro: `${hu(w.p, 1)} hPa`,
    rain: `${hu(tips * MODEL.tipMm, 1)} mm · ${tips} billenés`,
    funnel: `${hu(w.rain)} mm/h`,
    bucket: `${tips} × ${hu(MODEL.tipMm, 1)} mm`,
    pyra: `${hu(w.G)} W/m² · ${hu(pyraMv(w.G), 1)} mV`,
    solar: `${hu(panelW(w.G), 1)} W`,
    charge: `${panelW(w.G) >= MODEL.loadW ? "+" : "−"}${hu(Math.abs(panelW(w.G) - MODEL.loadW), 1)} W`,
    batt: `${hu(battWh())} Wh`,
  };
}
