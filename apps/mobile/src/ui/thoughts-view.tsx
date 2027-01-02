import { type ReactNode, useEffect } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";

import { themed } from "../lib/theme";
import { Sheet } from "./sheet";
import { Txt } from "./text";
import { BubbleView, TranscriptBlockView } from "./transcript-view";

const cycle = 1200;
const hop = 720;
const stagger = 150;
const restAt = hop + 2 * stagger;

function TypingDot({
  clock,
  index,
}: {
  readonly clock: SharedValue<number>;
  readonly index: number;
}) {
  const styles = useStyles();

  const hopping = useAnimatedStyle(() => {
    const time = (clock.get() - index * stagger + cycle) % cycle;
    const height = time < hop ? (1 - Math.cos((2 * Math.PI * time) / hop)) / 2 : 0;

    return { opacity: 0.45 + 0.55 * height, transform: [{ translateY: -4 * height }] };
  });

  return <Animated.View style={[styles.dot, hopping]} />;
}

function TypingDots() {
  const styles = useStyles();
  const still = useReducedMotion();
  const clock = useSharedValue(restAt);

  useEffect(() => {
    if (still) return;
    clock.set(0);
    clock.set(withRepeat(withTiming(cycle, { duration: cycle, easing: Easing.linear }), -1));

    return () => cancelAnimation(clock);
  }, [clock, still]);

  return (
    <View style={styles.dots}>
      <TypingDot clock={clock} index={0} />
      <TypingDot clock={clock} index={1} />
      <TypingDot clock={clock} index={2} />
    </View>
  );
}

export function TypingBubbleView({
  working,
  onPress,
}: {
  readonly working: string;
  readonly onPress: () => void;
}) {
  const styles = useStyles();

  return (
    <TranscriptBlockView>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${working}. Show thoughts`}
        hitSlop={8}
        onPress={onPress}
        style={styles.typing}
      >
        <BubbleView>
          <TypingDots />
        </BubbleView>
      </Pressable>
    </TranscriptBlockView>
  );
}

export function ThoughtsView({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}) {
  const styles = useStyles();

  return (
    <View style={styles.thoughts}>
      <Txt variant="caption" tone="mutedForeground">
        {label}
      </Txt>
      {children}
    </View>
  );
}

export function ThoughtsSheetView({
  open,
  onClose,
  children,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly children?: ReactNode;
}) {
  const styles = useStyles();

  return (
    <Sheet open={open} title="Thoughts" onClose={onClose}>
      <View style={styles.sheet}>
        {children ?? <Txt tone="mutedForeground">Getting started…</Txt>}
      </View>
    </Sheet>
  );
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    typing: { alignSelf: "flex-start" },
    dots: { height: 24, flexDirection: "row", alignItems: "center", gap: 4 },
    dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.mutedForeground },
    sheet: { paddingHorizontal: 20, paddingBottom: 8, gap: 20 },
    thoughts: { gap: 10 },
  }),
);
