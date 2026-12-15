import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#F5F5F7",
        surface: "#FFFFFF",
        ink: "#1D1D1F",
        muted: "#6E6E73",
        hairline: "#D2D2D7",
        accent: "#0071E3",
        emergency: "#D92D20",
        success: "#248A3D",
        warning: "#B7791F",
        obsidian: "#111318",
      },
      fontFamily: {
        sans: ["var(--font-inter)", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
