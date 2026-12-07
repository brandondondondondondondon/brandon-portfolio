import { createTerminal } from "./terminal-core.mjs";

const output = document.querySelector("#output");
const commandDisplay = document.querySelector("#command-display");
const prompt = document.querySelector("#prompt");
const history = [];
let historyIndex = 0;
let draft = "";
let command = "";
let terminal = null;
let lastCompletion = null;
let pendingCompletion = null;

function append(text, className = "output-line") {
  const line = document.createElement("p");
  line.className = className;
  line.textContent = text;
  output.append(line);
}

function updateDisplay() {
  commandDisplay.textContent = command;
}

async function loadJSON(path) {
  const response = await fetch(new URL(`file-system/${path}`, document.baseURI));
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

async function executeCommand() {
  if (!command.trim()) return;

  const displayCommand = command.split("\n").join("\n  ");
  append(`${prompt.textContent} ${displayCommand}`, "output-line command-echo");
  history.push(command);
  historyIndex = history.length;
  draft = "";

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
  }

  command = "";
  lastCompletion = null;
  updateDisplay();
  output.scrollIntoView({ block: "end" });
}

async function start() {
  try {
    terminal = createTerminal(await loadJSON("index.json"), loadJSON);
  } catch (error) {
    append(`Unable to load the filesystem: ${error.message}\nServe the site over HTTP and reload to try again.`);
    return;
  }

  const home = await terminal.execute("pwd");
  append(`brandonOS\nSession: visitors | Home: ${home.output}\nFilesystem: simulated, read-only\nType 'help' for available commands.`);

  document.addEventListener("click", (event) => {
    if (!event.target.closest("simulation-player, audio-profile, account-profile, finance-profile") && window.getSelection()?.isCollapsed !== false) {
      commandDisplay.focus({ preventScroll: true });
    }
  });

  document.addEventListener("keydown", async (event) => {
    // Don't capture input from form fields, file pickers, etc.
    if (event.target !== document.documentElement && event.target !== document.body && event.target !== output && event.target !== commandDisplay) {
      if (event.target.closest("input, textarea, [contenteditable]")) return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      // Check if line ends with backslash (continuation)
      const lines = command.split("\n");
      const lastLine = lines[lines.length - 1];
      const hasBackslash = lastLine.trimEnd().endsWith("\\");
      
      if (!hasBackslash || event.ctrlKey) {
        // Submit on: plain Enter for single line, Ctrl+Enter even with backslash
        // Remove trailing backslash if present
        if (command.endsWith("\\")) {
          command = command.slice(0, -1).trimEnd();
        }
        await executeCommand();
      } else {
        // Add newline for continuation
        command += "\n";
        updateDisplay();
      }
    } else if (event.key === "Backspace") {
      event.preventDefault();
      command = command.slice(0, -1);
      lastCompletion = null;
      updateDisplay();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (historyIndex > 0) {
        if (historyIndex === history.length) draft = command;
        command = history[--historyIndex];
        lastCompletion = null;
        updateDisplay();
      }
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      if (historyIndex < history.length) {
        historyIndex++;
        command = historyIndex === history.length ? draft : history[historyIndex];
        lastCompletion = null;
        updateDisplay();
      }
    } else if (event.key === "Tab" && command.length > 0 && !command.endsWith(" ")) {
      event.preventDefault();
      lastCompletion = null;
      const original = command;
      
      if (/^\s*simulate\s+/.test(original)) {
        const previous = pendingCompletion;
        const completion = (async () => {
          if (previous) await previous;
          if (command !== original) return;
          try {
            const result = await terminal.completeSimulation(original);
            if (result.matches.length) {
              command = result.value;
              updateDisplay();
              if (result.matches.length > 1) {
                append(`${prompt.textContent} ${command}`, "output-line command-echo");
                append(result.matches.join("  "));
                output.scrollIntoView({ block: "end" });
              }
            }
          } catch (error) {
            append(`simulate: completion failed: ${error.message}`);
          }
        })();
        pendingCompletion = completion;
        await completion;
        if (pendingCompletion === completion) pendingCompletion = null;
      } else {
        const result = terminal.complete(original);
        if (result.matches.length) {
          command = result.value;
          updateDisplay();
          if (result.matches.length > 1) {
            append(`${prompt.textContent} ${command}`, "output-line command-echo");
            append(result.matches.join("  "));
            output.scrollIntoView({ block: "end" });
          }
        }
      }
    } else if (event.key === "Control" || event.key === "Shift" || event.key === "Alt" || event.key === "Meta") {
      // Ignore modifier keys
      return;
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      // Add printable character (but not if Ctrl/Cmd/Alt is held - let system handle that)
      event.preventDefault();
      command += event.key;
      lastCompletion = null;
      updateDisplay();
    }
  });

  document.addEventListener("paste", (event) => {
    // Don't interfere with paste in nested form fields
    if (event.target.closest("input, textarea, [contenteditable]")) return;
    
    event.preventDefault();
    const pasted = event.clipboardData?.getData("text/plain") || "";
    command += pasted;
    lastCompletion = null;
    updateDisplay();
  });

  updateDisplay();
  output.scrollIntoView({ block: "end" });
}

start();
