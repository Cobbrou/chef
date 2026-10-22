import { routeSendsTokenInClear } from "@chef/client-runtime/links";
import { type ReactNode, useState } from "react";
import { Platform, StyleSheet, Text, TextInput, type TextInputProps, View } from "react-native";

import { colors, fonts, radius } from "../../lib/theme";
import { overlayDomains } from "../../model/pairing";
import {
  type PairingTarget,
  readAddress,
  readCredential,
  readPairingLink,
} from "../../model/pairing-input";
import { Icon, type IconName } from "../icons";
import { ActionButton, Heading, StepScreen } from "./parts";

function Field({
  label,
  help,
  error,
  errorIcon = "circle-alert",
  ...input
}: TextInputProps & {
  readonly label: string;
  readonly help?: ReactNode;
  readonly error?: string | null;
  readonly errorIcon?: IconName;
}) {
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        {...input}
        accessibilityLabel={label}
        placeholderTextColor={colors.faint}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        onFocus={(event) => {
          setFocused(true);
          input.onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          input.onBlur?.(event);
        }}
        style={[
          styles.input,
          input.style,
          focused && styles.inputFocused,
          error && styles.inputError,
        ]}
      />
      {error ? (
        <View style={styles.errorRow} accessibilityLiveRegion="polite">
          <View style={styles.errorIcon}>
            <Icon name={errorIcon} size={16} color={colors.destructiveInk} />
          </View>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : help ? (
        <Text style={styles.help}>{help}</Text>
      ) : null}
    </View>
  );
}

const unsafeMessage =
  "Plain http would send the code in clear on this network. It's only allowed on NetBird or Tailscale (100.64.0.0/10, *.ts.net, *.netbird.cloud) and localhost. Use the Mac's NetBird address, or https.";

export function ManualStep({
  initialAddress,
  initialCode,
  busy,
  onBack,
  onSubmit,
}: {
  readonly initialAddress: string;
  readonly initialCode: string;
  readonly busy: boolean;
  readonly onBack: () => void;
  readonly onSubmit: (target: PairingTarget) => void;
}) {
  const [address, setAddress] = useState(initialAddress);
  const [code, setCode] = useState(initialCode);
  const [problem, setProblem] = useState<"address" | "code" | null>(null);
  const url = readAddress(address);
  const unsafe = url !== null && routeSendsTokenInClear({ url }, overlayDomains);

  const submit = () => {
    const credential = readCredential(code);

    if (!url) setProblem("address");
    else if (!credential) setProblem("code");
    else onSubmit({ url, credential });
  };

  return (
    <StepScreen
      back={{ label: "Scan", onPress: onBack }}
      footer={<ActionButton label="Continue" busy={busy} disabled={unsafe} onPress={submit} />}
    >
      <Heading title="Enter by hand" lead="Type what the Mac shows under the QR code." />
      <View style={styles.form}>
        <Field
          label="Address"
          value={address}
          onChangeText={(value) => {
            setAddress(value);
            setProblem(null);
          }}
          placeholder="100.92.41.17:8787"
          keyboardType="url"
          textContentType="URL"
          returnKeyType="next"
          errorIcon={unsafe ? "lock" : "circle-alert"}
          error={
            unsafe
              ? unsafeMessage
              : problem === "address"
                ? "Enter the address the Mac shows, like 100.92.41.17:8787."
                : null
          }
          help="Plain http only on NetBird, Tailscale or localhost. Anywhere else, an https URL."
        />
        <Field
          label="Code or token"
          value={code}
          onChangeText={(value) => {
            setCode(value);
            setProblem(null);
          }}
          placeholder="7KQM-4XPD"
          textContentType="oneTimeCode"
          style={readCredential(code)?.kind === "token" ? null : styles.code}
          onBlur={() => {
            const credential = readCredential(code);

            if (credential?.kind === "code") setCode(credential.code);
          }}
          returnKeyType="go"
          onSubmitEditing={() => !unsafe && submit()}
          error={
            problem === "code"
              ? "Enter the 8-character code, like 7KQM-4XPD, or the daemon's full token."
              : null
          }
          help={
            unsafe ? null : (
              <>
                The 8-character code from the Mac, or the daemon's{" "}
                <Text style={styles.mono}>CHEF_DAEMON_TOKEN</Text>.
              </>
            )
          }
        />
      </View>
    </StepScreen>
  );
}

export function PasteStep({
  busy,
  onBack,
  onSubmit,
}: {
  readonly busy: boolean;
  readonly onBack: () => void;
  readonly onSubmit: (target: PairingTarget) => void;
}) {
  const [link, setLink] = useState("");
  const [invalid, setInvalid] = useState(false);

  const submit = () => {
    const target = readPairingLink(link);

    if (target) onSubmit(target);
    else setInvalid(true);
  };

  return (
    <StepScreen
      back={{ label: "Scan", onPress: onBack }}
      footer={<ActionButton label="Continue" busy={busy} onPress={submit} />}
    >
      <Heading
        title="Paste link"
        lead="Copy the pairing link on the Mac, or the one pair-link prints, and paste it here."
      />
      <View style={styles.form}>
        <Field
          label="Pairing link"
          value={link}
          onChangeText={(value) => {
            setLink(value);
            setInvalid(false);
          }}
          placeholder="chef://pair?env=…#…"
          autoFocus
          keyboardType="url"
          returnKeyType="go"
          onSubmitEditing={submit}
          error={invalid ? "This isn't a chef://pair link." : null}
          help="The secret after # only ever goes to that computer."
        />
      </View>
    </StepScreen>
  );
}

const styles = StyleSheet.create({
  form: { paddingHorizontal: 16, paddingTop: 22, gap: 20 },
  field: {},
  label: {
    color: colors.mutedForeground,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500",
    paddingHorizontal: 4,
    paddingBottom: 6,
  },
  input: {
    height: 50,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.input,
    backgroundColor: colors.card,
    paddingHorizontal: 14,
    color: colors.foreground,
    fontFamily: fonts.mono,
    fontSize: 15,
    ...Platform.select({ web: { outlineStyle: "solid", outlineWidth: 0 } }),
  },
  code: { letterSpacing: 0.9 },
  inputFocused: { borderColor: "#8a8a8a" },
  inputError: { borderColor: "rgba(255,100,103,0.75)" },
  help: {
    color: colors.mutedForeground,
    fontSize: 13,
    lineHeight: 18,
    paddingHorizontal: 4,
    paddingTop: 6,
  },
  mono: { fontFamily: fonts.mono, fontSize: 12 },
  errorRow: { flexDirection: "row", gap: 8, paddingHorizontal: 4, paddingTop: 8 },
  errorIcon: { marginTop: 1 },
  errorText: { flex: 1, color: colors.destructiveInk, fontSize: 13, lineHeight: 18 },
});
