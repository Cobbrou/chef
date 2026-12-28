import type { DaemonSafeMode } from "@chef/domain";
import { StyleSheet, View } from "react-native";

import { Button } from "../ui/controls";
import { Banner } from "../ui/feedback";
import { safeModeText } from "./plugin-state";
import type { Market } from "./use-marketplace";

export function SafeModeBanner({
  market,
  safeMode,
  server,
  editable,
}: {
  readonly market: Market;
  readonly safeMode: DaemonSafeMode;
  readonly server: string;
  readonly editable: boolean;
}) {
  return (
    <View style={styles.banner}>
      <Banner
        tone="warn"
        icon="warning"
        title={`Plug-ins are off on ${server}`}
        detail={safeModeText(safeMode, server)}
      />
      {editable && safeMode.reason === "failed-start" ? (
        <Button
          label="Turn plug-ins back on"
          tone="secondary"
          busy={market.pending === "safe-mode"}
          onPress={() =>
            void market.run("safe-mode", { type: "set-plugin-safe-mode", on: false }, "plugins")
          }
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { paddingHorizontal: 16, paddingBottom: 12, gap: 8 },
});
