import { defineConfig } from "tsdown";

// zerodot gives the SDK and zod. The database drivers come from this package.
export default defineConfig({
  entry: ["src/index.ts"],
  format: ["cjs"],
  platform: "node",
  dts: false,
  clean: true,
  deps: { neverBundle: ["@zerodot/node-sdk", "zod", "postgres", "mysql2"] },
});
