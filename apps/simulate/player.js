import { Logger, Player, Stage } from "@motion-canvas/core";
import { createPlayback } from "./playback.js";

class SimulationPlayer extends HTMLElement {
  constructor() {
    super();
    this.generation = 0;
    this.playback = null;
    this.unsubscribeLogger = null;
  }

  connectedCallback() {
    this.initialize();
  }

  disconnectedCallback() {
    this.generation++;
    this.playback?.dispose();
    this.playback = null;
    this.unsubscribeLogger?.();
    this.unsubscribeLogger = null;
  }

  async initialize() {
    const generation = ++this.generation;
    const message = document.createElement("span");
    message.textContent = "Loading animation...";
    this.replaceChildren(message);
    let player;
    let failed = false;
    const reportError = (error) => {
      console.error("Simulation animation failed:", error);
      if (generation !== this.generation) return;
      failed = true;
      this.playback?.dispose();
      this.playback = null;
      player?.deactivate();
      this.unsubscribeLogger?.();
      this.unsubscribeLogger = null;
      if (!this.isConnected) return;
      message.textContent = `Unable to run animation: ${error.message}`;
      message.setAttribute("role", "alert");
      this.replaceChildren(message);
    };
    try {
      const { default: project } = await import(/* @vite-ignore */ this.getAttribute("src"));
      if (!this.isConnected || generation !== this.generation) return;

      const settings = project.meta.getFullRenderingSettings();
      const stage = new Stage();
      stage.configure(settings);
      const logger = new Logger();
      this.unsubscribeLogger = logger.onLogged.subscribe((entry) => {
        if (entry.level === "error") reportError(entry);
      });
      player = new Player({ ...project, logger });
      player.deactivate();
      await player.configure(settings);
      if (failed || !this.isConnected || generation !== this.generation) {
        player.deactivate();
        return;
      }
      player.setVariables(JSON.parse(this.getAttribute("variables")));

      const button = document.createElement("button");
      button.type = "button";
      button.className = "simulation-player-button";
      button.setAttribute("aria-label", `Replay ${this.getAttribute("label")} animation`);
      button.disabled = true;
      stage.finalBuffer.setAttribute("aria-hidden", "true");
      const replay = document.createElement("span");
      replay.className = "simulation-replay";
      replay.textContent = "Replay";
      replay.hidden = true;
      button.append(stage.finalBuffer, replay);
      this.replaceChildren(button);

      const playback = createPlayback(
        player,
        () => stage.render(player.playback.currentScene, player.playback.previousScene),
        () => {
          button.disabled = false;
          replay.hidden = false;
        }
      );
      this.playback = playback;
      button.addEventListener("click", () => {
        button.disabled = true;
        replay.hidden = true;
        playback.start();
      });
      playback.start();
    } catch (error) {
      reportError(error);
    }
  }
}

customElements.define("simulation-player", SimulationPlayer);
