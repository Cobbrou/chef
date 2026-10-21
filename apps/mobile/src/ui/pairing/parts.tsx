import { Children, Fragment, type ReactNode, useEffect, useRef } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors, radius } from "../../lib/theme";
import { Icon, type IconName } from "../icons";

export function FadeIn({ children }: { readonly children: ReactNode }) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let cancelled = false;

    void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (cancelled) return;
      if (reduced) progress.setValue(1);
      else Animated.timing(progress, { toValue: 1, duration: 160, useNativeDriver: true }).start();
    });

    return () => {
      cancelled = true;
    };
  }, [progress]);

  return (
    <Animated.View
      style={[
        styles.fill,
        {
          opacity: progress,
          transform: [
            { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

export function BackButton({
  label,
  onPress,
}: {
  readonly label: string;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Back to ${label}`}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.back, pressed && styles.pressed]}
    >
      <Icon name="chevron-left" size={28} color={colors.foreground} />
      <Text style={styles.backLabel}>{label}</Text>
    </Pressable>
  );
}

export function StepScreen({
  back,
  children,
  footer,
}: {
  readonly back?: { readonly label: string; readonly onPress: () => void };
  readonly children: ReactNode;
  readonly footer?: ReactNode;
}) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.nav}>{back ? <BackButton {...back} /> : null}</View>
      <ScrollView
        style={styles.fill}
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
      {footer ? (
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) + 8 }]}>
          {footer}
        </View>
      ) : null}
    </View>
  );
}

export function Heading({
  title,
  lead,
  mark,
}: {
  readonly title: string;
  readonly lead?: ReactNode;
  readonly mark?: ReactNode;
}) {
  return (
    <View style={styles.heading}>
      {mark ? <View style={styles.markSpace}>{mark}</View> : null}
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {lead ? <Text style={styles.lead}>{lead}</Text> : null}
    </View>
  );
}

const markTones = {
  neutral: { backgroundColor: colors.muted, color: colors.foreground },
  ok: { backgroundColor: colors.successTint, color: colors.success },
  bad: { backgroundColor: colors.destructiveTint, color: colors.destructive },
  warn: { backgroundColor: colors.warningTint, color: colors.warning },
} as const;

export function Mark({
  icon,
  tone = "neutral",
}: {
  readonly icon: IconName;
  readonly tone?: keyof typeof markTones;
}) {
  const { backgroundColor, color } = markTones[tone];

  return (
    <View style={[styles.mark, { backgroundColor }]}>
      <Icon name={icon} size={tone === "ok" ? 28 : 26} color={color} />
    </View>
  );
}

export function Group({
  children,
  indent = false,
}: {
  readonly children: ReactNode;
  readonly indent?: boolean;
}) {
  const rows = Children.toArray(children).filter(Boolean);

  return (
    <View style={styles.group}>
      {rows.map((row, index) => (
        <Fragment key={index}>
          {index > 0 ? <View style={[styles.separator, indent && styles.indented]} /> : null}
          {row}
        </Fragment>
      ))}
    </View>
  );
}

export function GroupHeader({ children }: { readonly children: string }) {
  return <Text style={styles.groupHeader}>{children}</Text>;
}

export function DetailRow({
  label,
  children,
  onPress,
  accessibilityLabel,
}: {
  readonly label: string;
  readonly children: ReactNode;
  readonly onPress?: () => void;
  readonly accessibilityLabel?: string;
}) {
  const content = (
    <>
      <Text style={styles.rowLabel}>{label}</Text>
      <View style={styles.rowValue}>
        {children}
        {onPress ? <Icon name="chevron-right" size={16} color={colors.faint} /> : null}
      </View>
    </>
  );

  return onPress ? (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      {content}
    </Pressable>
  ) : (
    <View style={styles.row}>{content}</View>
  );
}

export function ActionButton({
  label,
  onPress,
  icon,
  variant = "primary",
  busy = false,
  disabled = false,
}: {
  readonly label: string;
  readonly onPress: () => void;
  readonly icon?: IconName;
  readonly variant?: "primary" | "ghost" | "raised";
  readonly busy?: boolean;
  readonly disabled?: boolean;
}) {
  const color = variant === "primary" ? colors.primaryForeground : colors.foreground;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || busy, busy }}
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [
        styles.button,
        styles[variant],
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={color} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={18} color={color} /> : null}
          <Text style={[styles.buttonLabel, { color }]}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

const pillTones = {
  ok: { backgroundColor: colors.successTint, color: colors.successInk },
  bad: { backgroundColor: colors.destructiveTint, color: colors.destructiveInk },
  warn: { backgroundColor: colors.warningTint, color: colors.warningInk },
  neutral: { backgroundColor: colors.muted, color: colors.mutedForeground },
} as const;

export function Pill({
  label,
  tone,
  dot = false,
}: {
  readonly label: string;
  readonly tone: keyof typeof pillTones;
  readonly dot?: boolean;
}) {
  const { backgroundColor, color } = pillTones[tone];

  return (
    <View style={[styles.pill, { backgroundColor }]}>
      {dot ? <View style={[styles.pillDot, { backgroundColor: color }]} /> : null}
      <Text style={[styles.pillLabel, { color }]}>{label}</Text>
    </View>
  );
}

export const pairingStyles = StyleSheet.create({
  primaryText: { color: colors.foreground, fontSize: 16, lineHeight: 21 },
  valueText: { color: colors.foreground, fontSize: 15, flexShrink: 1, textAlign: "right" },
  small: { color: colors.mutedForeground, fontSize: 13, lineHeight: 18 },
});

const styles = StyleSheet.create({
  fill: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.background },
  nav: { height: 44, flexDirection: "row", alignItems: "center", paddingHorizontal: 6 },
  back: { flexDirection: "row", alignItems: "center", height: 44, paddingRight: 10 },
  backLabel: { color: colors.foreground, fontSize: 17 },
  pressed: { opacity: 0.7 },
  body: { paddingBottom: 24 },
  footer: { paddingHorizontal: 20, paddingTop: 12, gap: 10 },
  heading: { paddingHorizontal: 20, paddingTop: 8 },
  markSpace: { marginBottom: 18 },
  title: {
    color: colors.foreground,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: "600",
    letterSpacing: -0.5,
  },
  lead: { color: colors.mutedForeground, fontSize: 15, lineHeight: 21, marginTop: 6 },
  mark: {
    width: 56,
    height: 56,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  group: {
    marginHorizontal: 16,
    marginTop: 8,
    backgroundColor: colors.card,
    borderRadius: radius.xl,
    overflow: "hidden",
  },
  separator: { height: 1, backgroundColor: colors.borderSoft, marginLeft: 16 },
  indented: { marginLeft: 48 },
  groupHeader: {
    color: colors.mutedForeground,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500",
    paddingHorizontal: 32,
    paddingTop: 16,
    paddingBottom: 2,
  },
  row: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 7,
    paddingLeft: 16,
    paddingRight: 14,
  },
  rowPressed: { backgroundColor: colors.muted },
  rowLabel: { color: colors.mutedForeground, fontSize: 15 },
  rowValue: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 4,
  },
  button: {
    height: 50,
    borderRadius: radius.lg,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 12,
  },
  primary: { backgroundColor: colors.primary, borderColor: "transparent" },
  ghost: { backgroundColor: "transparent", borderColor: colors.input },
  raised: { backgroundColor: colors.muted, borderColor: colors.border },
  disabled: { opacity: 0.45 },
  buttonLabel: { fontSize: 16, fontWeight: "600" },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    height: 24,
    paddingHorizontal: 8,
    borderRadius: 12,
  },
  pillDot: { width: 6, height: 6, borderRadius: 3 },
  pillLabel: { fontSize: 12, fontWeight: "500" },
});
