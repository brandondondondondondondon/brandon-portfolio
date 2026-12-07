import { fileChoices, OUTPUT_OPTIONS, simulationHelp, simulationParameters } from "./core.js";

export function createSimulationCommand({ resolve, readFile, isPathError, finishCompletion }) {
  async function simulationDirectory() {
    const config = resolve("/etc/simulate.json").node;
    if (config.type !== "file" || config.format !== "json") throw new Error("Invalid /etc/simulate.json entry");
    const data = await readFile(config.source);
    if (typeof data?.simulationDirectory !== "string" || !data.simulationDirectory.startsWith("/")) {
      throw new Error("/etc/simulate.json must specify an absolute simulationDirectory");
    }
    if (resolve(data.simulationDirectory).node.type !== "directory") throw new Error("simulationDirectory is not a directory");
    return data.simulationDirectory.replace(/\/+$/, "") || "/";
  }

  function explicitPath(path) {
    return path.startsWith("/") || path === "~" || path.startsWith("~/") || path.startsWith("./") || path.startsWith("../");
  }

  async function simulationNode(argument) {
    const path = explicitPath(argument) ? argument : `${await simulationDirectory()}/${argument}`;
    return resolve(path.endsWith(".json") ? path : `${path}.json`).node;
  }

  async function complete(input) {
    const optionsMatch = input.match(/^\s*simulate\s+(?!help(?:\s|$))(\S+)\s+(.*)$/);
    if (optionsMatch) {
      const [, path, rest] = optionsMatch;
      let node;
      try {
        node = await simulationNode(path);
      } catch (error) {
        if (!isPathError(error)) throw error;
        return { value: input, matches: [] };
      }
      if (node.type !== "file" || node.format !== "json") return { value: input, matches: [] };
      const simulation = await readFile(node.source);
      simulationParameters(simulation, []);
      const options = [
        ...simulation.parameters.map((parameter) => ({
          name: parameter.name,
          short: parameter.short,
          choices: parameter.type === "file" ? fileChoices(simulation, parameter) : parameter.type === "choice" ? parameter.choices : null
        })),
        ...Object.entries(OUTPUT_OPTIONS).map(([name, option]) => ({ name, choices: option.choices }))
      ];
      const tokens = rest.trim() ? rest.trim().split(/\s+/) : [];
      const fragment = /\s$/.test(rest) || !rest ? "" : tokens.pop();
      const used = new Set();
      let expecting = null;
      for (const token of tokens) {
        if (expecting) {
          expecting = null;
          continue;
        }
        const [flag, ...attached] = token.split("=");
        const option = options.find((item) => flag === `--${item.name}` || (item.short && flag === `-${item.short}`));
        if (!option || attached.length > 1 || (option.name !== "file" && used.has(option.name))) return { value: input, matches: [] };
        if (option.name !== "file") used.add(option.name);
        if (!attached.length) expecting = option;
      }
      const equals = fragment.indexOf("=");
      if (!expecting && equals !== -1) {
        const flag = fragment.slice(0, equals);
        expecting = options.find((item) => flag === `--${item.name}` || (item.short && flag === `-${item.short}`));
        if (!expecting || (expecting.name !== "file" && used.has(expecting.name))) return { value: input, matches: [] };
      }
      const valueFragment = equals !== -1 && expecting ? fragment.slice(equals + 1) : fragment;
      const prefix = input.slice(0, input.length - valueFragment.length);
      if (expecting) {
        const matches = (expecting.choices ?? []).filter((choice) => choice.startsWith(valueFragment));
        return finishCompletion(input, prefix, matches);
      }
      const matches = options
        .filter((option) => !used.has(option.name))
        .flatMap((option) => fragment.startsWith("-") && !fragment.startsWith("--") && option.short
          ? [`--${option.name}`, `-${option.short}`]
          : [`--${option.name}`])
        .filter((flag) => flag.startsWith(fragment))
        .sort();
      return finishCompletion(input, prefix, matches);
    }

    const match = input.match(/^(\s*simulate\s+(?:help\s+)?)(\S*)$/);
    if (!match) return { value: input, matches: [] };
    const [, beginning, path] = match;
    if (path === "~") return { value: `${beginning}~/`, matches: ["~/"] };
    const slash = path.lastIndexOf("/");
    const directory = slash < 0 ? "" : path.slice(0, slash + 1);
    const fragment = path.slice(slash + 1);
    const base = explicitPath(path) ? directory || "." : `${await simulationDirectory()}/${directory}`;
    let node;
    try {
      node = resolve(base).node;
    } catch (error) {
      if (!isPathError(error)) throw error;
      return { value: input, matches: [] };
    }
    if (node.type !== "directory") return { value: input, matches: [] };
    const matches = Object.entries(node.entries)
      .filter(([, entry]) => entry.type === "directory" || (entry.type === "file" && entry.format === "json"))
      .map(([name, entry]) => {
        if (entry.type === "directory") return `${name}/`;
        const stem = name.endsWith(".json") ? name.slice(0, -5) : name;
        return stem !== name && fragment.startsWith(`${stem}.`) ? name : stem;
      })
      .filter((name) => name.startsWith(fragment) && (fragment.startsWith(".") || !name.startsWith(".")))
      .sort();
    return finishCompletion(input, beginning + directory, matches);
  }

  async function execute(args) {
    try {
      const app = resolve("/bin/simulate").node;
      if (app.type !== "app" || app.app !== "simulate") throw new Error("/bin/simulate is not available");
      const showHelp = args[0] === "help";
      const argument = args[showHelp ? 1 : 0];
      if (!argument) throw new Error("Usage: simulate help <file>");
      if (showHelp && args.length !== 2) throw new Error("Usage: simulate help <file>");
      const node = await simulationNode(argument);
      if (node.type !== "file" || node.format !== "json") throw new Error("Not a simulation JSON file");
      const simulation = await readFile(node.source);
      const { values, options } = simulationParameters(simulation, showHelp ? [] : args.slice(1));
      if (showHelp) return { output: simulationHelp(argument, simulation, values) };
      return { output: "", app: "simulate", simulation, values, options };
    } catch (error) {
      return { output: `simulate: ${args[0]}: ${error.message}` };
    }
  }

  return { complete, execute };
}
