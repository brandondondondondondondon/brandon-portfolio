import { SIMULATIONS } from "./registry.js";

export const OUTPUT_OPTIONS = {
  output: { choices: ["both", "animation", "summary"], default: "both" },
  size: { choices: ["small", "medium", "large"], default: "medium" },
  "max-duration": { min: 1, max: 60, default: 15 }
};

/**
 * Returns the allowed file choices for a parameter from the simulation definition.
 * Defaults to ["ask"] if no specific choices are defined.
 * Always includes "ask" to allow file picker access.
 * @param {Object} simulation - Simulation definition
 * @param {Object} parameter - Parameter definition with name property
 * @returns {string[]} List of allowed file choices
 */
export function fileChoices(simulation, parameter) {
  return SIMULATIONS[simulation.type].fileChoices?.[parameter.name] ?? ["ask"];
}

/**
 * Validates a single file choice against allowed options.
 * Provides helpful error messages that list available bundled samples.
 * @param {Object} simulation - Simulation definition
 * @param {Object} parameter - Parameter definition
 * @param {string} value - File choice to validate
 * @param {string} flag - Flag name for error messages (e.g., "--file")
 * @throws {Error} If value is not in allowed choices
 */
function validateFileChoice(simulation, parameter, value, flag) {
  const choices = fileChoices(simulation, parameter);
  if (!choices.includes(value)) {
    throw new Error(choices.length === 1
      ? `${flag} must be ask to choose a file`
      : `${flag} must be ask or one of: ${choices.filter((choice) => choice !== "ask").join(", ")}`);
  }
}

/**
 * Parses and validates all simulation parameters from command-line flags.
 * Handles multiple --file arguments by collecting them into arrays.
 * Validates numeric ranges, choice constraints, and file selections.
 * Returns parsed values and output options ready for simulation.
 * @param {Object} simulation - Simulation definition from registry
 * @param {string[]} flags - Parsed command-line flags (["--param", "value", ...])
 * @returns {Object} {values: {...}, options: {...}} with validated parameters
 * @throws {Error} If any parameter validation fails
 */
export function simulationParameters(simulation, flags) {
  const definition = Object.hasOwn(SIMULATIONS, simulation?.type) ? SIMULATIONS[simulation.type] : null;
  const expected = definition?.parameters;
  if (!definition || !simulation.defaults || !Array.isArray(simulation.parameters) ||
      simulation.parameters.length !== Object.keys(expected).length) {
    throw new Error("Unsupported or invalid simulation definition");
  }
  const names = new Set();
  const shorts = new Set();
  for (const parameter of simulation.parameters) {
    const type = parameter?.type ?? "number";
    if (!parameter || !Object.hasOwn(expected, parameter.name) || expected[parameter.name] !== type || names.has(parameter.name) ||
        typeof parameter.short !== "string" || !/^[a-z]$/.test(parameter.short) || shorts.has(parameter.short) ||
        typeof parameter.description !== "string" || typeof parameter.unit !== "string" ||
        (type === "file"
          ? !Array.isArray(parameter.accept) || parameter.accept.length === 0 ||
            !Array.isArray(definition.fileExtensions?.[parameter.name]) ||
            parameter.accept.some((extension) => !definition.fileExtensions[parameter.name].includes(extension))
          : type === "choice"
          ? !Array.isArray(parameter.choices) || parameter.choices.length === 0 ||
            new Set(parameter.choices).size !== parameter.choices.length ||
            !Array.isArray(definition.parameterChoices?.[parameter.name]) ||
            parameter.choices.some((choice) => typeof choice !== "string" || !definition.parameterChoices[parameter.name].includes(choice))
          : type === "text"
          ? false
          : !Number.isFinite(parameter.min) || !Number.isFinite(parameter.max) || parameter.min > parameter.max) ||
        (type === "number-list" && (!Number.isInteger(parameter.minItems) || !Number.isInteger(parameter.maxItems) ||
          parameter.minItems < 1 || parameter.maxItems < parameter.minItems))) {
      throw new Error("Invalid simulation parameters");
    }
    names.add(parameter.name);
    shorts.add(parameter.short);
  }
  const values = { ...simulation.defaults };
  const options = Object.fromEntries(Object.entries(OUTPUT_OPTIONS).map(([name, option]) => [name, option.default]));
  const seen = new Set();
  for (let index = 0; index < flags.length; index++) {
    const [flag, ...attached] = flags[index].split("=");
    const parameter = simulation.parameters.find((item) => flag === `--${item.name}` || flag === `-${item.short}`);
    const optionName = flag.startsWith("--") ? flag.slice(2) : "";
    const option = Object.hasOwn(OUTPUT_OPTIONS, optionName) ? OUTPUT_OPTIONS[optionName] : null;
    if ((!parameter && !option) || attached.length > 1) throw new Error(`Unknown option: ${flags[index]}`);
    const name = parameter?.name ?? optionName;
    if (parameter?.type !== "file" && seen.has(name)) throw new Error(`Duplicate option: ${flag}`);
    seen.add(name);
    const raw = attached.length ? attached[0] : flags[++index];
    if (option) {
      if (option.choices) {
        if (!option.choices.includes(raw)) throw new Error(`${flag} must be one of: ${option.choices.join(", ")}`);
        options[name] = raw;
      } else {
        const duration = Number(raw);
        if (raw === undefined || raw.trim() === "" || !Number.isFinite(duration) || duration < option.min || duration > option.max) {
          throw new Error(`${flag} must be between ${option.min} and ${option.max} seconds`);
        }
        options[name] = duration;
      }
    } else if (parameter.type === "file") {
      validateFileChoice(simulation, parameter, raw, flag);
      if (Array.isArray(values[name])) {
        values[name].push(raw);
      } else if (values[name] && values[name] !== "ask") {
        values[name] = [values[name], raw];
      } else {
        values[name] = raw;
      }
    } else if (parameter.type === "choice") {
      if (!parameter.choices.includes(raw)) throw new Error(`${flag} must be one of: ${parameter.choices.join(", ")}`);
      values[name] = raw;
    } else if (parameter.type === "text") {
      if (raw === undefined || raw.trim() === "") throw new Error(`${flag} requires a value`);
      values[name] = raw;
    } else if (parameter.type === "number-list") {
      if (raw === undefined || raw.split(",").some((item) => item.trim() === "" || !Number.isFinite(Number(item)))) {
        throw new Error(`${flag} requires a comma-separated list of integers`);
      }
      values[name] = raw.split(",").map(Number);
    } else {
      if (raw === undefined || raw.trim() === "" || !Number.isFinite(Number(raw))) throw new Error(`${flag} requires a numeric value`);
      values[name] = Number(raw);
    }
  }
  for (const parameter of simulation.parameters) {
    const value = values[parameter.name];
    if (parameter.type === "file") {
      const filesToValidate = Array.isArray(value) ? value : [value];
      for (const file of filesToValidate) {
        validateFileChoice(simulation, parameter, file, `--${parameter.name}`);
      }
    } else if (parameter.type === "choice") {
      if (!parameter.choices.includes(value)) throw new Error(`--${parameter.name} must be one of: ${parameter.choices.join(", ")}`);
    } else if (parameter.type === "text") {
      if (typeof value !== "string" || value.trim() === "") throw new Error(`--${parameter.name} requires a value`);
    } else if (parameter.type === "number-list") {
      if (!Array.isArray(value) || value.length < parameter.minItems || value.length > parameter.maxItems ||
          value.some((item) => !Number.isInteger(item) || item < parameter.min || item > parameter.max)) {
        throw new Error(`--${parameter.name} must contain ${parameter.minItems} to ${parameter.maxItems} integers between ${parameter.min} and ${parameter.max}`);
      }
    } else if (!Number.isFinite(value) || value < parameter.min || value > parameter.max) {
      throw new Error(`--${parameter.name} must be between ${parameter.min} and ${parameter.max} ${parameter.unit}`);
    }
  }
  if (typeof definition.calculate === "function") definition.calculate(values);
  else if (definition.renderer !== "audio") throw new Error("Unsupported or invalid simulation implementation");
  return { values, options };
}

/**
 * Generates formatted help text for a simulation command.
 * Lists all parameters with ranges, defaults, and available file choices.
 * Includes output options and simulation-specific description.
 * @param {string} argument - Simulation path (e.g., "finance/profile")
 * @param {Object} simulation - Simulation definition
 * @param {Object} values - Current parameter values (for defaults display)
 * @returns {string} Formatted help text suitable for terminal output
 */
export function simulationHelp(argument, simulation, values) {
  const parameters = simulation.parameters.map((item) => {
    const range = item.type === "file"
      ? `ask to choose ${item.accept.join(" or ")}${fileChoices(simulation, item).length > 1 ? `; bundled: ${fileChoices(simulation, item).filter((choice) => choice !== "ask").join(", ")}` : ""}`
      : item.type === "choice"
        ? item.choices.join("|")
      : item.type === "text"
        ? "text"
      : item.type === "number-list"
        ? `${item.minItems} to ${item.maxItems} comma-separated integers; ${item.min} to ${item.max}`
        : `${item.unit}; ${item.min} to ${item.max}`;
    return `  -${item.short}, --${item.name}  ${item.description} (${range}; default ${values[item.name]})`;
  });
  const shared = Object.entries(OUTPUT_OPTIONS).map(([name, option]) => `  --${name}  ${option.choices ? option.choices.join("|") : `${option.min} to ${option.max} seconds`} (default ${option.default})`);
  return `Usage: simulate ${argument} [options]\n\n${parameters.join("\n")}\n\nOutput options:\n${shared.join("\n")}\n\n${SIMULATIONS[simulation.type].description}`;
}
