import { defineConfig } from "vite";

/** One file plus one stylesheet for versions/1-renderer. Does not empty that folder. */
export default defineConfig({
  publicDir: false,
  build: {
    outDir: "versions/1-renderer",
    emptyOutDir: false,
    cssCodeSplit: false,
    lib: {
      entry: "src/renderer/index.ts",
      name: "Eqtxt",
      formats: ["iife"],
      fileName: () => "eqtxt-renderer.iife.js",
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
        assetFileNames: "eqtxt-renderer.[ext]",
      },
    },
  },
});
