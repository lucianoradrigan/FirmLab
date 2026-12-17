import js from "@eslint/js";
import pluginQuery from "@tanstack/eslint-plugin-query";
import i18next from "eslint-plugin-i18next";
import jsxA11y from "eslint-plugin-jsx-a11y-x";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

const BOARD_PATHS = [
  {
    name: "@/platform/board-registry",
    importNames: ["defaultBoard", "DEFAULT_BOARD_ID", "BOARDS"],
    message: "Read the active board (useActiveBoard / useBoard from @/platform), not the default board or the pack list.",
  },
];
const BOARD_PATTERNS = [
  {
    group: ["**/packs/boards/**", "**/packs/mcus/**"],
    message: "Board and MCU packs are read through src/platform (board-registry, mcu-registry), for the active board.",
  },
];
// The ESP32-S3's interactive chip content: only the chip and reference pages (gated by the
// active board's microcontroller) and the content modules that build it may import it.
const CHIP_PATTERN = {
  group: ["@/content/chip", "@/content/chip/*"],
  message: "The ESP32-S3 chip content belongs to the chip pages; other screens read the active board's MCU pack.",
};
const CHIP_DIRS = ["src/content/**", "src/features/chip/**", "src/features/reference/**", "src/app/routes/chip/**", "src/ui/parts/**"];

// react-hooks `recommended` carries the React Compiler rules (purity, refs, set-state-in-effect,
// immutability...), so a component that would de-opt the compiler fails lint instead.
export default tseslint.config(
  { ignores: ["dist", "docs-llm", "node_modules"] },
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      js.configs.recommended,
      ...tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      jsxA11y.configs.recommended,
      ...pluginQuery.configs["flat/recommended"],
    ],
    languageOptions: { ecmaVersion: 2024, globals: globals.browser },
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "no-console": "error",
    },
  },
  // No hard-coded text in JSX: interface strings go through t() (docs/I18N.md). Tests may use
  // literal text to query the English page.
  {
    files: ["src/**/*.tsx"],
    ignores: ["src/**/*.test.tsx"],
    plugins: { i18next },
    rules: {
      "i18next/no-literal-string": [
        "error",
        {
          mode: "jsx-text-only",
          // Not words: symbols, silkscreen and register names (VCC, C1), units and their numbers.
          words: {
            exclude: [
              "^[^A-Za-z]*$",
              "^[^a-z]*$",
              "^[\\d\\s.\\-−]*(dB|mm|ms|Hz|kHz|MHz|baud|°C|%)?$",
            ],
          },
        },
      ],
    },
  },
  // One active board everywhere (docs/arquitectura.md, decision 9): screens read the board from
  // platform/board-store (useActiveBoard / useBoard), never a pack, the default board or the
  // ESP32 chip content of their own. Only the registries in src/platform glob the packs.
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/platform/**", "src/**/*.test.{ts,tsx}", ...CHIP_DIRS],
    rules: { "no-restricted-imports": ["error", { paths: BOARD_PATHS, patterns: [...BOARD_PATTERNS, CHIP_PATTERN] }] },
  },
  {
    files: CHIP_DIRS,
    ignores: ["src/**/*.test.{ts,tsx}"],
    rules: { "no-restricted-imports": ["error", { paths: BOARD_PATHS, patterns: BOARD_PATTERNS }] },
  },
  {
    files: ["src/lib/logger.ts", "vite.config.ts", "eslint.config.ts", "tools/**"],
    rules: { "no-console": "off" },
  },
);
