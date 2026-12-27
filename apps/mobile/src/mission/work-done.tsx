import { changeRequestReference, forgeCopy } from "@chef/client-runtime/forge-copy";
import {
  type AgentMessage,
  conflictFixPrompt,
  openPullRequestPrompt,
  workDoneSuggestion,
} from "@chef/client-runtime/work-done";
import type { Mission, WorkspacePullRequest } from "@chef/domain";
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";

import { themed } from "../lib/theme";
import type { EnvironmentView } from "../model/environments";
import { useRemote } from "../model/remote";
import { allows, environmentParam } from "../model/use-environments";
import { Button, IconButton } from "../ui/controls";
import { Icon } from "../ui/icon";
import { Txt } from "../ui/text";
import { openPullRequest } from "./open-pull-request";

type Asking = {
  readonly environment: EnvironmentView;
  readonly mission: Mission;
  readonly disabled: boolean;
  readonly onAsk: (message: AgentMessage) => void;
};

function Suggestion({
  environment,
  mission,
  entry,
  disabled,
  onAsk,
}: Asking & { readonly entry: WorkspacePullRequest }) {
  const styles = useStyles();
  const suggestion = workDoneSuggestion(entry);
  const project = environment.snapshot?.projects.find(({ id }) => id === mission.projectId) ?? null;
  const repository = project?.repositories.find(({ id }) => id === entry.repositoryId);

  if (!suggestion || !repository) return null;

  const { request, Request } = forgeCopy(entry.provider);
  const finished =
    mission.workspaces.length > 1 ? `Work finished in ${repository.name}` : "Work finished";

  if (suggestion.type === "open")
    return (
      <View style={styles.box}>
        <Icon icon="pull-request" size={18} tone="mutedForeground" />
        <Txt variant="small" style={styles.title}>
          {finished}
        </Txt>
        <View style={styles.actions}>
          <Button
            label={`Open a ${request}`}
            icon="ai"
            size="sm"
            disabled={disabled}
            onPress={() =>
              onAsk(openPullRequestPrompt(suggestion.branches, entry.provider, repository))
            }
          />
          {allows(environment, "git") ? (
            <IconButton
              icon="edit"
              label={`Create the ${request} manually`}
              disabled={disabled}
              onPress={() =>
                router.push({
                  pathname: "/env/[environmentId]/mission/[missionId]/pull-request",
                  params: {
                    environmentId: environmentParam(environment),
                    missionId: mission.id,
                    repositoryId: entry.repositoryId,
                  },
                })
              }
            />
          ) : null}
        </View>
      </View>
    );

  const { pullRequest } = suggestion;
  const reference = `${Request} ${changeRequestReference(entry.provider, pullRequest.number)}`;
  const conflicts = suggestion.type === "fix-conflicts";
  const state = conflicts
    ? "has conflicts"
    : suggestion.type === "mark-ready"
      ? "is a draft"
      : "is open";

  return (
    <View style={styles.box}>
      <Icon
        icon="pull-request"
        size={18}
        tone={pullRequest.state === "draft" ? "mutedForeground" : "added"}
      />
      <Txt variant="small" style={styles.title}>
        {`${finished}. ${reference} ${state}.`}
      </Txt>
      <Button
        label={conflicts ? "Fix conflicts" : "Review"}
        icon={conflicts ? "ai" : undefined}
        size="sm"
        disabled={conflicts && disabled}
        onPress={() =>
          conflicts
            ? onAsk(conflictFixPrompt(pullRequest, repository))
            : openPullRequest(environment, project, entry.repositoryId, pullRequest)
        }
      />
    </View>
  );
}

export function WorkDone({ finished, ...asking }: Asking & { readonly finished: string | null }) {
  const { environment, mission } = asking;
  const requests = useRemote(
    environment.key,
    finished && mission.workspaces.length > 0
      ? { type: "mission-pull-requests", missionId: mission.id }
      : null,
    "mission-pull-requests",
    { timeoutMs: 30_000, refreshOn: finished },
  );

  if (finished === null || requests.loading || requests.error) return null;

  return requests.value?.pullRequests.map((entry) => (
    <Suggestion key={entry.repositoryId} entry={entry} {...asking} />
  ));
}

const useStyles = themed((colors) =>
  StyleSheet.create({
    box: {
      marginHorizontal: 12,
      marginBottom: 8,
      paddingVertical: 6,
      paddingLeft: 14,
      paddingRight: 8,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: colors.border,
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      gap: 8,
      backgroundColor: colors.card,
    },
    title: { flex: 1, minWidth: 96 },
    actions: { flexDirection: "row", alignItems: "center" },
  }),
);
