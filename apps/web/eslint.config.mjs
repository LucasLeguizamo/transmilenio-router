import js from "@eslint/js";
import next from "@next/eslint-plugin-next";
import hooks from "eslint-plugin-react-hooks";
import ts from "typescript-eslint";

export default ts.config(
	{ ignores: [".next/**", "next-env.d.ts"] },
	js.configs.recommended,
	...ts.configs.recommended,
	next.configs["core-web-vitals"],
	hooks.configs.flat["recommended-latest"],
);
