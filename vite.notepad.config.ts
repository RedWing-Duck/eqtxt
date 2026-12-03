import { defineConfig } from "vite";

export default defineConfig(({ mode }) => ({
  base: "./",
  build: {
    outDir: "dist-notepad",
    emptyOutDir: true,
    modulePreload: mode === "desktop" ? false : undefined,
    rollupOptions: {
      output: mode === "desktop" ? { format: "iife", inlineDynamicImports: true } : undefined,
      input: {
        notepad: "notepad.html",
      },
    },
  },
}));
