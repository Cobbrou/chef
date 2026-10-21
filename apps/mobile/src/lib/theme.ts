import { Platform, StyleSheet } from "react-native";

export const colors = {
  background: "#0a0a0a",
  card: "#171717",
  muted: "#262626",
  mutedForeground: "#a1a1a1",
  faint: "#808080",
  foreground: "#fafafa",
  border: "rgba(255,255,255,0.10)",
  borderSoft: "rgba(255,255,255,0.07)",
  input: "rgba(255,255,255,0.15)",
  primary: "#615fff",
  primaryForeground: "#eef2ff",
  destructive: "#ff6467",
  destructiveInk: "#ff9a9c",
  destructiveTint: "rgba(255,100,103,0.13)",
  success: "#00d492",
  successInk: "#5ee5b4",
  successTint: "rgba(0,212,146,0.12)",
  warning: "#ffb900",
  warningInk: "#ffd166",
  warningTint: "rgba(255,185,0,0.11)",
  info: "#00bcff",
} as const;

export const radius = { sm: 6, md: 8, lg: 10, xl: 14 } as const;

export const fonts = {
  mono: Platform.select({ ios: "Menlo", android: "monospace", default: "ui-monospace, monospace" }),
} as const;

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
  mono: { color: colors.mutedForeground, fontSize: 12, fontFamily: fonts.mono },
});
