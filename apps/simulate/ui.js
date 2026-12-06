import "./player.js";
import "../../simulations/audio/ui.js";
import { SIMULATIONS } from "./registry.js";

export function appendSimulation(output, type, values, options, definition) {
  const simulation = Object.hasOwn(SIMULATIONS, type) ? SIMULATIONS[type] : null;
  if (!simulation) throw new Error(`Unsupported simulation type: ${type}`);
  const container = document.createElement("section");
  container.className = "simulation-output";
  container.setAttribute("aria-label", `${simulation.label} simulation`);

  if (simulation.renderer === "audio") {
    const profile = document.createElement("audio-profile");
    profile.setAttribute("accept", JSON.stringify(definition.parameters.find((parameter) => parameter.type === "file").accept));
    profile.setAttribute("output", options.output);
    profile.setAttribute("size", options.size);
    container.append(profile);
    output.append(container);
    return;
  }

  if (options.output !== "animation") {
    const summary = document.createElement("p");
    summary.textContent = simulation.summary(values, options);
    container.append(summary);
  }
  if (options.output !== "summary") {
    const player = document.createElement("simulation-player");
    player.className = `simulation-size-${options.size}`;
    player.setAttribute("label", simulation.label);
    player.setAttribute("variables", JSON.stringify({
      ...(simulation.variables ? simulation.variables(values) : values),
      maxDuration: options["max-duration"]
    }));
    const suffix = import.meta.env.DEV ? "?project" : "";
    player.setAttribute("src", new URL(`./${simulation.project}${suffix}`, document.baseURI).href);
    container.append(player);
  }
  output.append(container);
}
