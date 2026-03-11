import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "var(--background)",
        foreground: "var(--foreground)",
        brand: {
          DEFAULT: "#D56001",
          dark: "#A84A01",
          deep: "#7A3600",
          light: "#E8832E",
          pale: "#FDE8D0",
        },
        ink: "#1A1108",
        paper: "#FDFAF6",
        subtle: "#F5ECE0",
      },
      fontFamily: {
        "bn-serif": ["var(--font-bn-serif)", "serif"],
        "bn-sans": ["var(--font-bn-sans)", "sans-serif"],
        "en-serif": ["var(--font-en-serif)", "serif"],
        "en-display": ["var(--font-en-display)", "serif"],
        ui: ["var(--font-ui)", "sans-serif"],
      },
    },
  },
  plugins: [],
};
export default config;
