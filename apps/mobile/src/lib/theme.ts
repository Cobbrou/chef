import { StyleSheet } from "react-native";

export const colors = {
  background: "#0a0a0a",
  card: "#171717",
  muted: "#262626",
  mutedForeground: "#a1a1a1",
  foreground: "#fafafa",
  border: "rgba(255,255,255,0.10)",
  input: "rgba(255,255,255,0.15)",
  primary: "#615fff",
  primaryForeground: "#eef2ff",
  destructive: "#ff6467",
  success: "#00d492",
  warning: "#ffb900",
  info: "#00bcff",
} as const;

export const radius = { sm: 6, md: 8, lg: 10, xl: 14 } as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;

export const text = StyleSheet.create({
  title: { color: colors.foreground, fontSize: 17, fontWeight: "600" },
  body: { color: colors.foreground, fontSize: 15, lineHeight: 21 },
  muted: { color: colors.mutedForeground, fontSize: 13 },
  label: {
    color: colors.mutedForeground,
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  mono: { color: colors.mutedForeground, fontSize: 12, fontFamily: "monospace" },
});
