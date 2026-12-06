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
  const response = await fetch(new URL(`file-system/${path}`, import.meta.url));
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

async function start() {
  append("brandonOS\nA simulated, read-only terminal for Brandon's notebook.\nType help to get started.");
  let terminal;
  try {
    terminal = createTerminal(await loadJSON("index.json"), loadJSON);
  } catch (error) {
    append(`Unable to load the filesystem: ${error.message}\nServe the site over HTTP and reload to try again.`);
    return;
  }

  input.disabled = false;
  let lastCompletion = null;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const command = input.value;
    input.value = "";
    lastCompletion = null;
    if (command.trim()) {
      history.push(command);
      historyIndex = history.length;
      draft = "";
    }
    append(`${prompt.textContent} ${command}`, "output-line command-echo");
    input.disabled = true;
    try {
      const result = await terminal.execute(command);
      if (result.clear) output.replaceChildren();
      if (result.output) append(result.output);
      prompt.textContent = `root@brandonOS:${terminal.location()}#`;
    } catch (error) {
      append(`Terminal error: ${error.message}`);
    } finally {
      input.disabled = false;
      input.focus();
      form.scrollIntoView({ block: "nearest" });
    }
  });

  input.addEventListener("keydown", (event) => {
    if (event.key === "Tab" && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey && input.selectionStart === input.value.length && input.selectionEnd === input.value.length) {
      const result = terminal.complete(input.value);
      if (!result.matches.length) {
        lastCompletion = null;
        return;
      }
      event.preventDefault();
      if (lastCompletion === input.value && result.matches.length > 1 && result.value === input.value) {
        append(`${prompt.textContent} ${input.value}`, "output-line command-echo");
        append(result.matches.join("  "));
        form.scrollIntoView({ block: "nearest" });
      }
      input.value = result.value;
      lastCompletion = result.value;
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
