/** @type {import('tailwindcss').Config} */
// Finsight "soft minimal" palette: warm white and beige grounds, one muted sage accent.
// Every text colour here passes WCAG AA (4.5:1) on canvas, sand and beige.
export default {
  content: ["./index.html", "./src/**/*.{js,jsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#FAF7F2",        // page ground
        sand: "#F5F0E8",          // sidebar
        beige: { DEFAULT: "#F2ECE3", deep: "#EAE3D8" },
        line: { DEFAULT: "#E9E2D7", strong: "#DDD4C5" },
        ink: { DEFAULT: "#26231F", soft: "#3F3A33" },
        muted: "#6B6358",
        sage: { DEFAULT: "#4E6B5A", dark: "#3E5848", soft: "#E6EDE8", ring: "#B9C9BE" },
        honey: { soft: "#F6ECD9", ink: "#6E4A10" },   // warnings
        clay: { soft: "#F7E5E0", ink: "#9B3D2E" },    // errors, destructive
        mist: { soft: "#E9EDF3", ink: "#38475C" },    // general-knowledge answers
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      boxShadow: {
        soft: "0 1px 2px rgba(38,35,31,0.04), 0 6px 20px -8px rgba(38,35,31,0.10)",
        lift: "0 2px 4px rgba(38,35,31,0.04), 0 16px 40px -12px rgba(38,35,31,0.18)",
        inset: "inset 0 0 0 1px rgba(38,35,31,0.06)",
      },
      keyframes: {
        "fade-up": { from: { opacity: "0", transform: "translateY(6px)" }, to: { opacity: "1", transform: "none" } },
        "fade-in": { from: { opacity: "0" }, to: { opacity: "1" } },
        "slide-in": { from: { opacity: "0", transform: "translateX(12px)" }, to: { opacity: "1", transform: "none" } },
        breathe: { "0%, 80%, 100%": { opacity: "0.25", transform: "scale(0.85)" }, "40%": { opacity: "1", transform: "scale(1)" } },
      },
      animation: {
        "fade-up": "fade-up 320ms cubic-bezier(0.2, 0.7, 0.2, 1) both",
        "fade-in": "fade-in 240ms ease-out both",
        "slide-in": "slide-in 280ms cubic-bezier(0.2, 0.7, 0.2, 1) both",
        breathe: "breathe 1.4s ease-in-out infinite",
      },
      transitionTimingFunction: { soft: "cubic-bezier(0.2, 0.7, 0.2, 1)" },
    },
  },
  plugins: [],
};
