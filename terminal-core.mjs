import { createSimulationCommand } from "./apps/simulate/command.js";

const NAME = /^[a-zA-Z0-9._-]+$/;
const SOURCE = /^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.json$/;
const COMMANDS = ["help", "ls", "cd", "pwd", "cat", "clear", "man", "simulate"];
const MANUAL_DIRECTORY = "/usr/share/man";
const MANUAL_NAME = /^[a-zA-Z0-9_-]+$/;
const HOME = ["home", "visitors"];

function validateDirectory(node, path = "") {
  if (!node || node.type !== "directory" || !node.entries || Array.isArray(node.entries) || typeof node.entries !== "object") {
    throw new Error(`Invalid directory in filesystem index: ${path}`);
  }
  for (const [name, entry] of Object.entries(node.entries)) {
    if (!NAME.test(name) || name === "." || name === "..") {
      throw new Error(`Invalid entry name in filesystem index: ${path}/${name}`);
    }
    if (entry?.type === "directory") {
      validateDirectory(entry, `${path}/${name}`);
    } else if (entry?.type === "app" && entry.app === "simulate") {
      continue;
    } else if (entry?.type !== "file" || typeof entry.source !== "string" || !SOURCE.test(entry.source) || (entry.format !== undefined && entry.format !== "json")) {
      throw new Error(`Invalid file in filesystem index: ${path}/${name}`);
    }
  }
}

class PathError extends Error {}

export function createTerminal(root, readFile) {
  validateDirectory(root);
  let home = root;
  for (const part of HOME) {
    if (!Object.hasOwn(home.entries, part) || home.entries[part].type !== "directory") {
      throw new Error("Filesystem index must contain the /home/visitors home directory");
    }
    home = home.entries[part];
  }
  let current = [...HOME];

  function nodeAt(parts) {
    return parts.reduce((node, part) => node.entries[part], root);
  }

  function resolve(path) {
    const homePath = path === "~" || path.startsWith("~/");
    const parts = homePath ? [...HOME] : path.startsWith("/") ? [] : [...current];
    const segments = path.replace(/^~(?=\/|$)/, "").split("/");
    for (const segment of segments) {
      if (!segment) continue;
      if (nodeAt(parts).type !== "directory") throw new PathError("Not a directory");
      if (segment === ".") {
        continue;
      } else if (segment === "..") {
        parts.pop();
      } else {
        const node = nodeAt(parts);
        if (!Object.hasOwn(node.entries, segment)) throw new PathError("No such file or directory");
        parts.push(segment);
      }
    }
    const node = nodeAt(parts);
    if (path.endsWith("/") && node.type !== "directory") throw new PathError("Not a directory");
    return { node, parts };
  }

  function location() {
    if (HOME.every((part, index) => current[index] === part)) {
      return current.length > HOME.length ? `~/${current.slice(HOME.length).join("/")}` : "~";
    }
    return `/${current.join("/")}`;
  }

  function finishCompletion(input, prefix, matches) {
    if (!matches.length) return { value: input, matches };
    let common = matches[0];
    for (const match of matches.slice(1)) {
      while (!match.startsWith(common)) common = common.slice(0, -1);
    }
    const suffix = matches.length === 1 && !common.endsWith("/") ? " " : "";
    return { value: prefix + common + suffix, matches };
  }

  const simulator = createSimulationCommand({
    resolve,
    readFile,
    isPathError: (error) => error instanceof PathError,
    finishCompletion
  });

  function complete(input) {
    const commandMatch = input.match(/^(\s*)(\S*)$/);
    const pathMatch = input.match(/^(\s*(ls|cd|cat)\s+)(\S*)$/);
    const manualMatch = input.match(/^(\s*man\s+)([a-zA-Z0-9_-]*)$/);
    let prefix, fragment, matches;
    if (commandMatch) {
      [, prefix, fragment] = commandMatch;
      matches = COMMANDS.filter((command) => command.startsWith(fragment)).sort();
    } else if (manualMatch) {
      [, prefix, fragment] = manualMatch;
      let directory;
      try {
        directory = resolve(MANUAL_DIRECTORY).node;
      } catch (error) {
        if (!(error instanceof PathError)) throw error;
        return { value: input, matches: [] };
      }
      if (directory.type !== "directory") return { value: input, matches: [] };
      matches = Object.entries(directory.entries)
        .filter(([name, entry]) => entry.type === "file" && entry.format === undefined &&
          name.endsWith(".txt") && MANUAL_NAME.test(name.slice(0, -4)))
        .map(([name]) => name.slice(0, -4))
        .filter((name) => name.startsWith(fragment))
        .sort();
    } else if (pathMatch) {
      const [, beginning, command, path] = pathMatch;
      if (path === "~") return { value: `${beginning}~/`, matches: ["~/"] };
      const slash = path.lastIndexOf("/");
      const directory = slash < 0 ? "" : path.slice(0, slash + 1);
      fragment = path.slice(slash + 1);
      prefix = beginning + directory;
      let node;
      try {
        node = resolve(directory || ".").node;
      } catch (error) {
        if (!(error instanceof PathError)) throw error;
        return { value: input, matches: [] };
      }
      if (node.type !== "directory") return { value: input, matches: [] };
      matches = Object.entries(node.entries)
        .filter(([name, entry]) => name.startsWith(fragment) && (fragment.startsWith(".") || !name.startsWith(".")) && (command !== "cd" || entry.type === "directory"))
        .map(([name, entry]) => name + (entry.type === "directory" ? "/" : ""))
        .sort();
    } else {
      return { value: input, matches: [] };
    }

    return finishCompletion(input, prefix, matches);
  }

  async function execute(input) {
    // Handle line continuations: backslash-newline means the command continues
    const normalized = input.replace(/\\\n\s*/g, " ");
    const words = normalized.trim().split(/\s+/).filter(Boolean);
    if (!words.length) return { output: "" };
    const [command, ...args] = words;
    if (!COMMANDS.includes(command)) {
      return { output: `${command}: command not found` };
    }
    if (["help", "pwd", "clear"].includes(command) && args.length) {
      return { output: `${command}: too many arguments` };
    }
    if (["ls", "cd", "cat"].includes(command) && args.length > 1) {
      return { output: `${command}: expected at most one path` };
    }
    if (command === "help") {
      return { output: "help                   Show available commands\nls [path]              List files and directories\ncd [path]              Change directory\npwd                    Show current directory\ncat <path>             Read a file\nman <application>      Show an application manual\nsimulate <file> [opts] Run a simulation\nsimulate help <file>   Show simulation parameters\nclear                  Clear the screen\n\nPaths are relative to the current directory. ~ is /home/visitors; / is the filesystem root.\nPress Tab to complete commands and paths; press it twice to list matches.\nPress Ctrl+Enter to submit multi-line commands, or end a line with \\ to continue." };
    }
    if (command === "pwd") return { output: `/${current.join("/")}` };
    if (command === "clear") return { output: "", clear: true };
    if (["cat", "simulate"].includes(command) && !args.length) return { output: `${command}: missing file operand` };

    if (command === "man") {
      if (args.length !== 1) return { output: "man: expected one manual name (try: man simulate)" };
      const name = args[0];
      if (!MANUAL_NAME.test(name)) return { output: `man: No manual entry for ${name}` };
      let node;
      try {
        node = resolve(`${MANUAL_DIRECTORY}/${name}.txt`).node;
      } catch (error) {
        if (!(error instanceof PathError)) throw error;
        return { output: `man: No manual entry for ${name}` };
      }
      if (node.type !== "file" || node.format !== undefined) return { output: `man: No manual entry for ${name}` };
      try {
        const data = await readFile(node.source);
        if (!data || typeof data.content !== "string") throw new Error("JSON file must contain a string content property");
        return { output: data.content };
      } catch (error) {
        return { output: `man: ${name}: Unable to load manual (${error.message})` };
      }
    }

    if (command === "simulate") return simulator.execute(args);

    const path = args[0] || (command === "cd" ? "~" : ".");
    let result;
    try {
      result = resolve(path);
    } catch (error) {
      if (!(error instanceof PathError)) throw error;
      return { output: `${command}: ${path}: ${error.message}` };
    }
    if (command === "cd") {
      if (result.node.type !== "directory") return { output: `cd: ${path}: Not a directory` };
      current = result.parts;
      return { output: "" };
    }
    if (command === "ls") {
      if (result.node.type !== "directory") return { output: result.parts.at(-1) };
      return { output: Object.entries(result.node.entries).map(([name, entry]) => name + (entry.type === "directory" ? "/" : "")).sort().join("  ") };
    }
    if (result.node.type === "directory") return { output: `cat: ${path}: Is a directory` };
    if (result.node.type === "app") return { output: `cat: ${path}: Is an app` };
    try {
      const data = await readFile(result.node.source);
      if (result.node.format === "json") return { output: JSON.stringify(data, null, 2) };
      if (!data || typeof data.content !== "string") throw new Error("JSON file must contain a string content property");
      return { output: data.content };
    } catch (error) {
      return { output: `cat: ${path}: Unable to load content (${error.message})` };
    }
  }

  return { execute, complete, completeSimulation: simulator.complete, location };
}
