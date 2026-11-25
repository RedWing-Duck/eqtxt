import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  build: {
    outDir: "dist-notepad",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        notepad: "notepad.html",
        chat: "chat.html",
      },
    },
  },
});
