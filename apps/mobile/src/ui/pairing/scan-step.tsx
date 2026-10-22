import { type BarcodeScanningResult, CameraView, useCameraPermissions } from "expo-camera";
import * as Linking from "expo-linking";
import { useEffect, useRef, useState } from "react";
import { AppState, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors, fonts, radius } from "../../lib/theme";
import { type PairingTarget, readScannedCode } from "../../model/pairing-input";
import { Icon, type IconName } from "../icons";
import { ActionButton, Heading, Mark } from "./parts";

type Camera = "checking" | "ready" | "denied" | "unavailable";

function IconButton({
  icon,
  label,
  onPress,
  active = false,
}: {
  readonly icon: IconName;
  readonly label: string;
  readonly onPress: () => void;
  readonly active?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
    >
      <View style={[styles.iconFill, active && styles.iconFillActive]}>
        <Icon name={icon} size={icon === "x" ? 20 : 19} color={colors.foreground} />
      </View>
    </Pressable>
  );
}

function Viewfinder() {
  return (
    <View style={styles.viewfinder} accessibilityElementsHidden>
      <View style={[styles.corner, styles.topLeft]} />
      <View style={[styles.corner, styles.topRight]} />
      <View style={[styles.corner, styles.bottomLeft]} />
      <View style={[styles.corner, styles.bottomRight]} />
    </View>
  );
}

function ForeignCode({ data }: { readonly data: string }) {
  const shown = data.length > 64 ? `${data.slice(0, 63)}…` : data;

  return (
    <View style={styles.banner} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <View style={styles.bannerIcon}>
        <Icon name="circle-alert" size={20} color={colors.destructive} />
      </View>
      <View style={styles.flex}>
        <Text style={styles.bannerTitle}>This isn't a Chef pairing code</Text>
        <Text style={styles.bannerBody}>
          It opens <Text style={styles.monoStrong}>{shown}</Text>
          {/^exps?:\/\//.test(data) ? ", the Expo dev server" : ""}. The Chef code is under
          Settings, Devices on the Mac.
        </Text>
      </View>
    </View>
  );
}

function CameraBlocked({ camera }: { readonly camera: "denied" | "unavailable" }) {
  return (
    <View style={styles.blocked}>
      <Heading
        mark={<Mark icon="camera-off" />}
        title={camera === "denied" ? "Camera access is off" : "No camera here"}
        lead={
          camera === "denied"
            ? "Chef uses the camera only to read pairing codes. Turn it on in Settings, or pair without it below."
            : "Chef can't use a camera on this device. Pair without it below."
        }
      />
      {camera === "denied" ? (
        <View style={styles.blockedAction}>
          <ActionButton label="Open Settings" onPress={() => void Linking.openSettings()} />
        </View>
      ) : null}
    </View>
  );
}

export function ScanStep({
  onTarget,
  onPaste,
  onManual,
  onClose,
}: {
  readonly onTarget: (target: PairingTarget) => void;
  readonly onPaste: () => void;
  readonly onManual: () => void;
  readonly onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission, readPermission] = useCameraPermissions();
  const [available, setAvailable] = useState<boolean | null>(Platform.OS === "web" ? null : true);
  const [mountFailed, setMountFailed] = useState(false);
  const [torch, setTorch] = useState(false);
  const [foreign, setForeign] = useState<string | null>(null);
  const [request, setRequest] = useState<"idle" | "asking" | "done">("idle");
  const handled = useRef(false);

  useEffect(() => {
    if (Platform.OS !== "web") return;
    void CameraView.isAvailableAsync()
      .catch(() => false)
      .then(setAvailable);
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void readPermission();
    });

    return () => subscription.remove();
  }, [readPermission]);

  useEffect(() => {
    if (request !== "idle" || !available || !permission) return;
    if (permission.granted || !permission.canAskAgain) return;
    setRequest("asking");
    void requestPermission()
      .catch(() => null)
      .then(() => setRequest("done"));
  }, [request, available, permission, requestPermission]);

  const camera: Camera =
    available === false || mountFailed
      ? "unavailable"
      : available === null || !permission
        ? "checking"
        : permission.granted
          ? "ready"
          : request !== "done" && permission.canAskAgain
            ? "checking"
            : Platform.OS === "web"
              ? "unavailable"
              : "denied";

  const scanned = ({ data }: BarcodeScanningResult) => {
    if (handled.current) return;
    const code = readScannedCode(data);

    if (code.kind === "foreign") {
      setForeign((current) => (current === code.data ? current : code.data));

      return;
    }

    handled.current = true;
    onTarget(code.target);
  };

  return (
    <View style={styles.screen}>
      {camera === "ready" ? (
        <CameraView
          style={StyleSheet.absoluteFill}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
          onBarcodeScanned={scanned}
          enableTorch={torch}
          onMountError={() => setMountFailed(true)}
        />
      ) : null}
      <View style={[styles.nav, { marginTop: insets.top }]}>
        <IconButton icon="x" label="Close" onPress={onClose} />
        <Text accessibilityRole="header" style={styles.navTitle}>
          Add environment
        </Text>
        {camera === "ready" ? (
          <IconButton
            icon="flashlight"
            label={torch ? "Turn off the flashlight" : "Turn on the flashlight"}
            active={torch}
            onPress={() => setTorch((on) => !on)}
          />
        ) : (
          <View style={styles.iconButton} />
        )}
      </View>
      <View style={styles.middle}>
        {camera === "denied" || camera === "unavailable" ? (
          <CameraBlocked camera={camera} />
        ) : (
          <View style={styles.finderArea}>
            <Viewfinder />
            {camera === "ready" && !foreign ? (
              <View style={styles.hint}>
                <Text style={styles.hintLabel}>Point at the QR code</Text>
              </View>
            ) : null}
          </View>
        )}
        {foreign && camera === "ready" ? <ForeignCode data={foreign} /> : null}
      </View>
      <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) + 12 }]}>
        <Text style={styles.sheetTitle}>Scan the code on your computer</Text>
        <Text style={styles.sheetBody}>
          In Chef on the Mac: Settings, Devices, Pair a device. On a server, the daemon's{" "}
          <Text style={styles.monoStrong}>pair-link</Text> prints one.
        </Text>
        <View style={styles.sheetActions}>
          <View style={styles.flex}>
            <ActionButton
              variant="raised"
              icon="clipboard-paste"
              label="Paste link"
              onPress={onPaste}
            />
          </View>
          <View style={styles.flex}>
            <ActionButton
              variant="raised"
              icon="keyboard"
              label="Enter by hand"
              onPress={onManual}
            />
          </View>
        </View>
      </View>
    </View>
  );
}

const cornerSize = 46;
const cornerStroke = 5;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#000" },
  flex: { flex: 1 },
  pressed: { opacity: 0.7 },
  nav: {
    height: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 10,
  },
  navTitle: { color: colors.foreground, fontSize: 17, fontWeight: "600" },
  iconButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  iconFill: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.muted,
    alignItems: "center",
    justifyContent: "center",
  },
  iconFillActive: { backgroundColor: colors.foreground },
  middle: { flex: 1 },
  finderArea: { flex: 1, alignItems: "center", justifyContent: "center", gap: 24 },
  viewfinder: { width: 232, height: 232 },
  corner: { position: "absolute", width: cornerSize, height: cornerSize, borderColor: "#fff" },
  topLeft: {
    top: 0,
    left: 0,
    borderTopWidth: cornerStroke,
    borderLeftWidth: cornerStroke,
    borderTopLeftRadius: 20,
  },
  topRight: {
    top: 0,
    right: 0,
    borderTopWidth: cornerStroke,
    borderRightWidth: cornerStroke,
    borderTopRightRadius: 20,
  },
  bottomLeft: {
    bottom: 0,
    left: 0,
    borderBottomWidth: cornerStroke,
    borderLeftWidth: cornerStroke,
    borderBottomLeftRadius: 20,
  },
  bottomRight: {
    bottom: 0,
    right: 0,
    borderBottomWidth: cornerStroke,
    borderRightWidth: cornerStroke,
    borderBottomRightRadius: 20,
  },
  hint: {
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 16,
    backgroundColor: "rgba(0,0,0,0.72)",
    justifyContent: "center",
  },
  hintLabel: { color: "#fff", fontSize: 14, fontWeight: "500" },
  banner: {
    position: "absolute",
    top: 8,
    left: 16,
    right: 16,
    flexDirection: "row",
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
  },
  bannerIcon: { marginTop: 1 },
  bannerTitle: { color: colors.foreground, fontSize: 15, lineHeight: 20, fontWeight: "600" },
  bannerBody: { color: colors.mutedForeground, fontSize: 14, lineHeight: 19, marginTop: 3 },
  monoStrong: { color: colors.foreground, fontFamily: fonts.mono, fontSize: 13 },
  blocked: { paddingTop: 70, paddingHorizontal: 4 },
  blockedAction: { paddingHorizontal: 20, marginTop: 22 },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 22,
    paddingHorizontal: 20,
  },
  sheetTitle: {
    color: colors.foreground,
    fontSize: 20,
    lineHeight: 26,
    fontWeight: "600",
    letterSpacing: -0.2,
  },
  sheetBody: { color: colors.mutedForeground, fontSize: 15, lineHeight: 21, marginTop: 6 },
  sheetActions: { flexDirection: "row", gap: 10, marginTop: 18 },
});
