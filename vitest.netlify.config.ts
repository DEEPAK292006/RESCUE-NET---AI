import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@rescuenet/shared-types": path.resolve(__dirname, "packages/shared-types/src/index.ts"),
      "@rescuenet/validation": path.resolve(__dirname, "packages/validation/src/index.ts"),
    },
  },
  test: {
    include: ["tests/netlify_api.test.ts"],
    environment: "node",
  },
});
