import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{js,ts,jsx,tsx,mdx}", "./components/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        forest: "#176b52",
        mint: "#e5f4ed",
        ink: "#14251e",
      },
      boxShadow: {
        card: "0 12px 30px rgba(20, 37, 30, 0.08)",
      },
    },
  },
  plugins: [],
};

export default config;
