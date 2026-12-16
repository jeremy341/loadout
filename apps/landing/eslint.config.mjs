import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import { BRAND_IMPORT_ALLOWLIST } from "./components/brand/allowed-importers.mjs";


const BRAND_PATHS = [
  "@/components/brand",
  "@/components/brand/*",
  "**/components/brand",
  "**/components/brand/*",
  "../brand",
  "../brand/*",
];
const escapeGlob = (file) => file.replace(/[()]/g, "\\$&") + (file.endsWith("/") ? "**" : "");

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // The copy of Pixl's internal dashboard (reviewer-dash/ and the review routes) is kept as Pixl wrote it. LOADOUT's newer React Compiler
  // rules and the unescaped-quote rule flag patterns that work, so they are off for the copy only; every other file keeps them.
  // The adjustment pass can turn them back on file by file (see reviewer-dash/ADJUSTMENTS.md).
  {
    files: ["reviewer-dash/**", "app/\\(reviewer\\)/reviewer/review/**", "app/\\(reviewer\\)/reviewer/page.tsx"],
    rules: {
      "react-hooks/purity": "off",
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/immutability": "off",
      "react-hooks/refs": "off",
      "react/no-unescaped-entities": "off",
    },
  },
  // P3 content group: the copied Content routes (same reason as above).
  {
    files: [
      "app/\\(reviewer\\)/reviewer/shop/**",
      "app/\\(reviewer\\)/reviewer/shop-detail/**",
      "app/\\(reviewer\\)/reviewer/ideas/**",
      "app/\\(reviewer\\)/reviewer/events/**",
      "app/\\(reviewer\\)/reviewer/forms/**",
      "app/\\(reviewer\\)/reviewer/show-n-tell/**",
      "app/\\(reviewer\\)/reviewer/community-goals/**",
      "app/\\(reviewer\\)/reviewer/referrals/**",
    ],
    rules: {
      "react-hooks/purity": "off",
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/immutability": "off",
      "react-hooks/refs": "off",
      "react/no-unescaped-entities": "off",
    },
  },
  // P4 operations and fulfilment group: the copied Fulfilment, Tickets, Operations, Budget, Settings, Stats and Removed routes (same reason as above).
  {
    files: [
      "app/\(reviewer\)/reviewer/fulfillment/**",
      "app/\(reviewer\)/reviewer/tickets/**",
      "app/\(reviewer\)/reviewer/operations/**",
      "app/\(reviewer\)/reviewer/budget/**",
      "app/\(reviewer\)/reviewer/settings/**",
      "app/\(reviewer\)/reviewer/stats/**",
      "app/\(reviewer\)/reviewer/removed/**",
    ],
    rules: {
      "react-hooks/purity": "off",
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/immutability": "off",
      "react-hooks/refs": "off",
      "react/no-unescaped-entities": "off",
    },
  },
  // Component layers (see docs/design/system/design-system.md, Participant primitives): the primitives never import brand art, and pages import it only from the allow-list in
  // components/brand/allowed-importers.mjs. components/shell and components/brand themselves are not restricted.
  {
    files: ["components/ui/**"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [{ group: BRAND_PATHS, message: "components/ui must not import components/brand. Brand art lives outside the primitives." }] }],
    },
  },
  {
    files: ["app/**", "features/**", "lib/**"],
    ignores: BRAND_IMPORT_ALLOWLIST.map(escapeGlob),
    rules: {
      "no-restricted-imports": ["error", { patterns: [{ group: BRAND_PATHS, message: "Import components/brand only from a file listed in components/brand/allowed-importers.mjs (and say which brand moment it is)." }] }],
    },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "lib/generated/**",
  ]),
]);

export default eslintConfig;
