import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import globals from "globals";
import tseslint from "typescript-eslint";

const FEATURES = ["auth", "users", "roles", "audit", "settings", "sample", "dashboard"];

export default tseslint.config(
  { ignores: ["dist", "coverage", "playwright-report", "test-results", "src/api/generated"] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.strict],
    files: ["**/*.{ts,tsx}"],
    languageOptions: { ecmaVersion: 2022, globals: globals.browser },
    plugins: { "react-hooks": reactHooks, "react-refresh": reactRefresh },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/consistent-type-imports": "error",
      "no-console": ["error", { allow: ["warn", "error"] }],
    },
  },
  // The router module composes routes; it is not a component module.
  { files: ["src/app/router.tsx"], rules: { "react-refresh/only-export-components": "off" } },
  // Shared layers must never depend on features or the app composition layer.
  {
    files: [
      "src/components/**",
      "src/layouts/**",
      "src/lib/**",
      "src/hooks/**",
      "src/api/**",
      "src/config/**",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/features/*", "@/app/*"],
              message: "Shared code must not import features or app.",
            },
          ],
        },
      ],
    },
  },
  // Features may only use other features through their public index.
  ...FEATURES.map((feature) => ({
    files: [`src/features/${feature}/**`],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["@/app/*"], message: "Features must not import the app composition layer." },
            {
              group: FEATURES.filter((f) => f !== feature).map((f) => `@/features/${f}/*`),
              message: "Import other features only through their public index (@/features/<name>).",
            },
          ],
        },
      ],
    },
  })),
);
