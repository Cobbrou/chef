import { fixFindingsPrompt } from "@chef/client-runtime/forge-item-prompts";
import {
  aiReviewNoteLimit,
  botAvailableIn,
  type AiReview,
  type ForgeItemTarget,
} from "@chef/domain";
import { useState } from "react";

import { localServerId, serverOf, useDesktopState, userMessage } from "../../../shared/api";
import { bySeverity, isOpenFinding } from "../lib/ai-review";
import { useStartMission } from "../model/use-start-mission";
import { AiFindingCard } from "./AiFindingCard";
import {
  AiReviewTabView,
  ClosedFindingsView,
  CompletedReviewView,
  NoReviewView,
  OpenFindingsView,
  ReviewApprovalView,
  ReviewerOptionView,
  RunningReviewView,
  StartAiReviewView,
} from "./AiReviewTabView";
import { useItem, type PullRequestDetail } from "./item-context";
import { itemNoun } from "./item-parts";
import { PublishAiReview } from "./PublishAiReview";
import { HandOff } from "./StartMission";

const reviewerName = "Reviewer";

function StartForm({
  target,
  again,
  onDone,
}: {
  target: ForgeItemTarget;
  again: boolean;
  onDone?(): void;
}) {
  const { detail, aiReviews, announce } = useItem();
  const { view } = useDesktopState();
  const [chosen, setChosen] = useState<string>();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const snapshot = view.status === "ready" ? view.snapshot : undefined;
  const agents = (snapshot?.bots ?? []).filter(
    (bot) => serverOf(bot.id) === localServerId && botAvailableIn(bot, detail.projectId),
  );

  const agent =
    agents.find((bot) => bot.id === chosen) ??
    agents.find((bot) => bot.name === reviewerName) ??
    agents.find((bot) => bot.id === snapshot?.defaultBotId) ??
    agents[0];

  async function start() {
    if (busy) return;
    setBusy(true);
    setError(undefined);

    try {
      await aiReviews.run({
        type: "start-ai-review",
        item: target,
        botId: agent?.id ?? null,
        note,
        again,
      });

      announce("AI review started.");
      onDone?.();
    } catch (failure) {
      setError(`The AI review didn’t start. ${userMessage(failure)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <StartAiReviewView
      agentId={agent?.id}
      agentName={agent?.name}
      agents={agents.map((bot) => (
        <ReviewerOptionView key={bot.id} agentId={bot.id} name={bot.name} />
      ))}
      note={note}
      noteLimit={aiReviewNoteLimit}
      again={again}
      busy={busy}
      error={error}
      onAgentChange={setChosen}
      onNoteChange={setNote}
      onStart={() => void start()}
      onCancel={onDone}
    />
  );
}

function Running({ review }: { review: AiReview }) {
  const { aiReviews } = useItem();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const { approval } = review;

  async function send(command: Parameters<typeof aiReviews.run>[0]) {
    if (busy) return;
    setBusy(true);
    setError(undefined);

    try {
      await aiReviews.run(command);
    } catch (failure) {
      setError(userMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  const answer = (decision: "allow" | "deny") => {
    if (approval)
      void send({
        type: "answer-ai-review",
        reviewId: review.id,
        approvalId: approval.id,
        decision,
      });
  };

  return (
    <RunningReviewView
      agentName={review.agent.name}
      activity={review.activity}
      busy={busy}
      error={error}
      approval={
        approval && (
          <ReviewApprovalView
            agentName={review.agent.name}
            toolName={approval.toolName}
            detail={approval.detail}
            reason={approval.reason}
            busy={busy}
            onAllow={() => answer("allow")}
            onDeny={() => answer("deny")}
          />
        )
      }
      onStop={() => void send({ type: "stop-ai-review", reviewId: review.id })}
    />
  );
}

function Findings({
  target,
  review,
  headCommit,
}: {
  target: ForgeItemTarget;
  review: AiReview;
  headCommit: string;
}) {
  const { detail, openTab } = useItem();
  const start = useStartMission(detail);
  const [deselected, setDeselected] = useState<ReadonlySet<string>>(new Set());
  const [publishing, setPublishing] = useState(false);
  const findings = bySeverity(review.findings);
  const open = findings.filter(isOpenFinding);
  const closed = findings.filter((finding) => !isOpenFinding(finding));
  const selected = open.filter(({ id }) => !deselected.has(id));
  const publishable = selected.filter(({ publishedAt }) => publishedAt === null);
  const prompt = fixFindingsPrompt(detail, review.headCommit, selected);
  const canPublish = detail.viewer.canComment && detail.state === "open";

  function select(id: string, value: boolean) {
    setDeselected((previous) => {
      const next = new Set(previous);

      if (value) next.delete(id);
      else next.add(id);

      return next;
    });
  }

  return (
    <>
      <OpenFindingsView
        total={open.length}
        selected={selected.length}
        publishable={publishable.length}
        handOff={<HandOff prompt={prompt} />}
        onFix={start ? () => start(prompt) : undefined}
        onPublish={canPublish ? () => setPublishing(true) : undefined}
      >
        {open.map((finding) => (
          <li key={finding.id}>
            <AiFindingCard
              reviewId={review.id}
              finding={finding}
              selected={!deselected.has(finding.id)}
              onSelectedChange={(value) => select(finding.id, value)}
              onOpenFile={() => openTab("files", finding.path)}
            />
          </li>
        ))}
      </OpenFindingsView>
      {closed.length > 0 && (
        <ClosedFindingsView>
          {closed.map((finding) => (
            <li key={finding.id}>
              <AiFindingCard
                reviewId={review.id}
                finding={finding}
                onOpenFile={() => openTab("files", finding.path)}
              />
            </li>
          ))}
        </ClosedFindingsView>
      )}
      <PublishAiReview
        target={target}
        review={review}
        findings={publishable}
        headCommit={headCommit}
        open={publishing}
        onOpenChange={setPublishing}
      />
    </>
  );
}

function Completed({
  target,
  review,
  headCommit,
  running,
}: {
  target: ForgeItemTarget;
  review: AiReview;
  headCommit: string;
  running: boolean;
}) {
  const { detail, now } = useItem();
  const [restarting, setRestarting] = useState(false);

  return (
    <CompletedReviewView
      clean={review.result?.verdict === "no-findings"}
      openFindings={review.findings.filter(isOpenFinding).length}
      agentName={review.agent.name}
      commit={review.headCommit.slice(0, 7)}
      finishedAt={review.endedAt ?? review.createdAt}
      now={now}
      outdated={review.headCommit !== headCommit}
      fromFork={!review.runsCommands}
      summary={review.result?.summary}
      restart={
        restarting &&
        !running && <StartForm target={target} again onDone={() => setRestarting(false)} />
      }
      onRestart={
        detail.state === "open" && !running && !restarting ? () => setRestarting(true) : undefined
      }
    >
      <Findings key={review.id} target={target} review={review} headCommit={headCommit} />
    </CompletedReviewView>
  );
}

export function AiReviewTab({
  target,
  pullRequest,
}: {
  target: ForgeItemTarget;
  pullRequest: PullRequestDetail;
}) {
  const { detail, aiReviews } = useItem();
  const { reviews, loading, error } = aiReviews;
  const [latest] = reviews;
  const completed = reviews.find(({ status }) => status === "completed");
  const running = latest?.status === "running";

  const ended = latest?.status === "failed" || latest?.status === "stopped";

  return (
    <AiReviewTabView
      loading={loading}
      error={error}
      running={latest && running && <Running review={latest} />}
      ended={ended ? (latest.message ?? "The AI review ended early.") : undefined}
      failed={latest?.status === "failed"}
    >
      {completed ? (
        <Completed
          target={target}
          review={completed}
          headCommit={pullRequest.headCommit}
          running={running}
        />
      ) : (
        !running && (
          <NoReviewView noun={itemNoun(detail)} open={detail.state === "open"}>
            {detail.state === "open" && <StartForm target={target} again={false} />}
          </NoReviewView>
        )
      )}
    </AiReviewTabView>
  );
}
