import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "var(--color-background)",
        foreground: "var(--color-foreground)",
        surface: "var(--color-surface)",
        panel: "var(--color-panel)",
        border: "var(--color-border)",
        accent: {
          DEFAULT: "var(--color-accent)",
          soft: "var(--color-accent-soft)",
          foreground: "var(--color-accent-foreground)",
        },
        positive: {
          DEFAULT: "var(--color-positive)",
          soft: "var(--color-positive-soft)",
        },
        negative: {
          DEFAULT: "var(--color-negative)",
          soft: "var(--color-negative-soft)",
        },
        warning: {
          DEFAULT: "var(--color-warning)",
          soft: "var(--color-warning-soft)",
        },
        muted: {
          DEFAULT: "var(--color-muted)",
          foreground: "var(--color-muted-foreground)",
        },
      },
      maxWidth: {
        "page-lg": "80rem",
      },
      fontFamily: {
        sans: ["Manrope", "Avenir Next", "Segoe UI", "Helvetica Neue", "sans-serif"],
        display: ["Manrope", "Avenir Next", "sans-serif"],
      },
      boxShadow: {
        glow: "0 18px 44px -32px rgba(37, 99, 235, 0.32)",
        card: "0 16px 44px -36px rgba(15, 23, 42, 0.35)",
      },
    },
  },
  plugins: [],
};

export default config;
