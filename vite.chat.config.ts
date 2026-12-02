import { defineConfig } from "vite";

/** Browser chat bundle. Leaves the rest of versions/3-chat in place. */
export default defineConfig({
  publicDir: false,
  build: {
    outDir: "versions/3-chat",
    emptyOutDir: false,
    cssCodeSplit: false,
    lib: {
      entry: "src/chat-page/index.ts",
      name: "EqtxtChat",
      formats: ["iife"],
      fileName: () => "eqtxt-chat.iife.js",
    },
    rollupOptions: {
      output: {
        inlineDynamicImports: true,
        assetFileNames: "eqtxt-chat.[ext]",
      },
    },
  },
});
