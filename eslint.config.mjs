import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  ...nextVitals,
  ...nextTs,
  { ignores: ["out/**", ".next/**", "node_modules/**", ".wrangler/**", "src/generated/**", "next-env.d.ts"] },
  {
    rules: {
      // Raw <img> is intentional: static export, explicit dimensions, see docs/DECISIONS.md D-006.
      "@next/next/no-img-element": "off",
    },
  },
];

export default config;
