import { createTerminal } from "./terminal-core.mjs";

const output = document.querySelector("#output");
const form = document.querySelector("#command-form");
const input = document.querySelector("#command");
const prompt = document.querySelector("#prompt");
const history = [];
let historyIndex = 0;
let draft = "";

function append(text, className = "output-line") {
  const line = document.createElement("p");
  line.className = className;
  line.textContent = text;
  output.append(line);
}

async function loadJSON(path) {
  const response = await fetch(new URL(`file-system/${path}`, document.baseURI));
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

async function start() {
  let terminal;
  try {
    terminal = createTerminal(await loadJSON("index.json"), loadJSON);
  } catch (error) {
    append(`Unable to load the filesystem: ${error.message}\nServe the site over HTTP and reload to try again.`);
    return;
  }

  const home = await terminal.execute("pwd");
  append(`brandonOS\nSession: visitors | Home: ${home.output}\nFilesystem: simulated, read-only\nType 'help' for available commands.`);
  input.disabled = false;
  document.addEventListener("click", (event) => {
    if (event.target !== input && !event.target.closest("simulation-player, audio-profile, account-profile, finance-profile") && !input.disabled && window.getSelection()?.isCollapsed !== false) {
      input.focus({ preventScroll: true });
    }
  });
  let lastCompletion = null;
  let pendingCompletion = null;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    input.disabled = true;
    if (pendingCompletion) await pendingCompletion;
    const command = input.value;
    input.value = "";
    lastCompletion = null;
    if (command.trim()) {
      history.push(command);
      historyIndex = history.length;
      draft = "";
    }
    append(`${prompt.textContent} ${command}`, "output-line command-echo");
    try {
      const result = await terminal.execute(command);
      if (result.clear) output.replaceChildren();
      if (result.output) append(result.output);
      prompt.textContent = `visitors@brandonOS:${terminal.location()}$`;
      if (result.app === "simulate") {
        const { appendSimulation } = await import("./apps/simulate/ui.js");
        appendSimulation(output, result.simulation.type, result.values, result.options, result.simulation);
      }
    } catch (error) {
      append(`Terminal error: ${error.message}`);
    } finally {
      input.disabled = false;
      input.focus();
      form.scrollIntoView({ block: "nearest" });
    }
  });

  function applyCompletion(original, result) {
    if (input.value !== original || input.selectionStart !== original.length || input.selectionEnd !== original.length) return;
    if (!result.matches.length) {
      lastCompletion = null;
      return;
    }
    if (lastCompletion === input.value && result.matches.length > 1 && result.value === input.value) {
      append(`${prompt.textContent} ${input.value}`, "output-line command-echo");
      append(result.matches.join("  "));
      form.scrollIntoView({ block: "nearest" });
    }
    input.value = result.value;
    lastCompletion = result.value;
  }

  input.addEventListener("keydown", async (event) => {
    if (event.key === "Enter" && event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey) {
      // Ctrl+Enter submits the form
      event.preventDefault();
      form.dispatchEvent(new Event("submit"));
      return;
    }
    if (event.key === "Tab" && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey && input.selectionStart === input.value.length && input.selectionEnd === input.value.length) {
      const original = input.value;
      if (/^\s*simulate\s+/.test(original)) {
        event.preventDefault();
        const previous = pendingCompletion;
        const completion = (async () => {
          if (previous) await previous;
          if (input.value !== original || input.selectionStart !== original.length || input.selectionEnd !== original.length) return;
          try {
            applyCompletion(original, await terminal.completeSimulation(original));
          } catch (error) {
            append(`simulate: completion failed: ${error.message}`);
            lastCompletion = null;
          }
        })();
        pendingCompletion = completion;
        await completion;
        if (pendingCompletion === completion) pendingCompletion = null;
        return;
      }
      const result = terminal.complete(original);
      if (!result.matches.length) {
        lastCompletion = null;
        return;
      }
      event.preventDefault();
      applyCompletion(original, result);
    } else if (event.key === "ArrowUp" && historyIndex > 0) {
      event.preventDefault();
      lastCompletion = null;
      if (historyIndex === history.length) draft = input.value;
      input.value = history[--historyIndex];
    } else if (event.key === "ArrowDown" && historyIndex < history.length) {
      event.preventDefault();
      lastCompletion = null;
      historyIndex++;
      input.value = historyIndex === history.length ? draft : history[historyIndex];
    } else {
      lastCompletion = null;
    }
  });
  input.addEventListener("input", () => { lastCompletion = null; });
}

start();
