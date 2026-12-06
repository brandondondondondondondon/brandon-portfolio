import { analyzeAudio } from "./analysis.js";

self.addEventListener("message", (event) => {
  try {
    const { channels, sampleRate } = event.data;
    self.postMessage({ result: analyzeAudio(channels, sampleRate) });
  } catch (error) {
    self.postMessage({ error: error.message });
  }
});
