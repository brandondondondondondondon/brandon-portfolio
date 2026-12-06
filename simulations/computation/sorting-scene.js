import { Line, Rect, Txt, makeScene2D } from "@motion-canvas/2d";
import { createSignal, linear, useScene } from "@motion-canvas/core";
import { sortTrace } from "./sort.js";

export default makeScene2D(function* (view) {
  const variables = useScene().variables;
  const algorithm = variables.get("algorithm", "bubble")();
  const values = variables.get("values", [5, 2, 4, 1])();
  const maxDuration = variables.get("maxDuration", 15)();
  const { steps } = sortTrace(algorithm, values);
  const progress = createSignal(0);
  const step = () => steps[Math.min(Math.floor(progress()), steps.length - 1)];
  const ground = 160;
  const spacing = 800 / values.length;
  const width = Math.min(60, spacing * 0.7);
  const scale = 280 / Math.max(...values, 1);
  const barHeight = (index) => Math.max(4, step().values[index] * scale);

  view.add(new Txt({ text: `${algorithm.toUpperCase()} SORT`, x: -430, y: -235, offsetX: -1, fill: "#eeeeec", fontSize: 24, fontFamily: "monospace" }));
  view.add(new Txt({ text: () => `Comparisons: ${step().comparisons}   Swaps: ${step().swaps}`, x: -430, y: -195, offsetX: -1, fill: "#c4c0c3", fontSize: 20, fontFamily: "monospace" }));
  view.add(new Line({ points: [[-440, ground], [440, ground]], stroke: "#aaa3aa", lineWidth: 3 }));
  for (let index = 0; index < values.length; index++) {
    const x = -400 + spacing * (index + 0.5);
    view.add(new Rect({
      x,
      y: () => ground - barHeight(index) / 2,
      width,
      height: () => barHeight(index),
      fill: () => step().active.includes(index) ? "#f6a34a" : "#8ae234"
    }));
    view.add(new Txt({ text: () => String(step().values[index]), x, y: ground + 30, fill: "#eeeeec", fontSize: 20, fontFamily: "monospace" }));
  }
  yield* progress(steps.length - 1, Math.min(Math.max(steps.length * 0.25, 0.5), maxDuration), linear);
});
