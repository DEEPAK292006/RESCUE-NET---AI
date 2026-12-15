export const colors = {
  background: "#F5F5F7",
  surface: "#FFFFFF",
  surfaceMuted: "#F9FAFB",
  darkSurface: "#111318",
  textPrimary: "#1D1D1F",
  textSecondary: "#6E6E73",
  textOnDark: "#F5F5F7",
  border: "#D2D2D7",
  borderSubtle: "#E5E5EA",
  primaryBlue: "#0071E3",
  primaryBlueHover: "#0062C4",
  emergencyRed: "#D92D20",
  emergencyRedBg: "#FEF3F2",
  successGreen: "#248A3D",
  successGreenBg: "#ECFDF3",
  warningAmber: "#B7791F",
  warningAmberBg: "#FEF9EC",
  neutralBadgeBg: "#EFEFF4",
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const radii = {
  sm: 6,
  md: 8,
  lg: 10,
  xl: 12,
  pill: 9999,
} as const;

export const typography = {
  webFontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  monoFontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
  scale: {
    display: { fontSize: 40, lineHeight: 46, fontWeight: "700" },
    h1: { fontSize: 28, lineHeight: 34, fontWeight: "600" },
    h2: { fontSize: 20, lineHeight: 26, fontWeight: "600" },
    h3: { fontSize: 16, lineHeight: 22, fontWeight: "600" },
    body: { fontSize: 15, lineHeight: 22, fontWeight: "400" },
    caption: { fontSize: 13, lineHeight: 18, fontWeight: "500" },
    micro: { fontSize: 11, lineHeight: 14, fontWeight: "600" },
  },
} as const;
