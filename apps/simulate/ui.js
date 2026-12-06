import "./player.js";
import "../../simulations/audio/ui.js";
import "../../simulations/finance/account-ui.js";
import "../../simulations/finance/profile-ui.js";
import { SIMULATIONS } from "./registry.js";
import { appendFinanceChart } from "../../simulations/finance/ui.js";

export function appendSimulation(output, type, values, options, definition) {
  const simulation = Object.hasOwn(SIMULATIONS, type) ? SIMULATIONS[type] : null;
  if (!simulation) throw new Error(`Unsupported simulation type: ${type}`);
  const container = document.createElement("section");
  container.className = "simulation-output";
  container.setAttribute("aria-label", `${simulation.label} simulation`);

  if (simulation.renderer === "audio" || simulation.renderer === "account" || simulation.renderer === "profile") {
    const profile = document.createElement(simulation.renderer === "audio" ? "audio-profile" : simulation.renderer === "account" ? "account-profile" : "finance-profile");
    profile.setAttribute("accept", JSON.stringify(definition.parameters.find((parameter) => parameter.type === "file").accept));
    profile.setAttribute("output", options.output);
    profile.setAttribute("size", options.size);
    if (simulation.renderer !== "audio") profile.setAttribute("values", JSON.stringify(values));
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
    if (simulation.renderer === "finance") {
      appendFinanceChart(container, simulation, values, options);
      output.append(container);
      return;
    }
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
