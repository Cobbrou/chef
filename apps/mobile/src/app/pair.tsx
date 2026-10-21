import * as Linking from "expo-linking";
import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  View,
} from "react-native";

import { colors } from "../lib/theme";
import {
  defaultDeviceName,
  type PairedEnvironment,
  pairingApi,
  type PairingPreview,
} from "../model/pairing";
import { type PairingFailure, pairingFailure } from "../model/pairing-failure";
import {
  credentialText,
  hostAndPort,
  type PairingTarget,
  readPairingLink,
} from "../model/pairing-input";
import { ConfirmStep } from "../ui/pairing/confirm-step";
import { ManualStep, PasteStep } from "../ui/pairing/entry-steps";
import { FadeIn, Heading, StepScreen } from "../ui/pairing/parts";
import { FailureStep, SuccessStep } from "../ui/pairing/result-steps";
import { ScanStep } from "../ui/pairing/scan-step";

type Step =
  | { readonly name: "scan" }
  | { readonly name: "paste" }
  | { readonly name: "manual"; readonly address: string; readonly code: string }
  | { readonly name: "checking"; readonly target: PairingTarget }
  | { readonly name: "confirm"; readonly preview: PairingPreview }
  | { readonly name: "success"; readonly paired: PairedEnvironment }
  | {
      readonly name: "failure";
      readonly target: PairingTarget;
      readonly failure: Exclude<PairingFailure, { kind: "unsafe-address" }>;
    };

const scan: Step = { name: "scan" };

function close() {
  if (router.canGoBack()) router.back();
  else router.replace("/");
}

export default function PairScreen() {
  const incoming = Linking.useLinkingURL();
  const [step, setStep] = useState<Step>(scan);
  const [busy, setBusy] = useState(false);
  const [deviceName, setDeviceName] = useState(defaultDeviceName);
  const request = useRef(0);
  const openedLink = useRef<string | null>(null);

  const go = useCallback((next: Step) => {
    request.current += 1;
    setBusy(false);
    setStep(next);
  }, []);

  const edit = useCallback(
    (target: PairingTarget) =>
      go({ name: "manual", address: target.url, code: credentialText(target.credential) }),
    [go],
  );

  const fail = useCallback(
    (target: PairingTarget, cause: unknown) => {
      const failure = pairingFailure(cause);

      if (failure.kind === "unsafe-address") edit(target);
      else go({ name: "failure", target, failure });
    },
    [edit, go],
  );

  const preview = useCallback(
    async (target: PairingTarget, waitOnScreen: boolean) => {
      if (waitOnScreen) go({ name: "checking", target });
      const id = ++request.current;
      setBusy(true);

      try {
        const answer = await pairingApi.preview(target);

        if (id !== request.current) return;
        if (answer.deviceName) setDeviceName(answer.deviceName);
        go({ name: "confirm", preview: answer });
      } catch (cause) {
        if (id === request.current) fail(target, cause);
      }
    },
    [fail, go],
  );

  const pair = async (answer: PairingPreview) => {
    const id = ++request.current;
    setBusy(true);

    try {
      const paired = await pairingApi.pair(answer, deviceName.trim() || defaultDeviceName());

      if (id === request.current) go({ name: "success", paired });
    } catch (cause) {
      if (id === request.current) fail(answer.target, cause);
    }
  };

  useEffect(() => {
    if (!incoming || openedLink.current === incoming) return;
    const target = readPairingLink(incoming);

    if (!target) return;
    openedLink.current = incoming;
    void preview(target, true);
  }, [incoming, preview]);

  useEffect(() => {
    if (Platform.OS !== "android") return;

    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (step.name === "scan" || step.name === "success") return false;
      go(scan);

      return true;
    });

    return () => subscription.remove();
  }, [go, step.name]);

  const toScan = () => go(scan);

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <FadeIn key={step.name}>
        {step.name === "scan" ? (
          <ScanStep
            onTarget={(target) => void preview(target, true)}
            onPaste={() => go({ name: "paste" })}
            onManual={() => go({ name: "manual", address: "", code: "" })}
            onClose={close}
          />
        ) : step.name === "paste" ? (
          <PasteStep
            busy={busy}
            onBack={toScan}
            onSubmit={(target) => void preview(target, false)}
          />
        ) : step.name === "manual" ? (
          <ManualStep
            initialAddress={step.address}
            initialCode={step.code}
            busy={busy}
            onBack={toScan}
            onSubmit={(target) => void preview(target, false)}
          />
        ) : step.name === "checking" ? (
          <StepScreen back={{ label: "Scan", onPress: toScan }}>
            <Heading
              title={`Asking ${hostAndPort(step.target.url).host}`}
              lead="Checking the code with the computer before anything is stored."
            />
            <View style={styles.spinner}>
              <ActivityIndicator color={colors.mutedForeground} />
            </View>
          </StepScreen>
        ) : step.name === "confirm" ? (
          <ConfirmStep
            preview={step.preview}
            deviceName={deviceName}
            onDeviceName={setDeviceName}
            busy={busy}
            onBack={toScan}
            onPair={() => void pair(step.preview)}
            onCancel={close}
          />
        ) : step.name === "success" ? (
          <SuccessStep
            paired={step.paired}
            onOpenThreads={() => router.dismissTo("/")}
            onDone={close}
          />
        ) : (
          <FailureStep
            failure={step.failure}
            busy={busy}
            onBack={toScan}
            onRetry={() => void preview(step.target, false)}
            onEdit={() => edit(step.target)}
            onScanAgain={toScan}
          />
        )}
      </FadeIn>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  spinner: { paddingTop: 32, alignItems: "center" },
});
