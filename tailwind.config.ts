import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        display: ["var(--font-display)", "serif"],
        body: ["var(--font-body)", "sans-serif"],
      },
      colors: {
        "brand-green": "#0D6E4B",
        "brand-green-light": "#10855B",
        "brand-gold": "#C8952A",
        "brand-gold-light": "#E5AF47",
        surface: "#FAFAF8",
        "surface-2": "#F3F2EE",
        border: "#E2DDD5",
        text: "#1A1714",
        "text-muted": "#6B6560",
      },
      borderRadius: {
        "2xl": "16px",
        "3xl": "24px",
      },
      boxShadow: {
        card: "0 2px 12px rgba(0,0,0,0.06)",
        "card-hover": "0 8px 24px rgba(0,0,0,0.10)",
        green: "0 4px 20px rgba(13, 110, 75, 0.25)",
      },
      animation: {
        "fade-in": "fadeIn 0.4s ease forwards",
        "slide-up": "slideUp 0.4s ease forwards",
        "pulse-slow": "pulse 3s ease-in-out infinite",
        countdown: "countdownShrink 1s linear forwards",
      },
      keyframes: {
        fadeIn: {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        slideUp: {
          from: { opacity: "0", transform: "translateY(16px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
      },
      spacing: {
        '1/8': '12.5%',
        '3/8': '37.5%',
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
};

export default config;
