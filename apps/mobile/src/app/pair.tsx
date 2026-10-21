import {
  normalizeEnvironmentUrl,
  parseOverlayDomains,
  parsePairingLink,
  routeSendsTokenInClear,
} from "@chef/client-runtime/links";
import * as Linking from "expo-linking";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
} from "react-native";

import { colors, radius, space, text } from "../lib/theme";
import { environments } from "../model/environments";
import { Button, Card } from "../ui/primitives";

const overlayDomains = parseOverlayDomains(process.env.EXPO_PUBLIC_CHEF_OVERLAY_DOMAINS);

export default function PairScreen() {
  const incoming = Linking.useLinkingURL();
  const [link, setLink] = useState("");
  const [address, setAddress] = useState("");
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (incoming && parsePairingLink(incoming)) setLink(incoming);
  }, [incoming]);

  const submit = async () => {
    const fromLink = link.trim() === "" ? null : parsePairingLink(link);
    const url = normalizeEnvironmentUrl(address);
    const route = fromLink ?? (url && token.trim() !== "" ? { url, token: token.trim() } : null);

    if (!route) {
      setError(
        link.trim() === ""
          ? "Enter the daemon address and its token."
          : "This isn't a chef://pair link.",
      );

      return;
    }

    if (routeSendsTokenInClear(route, overlayDomains)) {
      setError(
        "Plain http is only allowed on a private overlay network (NetBird or Tailscale: 100.64.0.0/10, *.netbird.cloud, *.ts.net or a domain in EXPO_PUBLIC_CHEF_OVERLAY_DOMAINS) or on localhost. Otherwise use https.",
      );

      return;
    }

    setBusy(true);
    await environments.add(route, new URL(route.url).hostname);
    setBusy(false);
    router.dismissTo("/");
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Card>
          <Text style={text.title}>Pairing link</Text>
          <Text style={text.muted}>
            Paste the chef://pair link. The secret after # never leaves this phone except to the
            daemon itself.
          </Text>
          <TextInput
            value={link}
            onChangeText={setLink}
            placeholder="chef://pair?env=http://100.64.0.2:8787#…"
            placeholderTextColor={colors.mutedForeground}
            autoCapitalize="none"
            autoCorrect={false}
            style={styles.input}
          />
        </Card>
        <Text style={[text.label, styles.or]}>or by hand</Text>
        <Card>
          <TextInput
            value={address}
            onChangeText={setAddress}
            placeholder="vps.tail1234.ts.net:8787"
            placeholderTextColor={colors.mutedForeground}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            style={styles.input}
          />
          <TextInput
            value={token}
            onChangeText={setToken}
            placeholder="CHEF_DAEMON_TOKEN"
            placeholderTextColor={colors.mutedForeground}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
            style={styles.input}
          />
        </Card>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button label="Connect" busy={busy} onPress={() => void submit()} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.lg, gap: space.md },
  input: {
    color: colors.foreground,
    backgroundColor: colors.background,
    borderColor: colors.input,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    minHeight: 44,
    fontSize: 15,
  },
  or: { textAlign: "center" },
  error: { color: colors.destructive, fontSize: 14 },
});
