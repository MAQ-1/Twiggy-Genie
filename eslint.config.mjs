import { defineConfig, globalIgnores } from "eslint/config";
import next from "eslint-config-next/core-web-vitals";
import ts from "eslint-config-next/typescript";

export default defineConfig([...next, ...ts, globalIgnores([".agents/**", ".local/**", ".next/**", "next-env.d.ts", "1797832421911-twiggy_genie_v1/**"])]);
