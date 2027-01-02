import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { SectionHeader } from "./list";

export function ActivityLogView({ children }: { readonly children: ReactNode }) {
  return (
    <>
      <SectionHeader title="Agent work" />
      <View style={styles.rows}>{children}</View>
    </>
  );
}

const styles = StyleSheet.create({
  rows: { paddingHorizontal: 16, paddingBottom: 16, gap: 8 },
});
