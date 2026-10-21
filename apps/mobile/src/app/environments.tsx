import { router } from "expo-router";
import { ScrollView, StyleSheet, Text, View } from "react-native";

import { colors, space, text } from "../lib/theme";
import { environments } from "../model/environments";
import { useEnvironments } from "../model/use-environments";
import { Button, Card, TransportBadge } from "../ui/primitives";

export default function EnvironmentsScreen() {
  const all = useEnvironments();

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {all.map((environment) => (
        <Card key={environment.key}>
          <View style={styles.header}>
            <Text style={text.title}>{environment.label}</Text>
            <TransportBadge state={environment.state} />
          </View>
          <Text style={text.mono}>{environment.url}</Text>
          {environment.hello ? (
            <Text style={text.muted}>
              {environment.hello.machine.platform} · daemon {environment.hello.daemonVersion} ·
              protocol {environment.hello.protocolVersion} · scopes{" "}
              {environment.hello.scopes.join(", ")}
            </Text>
          ) : null}
          {environment.detail && environment.state !== "connected" ? (
            <Text style={[text.muted, styles.detail]}>{environment.detail}</Text>
          ) : null}
          <View style={styles.actions}>
            <Button
              label="Retry"
              variant="secondary"
              onPress={() => environments.retry(environment.key)}
            />
            <Button
              label="Forget"
              variant="destructive"
              onPress={() => void environments.remove(environment.key)}
            />
          </View>
        </Card>
      ))}
      <Button label="Add environment" onPress={() => router.push("/pair")} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: space.lg, gap: space.md },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  actions: { flexDirection: "row", gap: space.sm, marginTop: space.xs },
  detail: { color: colors.warning },
});
