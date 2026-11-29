import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class", '[data-theme="dark"]'],
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: "var(--brand-primary)", hover: "var(--brand-hover)", active: "var(--brand-active)", light: "var(--brand-light)", subtle: "var(--brand-subtle)", secondary: "var(--brand-secondary)", accent: "var(--brand-accent)" },
        bg: "var(--background)", surface: "var(--surface)", "surface-2": "var(--surface-secondary)",
        hairline: "var(--border)", strong: "var(--border-strong)",
        ink: "var(--text-primary)", body: "var(--text-secondary)", muted: "var(--text-muted)",
        success: "var(--color-success)", warning: "var(--color-warning)", danger: "var(--color-danger)", info: "var(--color-info)",
      },
      fontFamily: { sans: ["var(--font-primary)"], mono: ["var(--font-mono)"] },
      borderRadius: { xl2: "20px" },
      boxShadow: { xs: "var(--shadow-xs)", sm: "var(--shadow-sm)", md: "var(--shadow-md)", lg: "var(--shadow-lg)", focus: "var(--shadow-focus)" },
      maxWidth: { content: "1440px" },
      transitionTimingFunction: { standard: "cubic-bezier(.2,0,0,1)" },
    },
  },
  plugins: [],
};
export default config;
