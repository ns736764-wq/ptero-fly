import type { Config } from "tailwindcss";

export default {
  content: ["./app/**/*.{js,ts,jsx,tsx,mdx}", "./components/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: { extend: { colors: { ink: "#08090d", panel: "#11131a", line: "#252833", electric: "#9b6cff" } } },
  plugins: [],
} satisfies Config;
