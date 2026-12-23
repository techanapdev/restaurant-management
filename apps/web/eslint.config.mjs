import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Client code takes only types from schema.ts files: their values pull zod
  // (about 40 KB gzipped) into the browser. Shared plain values live beside
  // them (payment-methods.ts, settings.ts, ...).
  {
    files: ["src/modules/**/*.tsx", "src/modules/*/hooks/**", "src/modules/*/lib/**", "src/modules/*/api-client.ts", "src/components/**", "src/hooks/**"],
    ignores: ["src/modules/*/server/**"],
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [{ group: ["**/schema", "zod", "@/lib/schemas"], allowTypeImports: true,
          message: "Client code may import only types from schema files; put shared values in a zod-free file." }],
      }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    ".next-preview/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
