import { calculateProjectile, projectileAtTime } from "../../simulations/physics/math.js";
import { sortTrace } from "../../simulations/computation/sort.js";

function sorting(label, algorithm) {
  return {
    label,
    project: "simulations/computation/sorting.js",
    parameters: { values: "number-list" },
    description: `${label} sorts integers in ascending order.`,
    calculate: ({ values }) => sortTrace(algorithm, values),
    variables: (values) => ({ ...values, algorithm }),
    summary(values, options) {
      const { sorted, comparisons, swaps } = this.calculate(values);
      return `${label}: ${values.values.join(", ")}\nSorted: ${sorted.join(", ")}\nComparisons: ${comparisons} | Swaps: ${swaps}\nPlayback cap: ${options["max-duration"]} seconds.`;
    }
  };
}

export const SIMULATIONS = {
  projectile: {
    label: "Projectile",
    project: "simulations/physics/projectile.js",
    parameters: { speed: "number", angle: "number", height: "number", gravity: "number" },
    description: "Projectile motion assumes level ground and no air resistance.",
    calculate: calculateProjectile,
    summary(values, options) {
      const { vx, vy, range, pathLength, flightTime, maxHeight } = this.calculate(values);
      const impact = projectileAtTime({ vx, vy, initialHeight: values.height, gravity: values.gravity }, flightTime);
      return `Projectile: speed ${values.speed} m/s, angle ${values.angle} degrees, height ${values.height} m, gravity ${values.gravity} m/s²\nHorizontal distance: ${range.toFixed(2)} m | Path length: ${pathLength.toFixed(2)} m\nFlight time: ${flightTime.toFixed(2)} s | Maximum height: ${maxHeight.toFixed(2)} m | Impact speed: ${impact.speed.toFixed(2)} m/s\nLevel ground; no air resistance. Playback cap: ${options["max-duration"]} seconds.`;
    }
  },
  "audio-profile": {
    label: "Audio profile",
    renderer: "audio",
    parameters: { audio: "file" },
    fileExtensions: { audio: [".wav", ".mp3"] },
    description: "Analyzes a local audio file without playing it; the app does not upload the file."
  },
  bubble: sorting("Bubble sort", "bubble"),
  insertion: sorting("Insertion sort", "insertion"),
  selection: sorting("Selection sort", "selection")
};
