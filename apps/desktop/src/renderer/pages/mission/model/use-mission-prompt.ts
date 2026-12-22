import {
  threadApprovalMode,
  type PromptMention,
  type PullRequest,
  type Repository,
  type Mission,
} from "@chef/domain";
import { useRef, useState } from "react";

import { desktop, useDesktopState } from "../../../shared/api";
import type { ThreadState } from "../../../widgets/chat-transcript";

export type MissionPrompt = {
  unavailable: string | undefined;
  send(text: string, mentions: ReadonlyArray<PromptMention>): Promise<void>;
};

export function useMissionPrompt(
  mission: Mission,
  threadId: string,
  thread: Pick<ThreadState, "loading" | "error">,
): MissionPrompt {
  const { view, connectionLost } = useDesktopState();
  const [sending, setSending] = useState(false);
  const submitting = useRef(false);
  const unavailable = connectionLost
    ? "Reconnect to message the agent."
    : mission.archivedAt !== null
      ? "Unarchive this mission to message the agent."
      : thread.loading
        ? "Restoring the thread…"
        : thread.error
          ? "Restore the thread to message the agent."
          : sending
            ? "Sending to the agent…"
            : undefined;

  return {
    unavailable,
    async send(text, mentions) {
      if (submitting.current || unavailable) return;
      submitting.current = true;
      setSending(true);

      try {
        await desktop.sendMessage({
          type: "send-message",
          missionId: mission.id,
          threadId,
          prompt: text,
          context: { mentions, attachmentIds: [] },
          model: mission.model,
          effort: mission.effort,
          effortAuto: mission.effortAuto ?? false,
          approvalMode:
            view.status === "ready"
              ? threadApprovalMode(view.snapshot.threadSettings)
              : mission.approvalMode,
        });
      } finally {
        submitting.current = false;
        setSending(false);
      }
    },
  };
}

export function conflictFixPrompt(
  pullRequest: PullRequest,
  repository: Pick<Repository, "id" | "name">,
): { text: string; mentions: ReadonlyArray<PromptMention> } {
  const mention = `@${repository.name}`;
  const intro = `Resolve the merge conflicts of pull request #${pullRequest.number} in `;
  const source = pullRequest.baseRepository
    ? `${pullRequest.baseRepository}'s ${pullRequest.baseBranch}`
    : pullRequest.baseBranch;

  return {
    text: `${intro}${mention}. Merge the latest ${source} into ${pullRequest.headBranch}, resolve every conflict while keeping the intent of both sides, and run the checks that cover the files you touched. Then commit the merge and push ${pullRequest.headBranch} so the pull request updates.`,
    mentions: [
      {
        start: intro.length,
        end: intro.length + mention.length,
        target: { type: "repository", repositoryId: repository.id },
      },
    ],
  };
}
