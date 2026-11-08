import { defineConfig } from "vite";
export default defineConfig({
  build: {
    outDir: "dist-sdk",
    target: "es2022",
    lib: {
      entry: "src/sdk/index.ts",
      formats: ["es"],
      fileName: "mathbridge-sdk",
    },
  },
  plugins: [
    {
      name: "verify-sdk-boundary",
      generateBundle(_options, bundle) {
        const modules = [
          ...new Set(
            Object.values(bundle).flatMap((chunk) =>
              chunk.type === "chunk" ? Object.keys(chunk.modules) : [],
            ),
          ),
        ].sort();
        if (
          modules.some((name) =>
            /\/src\/(chat|editor|clipboard)\/|\/src\/main\.ts$|\/mathlive\//.test(
              name,
            ),
          )
        )
          throw Error("Browser/editor dependency leaked into public SDK.");
        this.emitFile({
          type: "asset",
          fileName: "sdk-modules.json",
          source: JSON.stringify(modules, null, 2),
        });
      },
    },
  ],
});
