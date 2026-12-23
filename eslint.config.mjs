// The rules Obsidian's community directory checks with.
import tsparser from "@typescript-eslint/parser";
import obsidianmd from "eslint-plugin-obsidianmd";

export default [
  ...obsidianmd.configs.recommended,
  { files: ["src/**/*.{ts,tsx}"], languageOptions: { parser: tsparser, parserOptions: { project: "./tsconfig.json", ecmaFeatures: { jsx: true } } } },
];
