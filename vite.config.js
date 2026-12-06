import { cp } from "node:fs/promises";
import { resolve } from "node:path";
import { defineConfig } from "vite";
import motionCanvas from "@motion-canvas/vite-plugin";
import { SIMULATIONS } from "./apps/simulate/registry.js";

export default defineConfig({
  base: "./",
  plugins: [
    ...motionCanvas.default({ project: [...new Set(Object.values(SIMULATIONS).filter((simulation) => simulation.project).map((simulation) => `./${simulation.project}`))] }).filter((plugin) => plugin.name !== "motion-canvas:editor"),
    {
      name: "brandon-os-static-files",
      apply: "build",
      async closeBundle() {
        await cp("file-system", "dist/file-system", { recursive: true });
      }
    }
  ],
  build: {
    rollupOptions: {
      input: { index: resolve("index.html") },
      output: { entryFileNames: "[name].js" }
    }
  }
});
