import { Circle, Line, Txt, makeScene2D } from "@motion-canvas/2d";
import { createSignal, linear, useScene } from "@motion-canvas/core";
import { calculateProjectile, projectileAtTime } from "./math.js";

function format(value) {
  const magnitude = Math.abs(value);
  if (magnitude >= 10000) return `${(value / 1000).toFixed(magnitude >= 100000 ? 0 : 1)}k`;
  if (magnitude > 0 && magnitude < 0.01) return value.toExponential(1);
  return value.toFixed(magnitude >= 100 ? 0 : 1);
}

export default makeScene2D(function* (view) {
  const variables = useScene().variables;
  const speed = variables.get("speed", 20)();
  const angle = variables.get("angle", 45)();
  const height = variables.get("height", 0)();
  const gravity = variables.get("gravity", 9.81)();
  const maxDuration = variables.get("maxDuration", 15)();
  const { vx, vy, flightTime, range, maxHeight, pathLength } = calculateProjectile({ speed, angle, height, gravity });
  const progress = createSignal(0);
  const parameters = { vx, vy, initialHeight: height, gravity };
  const state = () => projectileAtTime(parameters, progress() * flightTime);
  const samples = Array.from({ length: 101 }, (_, index) => projectileAtTime(parameters, index / 100 * flightTime));
  const left = -440;
  const ground = 145;
  const scaleX = 375 / Math.max(range, 1e-12);
  const scaleY = 285 / Math.max(maxHeight, 1e-12);
  const position = (sample) => [left + sample.horizontalDistance * scaleX, ground - sample.height * scaleY];
  const velocityTip = () => {
    const [x, y] = position(state());
    const dx = vx * scaleX;
    const dy = -state().verticalVelocity * scaleY;
    const magnitude = Math.hypot(dx, dy);
    return magnitude ? [x + 30 * dx / magnitude, y + 30 * dy / magnitude] : [x, y];
  };
  const graphLeft = 30;
  const graphWidth = 410;
  const graphHeight = 55;
  const graphPoints = (key, maximum, top) => {
    const fraction = progress();
    const last = Math.min(100, Math.floor(fraction * 100));
    const point = (sample, x) => [graphLeft + graphWidth * x, top + graphHeight * (1 - sample[key] / maximum)];
    return [...samples.slice(0, last + 1).map((sample, index) => point(sample, index / 100)), point(state(), fraction)];
  };
  const graph = (top, maximum, series) => {
    view.add(new Line({ points: [[graphLeft, top], [graphLeft, top + graphHeight], [graphLeft + graphWidth, top + graphHeight]], stroke: "#aaa3aa", lineWidth: 2 }));
    for (const [key, color] of series) {
      view.add(new Line({ points: () => graphPoints(key, maximum, top), stroke: color, lineWidth: 3 }));
    }
    view.add(new Txt({ text: "0", x: graphLeft, y: top + graphHeight + 10, offsetX: -1, fill: "#c4c0c3", fontSize: 14, fontFamily: "monospace" }));
    view.add(new Txt({ text: `${format(flightTime)} s`, x: graphLeft + graphWidth, y: top + graphHeight + 10, offsetX: 1, fill: "#c4c0c3", fontSize: 14, fontFamily: "monospace" }));
  };

  view.add(new Txt({ text: "PROJECTILE MOTION", x: -440, y: -235, offsetX: -1, fill: "#eeeeec", fontSize: 24, fontFamily: "monospace" }));
  view.add(new Txt({ text: () => `t: ${format(progress() * flightTime)} / ${format(flightTime)} s`, x: -440, y: -200, offsetX: -1, fill: "#c4c0c3", fontSize: 19, fontFamily: "monospace" }));
  view.add(new Line({ points: [[left, ground], [-50, ground]], stroke: "#aaa3aa", lineWidth: 2 }));
  view.add(new Line({ points: samples.map(position), stroke: "#8ae234", lineWidth: 2, lineDash: [8, 8] }));
  view.add(new Circle({ size: 15, fill: "#f6a34a", position: () => position(state()) }));
  view.add(new Line({ points: () => [position(state()), velocityTip()], stroke: "#62b5f6", lineWidth: 3, endArrow: true, arrowSize: 8, opacity: () => state().speed > 0 ? 1 : 0 }));
  view.add(new Line({ points: () => { const [x, y] = position(state()); return [[x + 15, y], [x + 15, y + 26]]; }, stroke: "#f6a34a", lineWidth: 3, endArrow: true, arrowSize: 8 }));
  view.add(new Txt({ text: "blue: velocity   orange: gravity", x: left, y: 190, offsetX: -1, fill: "#c4c0c3", fontSize: 16, fontFamily: "monospace" }));
  view.add(new Txt({ text: "trajectory axes scaled independently", x: left, y: 215, offsetX: -1, fill: "#c4c0c3", fontSize: 16, fontFamily: "monospace" }));

  view.add(new Txt({ text: () => `HEIGHT (m)  ${format(state().height)} / ${format(maxHeight)}`, x: graphLeft, y: -175, offsetX: -1, fill: "#eeeeec", fontSize: 18, fontFamily: "monospace" }));
  graph(-155, Math.max(maxHeight, 1e-12), [["height", "#8ae234"]]);
  view.add(new Txt({ text: () => `DISTANCE (m)  X ${format(state().horizontalDistance)}  PATH ${format(state().pathLength)}`, x: graphLeft, y: -45, offsetX: -1, fill: "#eeeeec", fontSize: 18, fontFamily: "monospace" }));
  graph(-25, Math.max(pathLength, range, 1e-12), [["horizontalDistance", "#8ae234"], ["pathLength", "#f6a34a"]]);
  view.add(new Txt({ text: () => `SPEED (m/s)  ${format(state().speed)}`, x: graphLeft, y: 85, offsetX: -1, fill: "#eeeeec", fontSize: 18, fontFamily: "monospace" }));
  const maxSpeed = Math.max(speed, Math.hypot(vx, vy - gravity * flightTime), 1e-12);
  graph(105, maxSpeed, [["speed", "#62b5f6"]]);
  view.add(new Txt({ text: "distance: green X / orange path", x: graphLeft, y: 215, offsetX: -1, fill: "#c4c0c3", fontSize: 16, fontFamily: "monospace" }));
  yield* progress(1, Math.min(Math.max(flightTime, 0.05), maxDuration), linear);
});
