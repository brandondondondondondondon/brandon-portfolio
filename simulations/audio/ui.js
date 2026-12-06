import { validateAudioFile } from "./file.js";

const LABELS = ["Overall", "Bass (<250 Hz)", "Mid (250–4,000 Hz)", "Treble (>4,000 Hz)"];
const COLORS = ["#eeeeec", "#8ae234", "#f6a34a", "#62b5f6"];

function timeLabel(seconds, precise = false) {
  const rounded = precise ? Math.round(seconds * 10) / 10 : Math.round(seconds);
  const minutes = Math.floor(rounded / 60);
  const remainder = precise ? (rounded % 60).toFixed(1).padStart(4, "0") : String(rounded % 60).padStart(2, "0");
  return `${minutes}:${remainder}`;
}

function renderImage(canvas, result) {
  canvas.width = 960;
  canvas.height = 540;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas rendering is unavailable.");
  context.fillStyle = "#1c1b1c";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.font = "22px monospace";
  context.fillStyle = "#eeeeec";
  context.fillText("AUDIO PROFILE", 32, 38);
  context.font = "15px monospace";
  context.fillStyle = "#c4c0c3";
  context.fillText("Approximate band RMS  |  fixed scale: -60 to 0 dBFS", 32, 65);

  const left = 165;
  const width = 760;
  const height = 72;
  for (let band = 0; band < LABELS.length; band++) {
    const top = 85 + band * 100;
    context.fillStyle = COLORS[band];
    context.font = "16px monospace";
    context.fillText(LABELS[band], 32, top + 32, 122);
    context.strokeStyle = "#555052";
    context.lineWidth = 1;
    context.strokeRect(left, top, width, height);
    context.fillStyle = "#c4c0c3";
    context.font = "12px monospace";
    context.textAlign = "right";
    context.fillText("0", left - 6, top + 12);
    context.fillText("-60", left - 6, top + height);
    context.textAlign = "left";
    context.beginPath();
    context.strokeStyle = COLORS[band];
    context.lineWidth = 2;
    const values = result.levels[band];
    values.forEach((value, index) => {
      const x = left + (values.length === 1 ? 0 : index * width / (values.length - 1));
      const y = top + height * (1 - (value + 60) / 60);
      if (index === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.stroke();
  }
  context.fillStyle = "#c4c0c3";
  context.font = "15px monospace";
  for (let index = 0; index <= 4; index++) {
    const x = left + index * width / 4;
    context.textAlign = index === 0 ? "left" : index === 4 ? "right" : "center";
    context.fillText(timeLabel(result.duration * index / 4, result.duration < 10), x, 485);
  }
  context.textAlign = "left";
  context.fillText("Time across the full track", left, 515);
}

class AudioProfile extends HTMLElement {
  constructor() {
    super();
    this.generation = 0;
    this.worker = null;
  }

  connectedCallback() {
    this.accepted = JSON.parse(this.getAttribute("accept"));
    this.status = document.createElement("p");
    this.status.setAttribute("aria-live", "polite");
    this.status.textContent = `Choose a local ${this.accepted.join(" or ")} audio file.`;
    const label = document.createElement("label");
    label.textContent = "Audio file: ";
    this.input = document.createElement("input");
    this.input.type = "file";
    this.input.accept = this.accepted.join(",");
    this.input.addEventListener("change", () => this.loadFile());
    this.input.addEventListener("cancel", () => {
      this.status.textContent = "No file selected. Choose a file to analyze.";
    });
    label.append(this.input);
    this.result = document.createElement("div");
    this.append(this.status, label, this.result);
    if (navigator.userActivation?.isActive) this.input.click();
  }

  disconnectedCallback() {
    this.generation++;
    this.worker?.terminate();
    this.worker = null;
  }

  async loadFile() {
    const file = this.input.files[0];
    if (!file) return;
    const generation = ++this.generation;
    this.worker?.terminate();
    this.worker = null;
    this.result.replaceChildren();
    this.status.removeAttribute("role");
    this.status.textContent = `Analyzing ${file.name} locally...`;
    try {
      const data = await file.arrayBuffer();
      if (!this.isConnected || generation !== this.generation) return;
      validateAudioFile(file.name, new Uint8Array(data), this.accepted);
      const context = new OfflineAudioContext(1, 1, 44100);
      const audio = await context.decodeAudioData(data);
      if (!this.isConnected || generation !== this.generation) return;
      const channels = Array.from({ length: audio.numberOfChannels }, (_, index) => audio.getChannelData(index).slice());
      const worker = new Worker(new URL("./analysis-worker.js", import.meta.url), { type: "module" });
      this.worker = worker;
      worker.addEventListener("message", (event) => {
        worker.terminate();
        if (this.worker === worker) this.worker = null;
        if (!this.isConnected || generation !== this.generation) return;
        if (event.data.error) {
          this.showError(new Error(event.data.error));
          return;
        }
        try {
          this.showResult(file.name, event.data.result);
        } catch (error) {
          this.showError(error);
        }
      });
      worker.addEventListener("error", (event) => {
        worker.terminate();
        if (this.worker === worker) this.worker = null;
        if (this.isConnected && generation === this.generation) this.showError(new Error(event.message));
      });
      worker.postMessage({ channels, sampleRate: audio.sampleRate }, channels.map((channel) => channel.buffer));
    } catch (error) {
      if (this.isConnected && generation === this.generation) {
        this.worker?.terminate();
        this.worker = null;
        this.showError(error);
      }
    }
  }

  showError(error) {
    console.error("Audio analysis failed:", error);
    this.status.setAttribute("role", "alert");
    this.status.textContent = `Unable to analyze audio: ${error.message}`;
    this.input.value = "";
  }

  showResult(name, result) {
    this.status.textContent = `Analyzed ${name} locally.`;
    const duration = timeLabel(result.duration, result.duration < 10);
    if (this.getAttribute("output") !== "animation") {
      const summary = document.createElement("p");
      const levels = result.averages.map((value, index) => `${LABELS[index]}: ${value.toFixed(1)} dBFS`).join(" | ");
      summary.textContent = `${name} | Duration: ${duration}\n${levels}\nApproximate band RMS; values at or below -60 dBFS are shown as -60.`;
      this.result.append(summary);
    }
    if (this.getAttribute("output") !== "summary") {
      const canvas = document.createElement("canvas");
      canvas.className = `simulation-image simulation-size-${this.getAttribute("size")}`;
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", `Audio profile for ${name}. Four plots show overall, bass, mid and treble energy over ${duration}, on a fixed -60 to 0 dBFS scale.`);
      renderImage(canvas, result);
      this.result.append(canvas);
    }
  }
}

customElements.define("audio-profile", AudioProfile);
