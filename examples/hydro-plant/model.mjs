export const PLANT = {
  head: 90,
  flow: 200,
  speed: 150,
  polePairs: 20,
  lowVoltage: 15,
  highVoltage: 400,
  powerFactor: 0.9,
  generator: 0.985,
  transformer: 0.995,
  lossAtRated: 2.4,
  inlet: 7.6,
  outlet: 6,
};
const G0 = 9.81;
const CURVE = [[0.3, 0.76], [0.4, 0.82], [0.55, 0.885], [0.7, 0.922], [0.85, 0.94], [1, 0.935], [1.1, 0.918], [1.2, 0.892]];
export function turbineEfficiency(share) {
  const x = Math.min(1.2, Math.max(0.3, share));
  const at = CURVE.findIndex(([s]) => s >= x);
  if (at <= 0) return CURVE[0][1];
  const [a, ea] = CURVE[at - 1];
  const [b, eb] = CURVE[at];
  return ea + ((eb - ea) * (x - a)) / (b - a);
}
export function operate(share) {
  const flow = PLANT.flow * share;
  const net = PLANT.head - PLANT.lossAtRated * share * share;
  const turbine = turbineEfficiency(share);
  const shaft = (1000 * G0 * flow * net * turbine) / 1e6;
  const terminal = shaft * PLANT.generator;
  const grid = terminal * PLANT.transformer;
  const apparent = grid / PLANT.powerFactor;
  return {
    share,
    flow,
    net,
    turbine,
    shaft,
    terminal,
    grid,
    vane: 6 + 24 * share,
    lowAmps: (terminal / PLANT.powerFactor / (Math.sqrt(3) * PLANT.lowVoltage)) * 1000,
    highAmps: (apparent / (Math.sqrt(3) * PLANT.highVoltage)) * 1000,
    pipeSpeed: flow / ((Math.PI / 4) * PLANT.outlet ** 2),
  };
}
