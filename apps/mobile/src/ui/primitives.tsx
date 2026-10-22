import type { TransportState } from "@chef/client-runtime/connection";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { colors, radius, space, text } from "../lib/theme";

const stateColors: Record<TransportState, string> = {
  idle: colors.mutedForeground,
  connecting: colors.warning,
  connected: colors.success,
  offline: colors.mutedForeground,
  incompatible: colors.destructive,
  unauthorized: colors.destructive,
  revoked: colors.destructive,
};

const stateLabels: Record<TransportState, string> = {
  idle: "Idle",
  connecting: "Connecting",
  connected: "Online",
  offline: "Offline",
  incompatible: "Update needed",
  unauthorized: "Token refused",
  revoked: "Device removed",
};

export function StatusDot({ color }: { readonly color: string }) {
  return <View style={[styles.dot, { backgroundColor: color }]} />;
}

export function TransportBadge({ state }: { readonly state: TransportState }) {
  return (
    <View style={styles.badge}>
      <StatusDot color={stateColors[state]} />
      <Text style={text.muted}>{stateLabels[state]}</Text>
    </View>
  );
}

export function Card({ children }: { readonly children: ReactNode }) {
  return <View style={styles.card}>{children}</View>;
}

export function Button({
  label,
  onPress,
  variant = "primary",
  busy = false,
  disabled = false,
}: {
  readonly label: string;
  readonly onPress: () => void;
  readonly variant?: "primary" | "secondary" | "destructive";
  readonly busy?: boolean;
  readonly disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [
        styles.button,
        variant === "secondary" && styles.secondary,
        variant === "destructive" && styles.destructive,
        (pressed || disabled) && styles.dimmed,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={colors.primaryForeground} />
      ) : (
        <Text style={[styles.buttonLabel, variant === "secondary" && styles.secondaryLabel]}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

export function Empty({ title, body }: { readonly title: string; readonly body: string }) {
  return (
    <View style={styles.empty}>
      <Text style={text.title}>{title}</Text>
      <Text style={[text.muted, styles.centered]}>{body}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  dot: { width: 8, height: 8, borderRadius: 4 },
  badge: { flexDirection: "row", alignItems: "center", gap: space.xs },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.lg,
    padding: space.md,
    gap: space.sm,
  },
  button: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  secondary: {
    backgroundColor: colors.muted,
    borderColor: colors.border,
    borderWidth: StyleSheet.hairlineWidth,
  },
  destructive: { backgroundColor: colors.destructive },
  dimmed: { opacity: 0.6 },
  buttonLabel: { color: colors.primaryForeground, fontSize: 15, fontWeight: "600" },
  secondaryLabel: { color: colors.foreground },
  empty: { alignItems: "center", gap: space.sm, padding: space.xl },
  centered: { textAlign: "center" },
});
