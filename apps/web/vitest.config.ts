import { mergeConfig } from "vite";
import { defineConfig } from "vitest/config";
import viteConfig from "./vite.config";

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: "jsdom",
      include: ["src/**/*.test.ts"],
      coverage: {
        provider: "v8",
        reporter: ["lcov", "text-summary"],
        include: ["src/**/*.{ts,vue}"],
        exclude: [
          "src/**/*.test.ts",
          "src/**/*.d.ts",
          "src/shared/api/generated/**",
        ],
      },
    },
  }),
);
