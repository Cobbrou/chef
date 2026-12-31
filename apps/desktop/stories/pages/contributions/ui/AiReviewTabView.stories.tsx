import { DropdownMenuItem } from "@chef/ui/components/dropdown-menu";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent } from "storybook/test";

import {
  AiFindingCardView,
  FindingDetailView,
} from "../../../../src/renderer/pages/contributions/ui/AiFindingCardView";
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
} from "../../../../src/renderer/pages/contributions/ui/AiReviewTabView";

const start = fn();
const chooseAgent = fn();
const stop = fn();
const allow = fn();
const fix = fn();
const publish = fn();
const restart = fn();

const startForm = (
  <StartAiReviewView
    agentId="reviewer"
    agentName="Reviewer"
    agents={
      <>
        <ReviewerOptionView agentId="reviewer" name="Reviewer" />
        <ReviewerOptionView agentId="dev" name="Dev" />
      </>
    }
    note=""
    noteLimit={2000}
    again={false}
    busy={false}
    onAgentChange={chooseAgent}
    onNoteChange={fn()}
    onStart={start}
  />
);

const meta = {
  title: "Contributions/AI review tab",
  component: AiReviewTabView,
  args: {
    loading: false,
    children: (
      <NoReviewView noun="pull request" open>
        {startForm}
      </NoReviewView>
    ),
  },
} satisfies Meta<typeof AiReviewTabView>;

export default meta;

type Story = StoryObj<typeof meta>;

export const NotStarted: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("combobox", { name: "Agent" })).toHaveTextContent("Reviewer");
    await userEvent.click(canvas.getByRole("combobox", { name: "Agent" }));
    await userEvent.click(await screen.findByRole("option", { name: "Dev" }));
    await expect(chooseAgent).toHaveBeenCalledWith("dev");
    await userEvent.click(canvas.getByRole("button", { name: "Start AI review" }));
    await expect(start).toHaveBeenCalledOnce();
  },
};

export const Loading: Story = { args: { loading: true } };

export const Failed: Story = {
  args: { ended: "The review failed. Start it again.", failed: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent("The review failed.");
  },
};

export const ClosedRequest: Story = {
  args: { children: <NoReviewView noun="pull request" open={false} /> },
};

export const WaitingForApproval: Story = {
  args: {
    children: undefined,
    running: (
      <RunningReviewView
        agentName="Reviewer"
        activity="Bash git status"
        busy={false}
        approval={
          <ReviewApprovalView
            agentName="Reviewer"
            toolName="Bash"
            detail="npm test"
            reason={null}
            busy={false}
            onAllow={allow}
            onDeny={fn()}
          />
        }
        onStop={stop}
      />
    ),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent("Reviewer is reviewing…");
    await userEvent.click(canvas.getByRole("button", { name: "Allow once" }));
    await expect(allow).toHaveBeenCalledOnce();
    await userEvent.click(canvas.getByRole("button", { name: "Stop" }));
    await expect(stop).toHaveBeenCalledOnce();
  },
};

export const Findings: Story = {
  args: {
    children: (
      <CompletedReviewView
        clean={false}
        openFindings={1}
        agentName="Reviewer"
        commit="0123456"
        finishedAt="2026-03-02T09:00:00Z"
        now={Date.parse("2026-03-02T11:00:00Z")}
        outdated
        fromFork
        summary="The cache is now cleared when the module loads."
        onRestart={restart}
      >
        <OpenFindingsView
          total={1}
          selected={1}
          publishable={1}
          handOff={<DropdownMenuItem>Dev</DropdownMenuItem>}
          onFix={fix}
          onPublish={publish}
        >
          <li>
            <AiFindingCardView
              severity="blocker"
              state="confirmed"
              title="Importing the cache empties it"
              place="src/cache.ts:2"
              published={false}
              selected
              onSelectedChange={fn()}
              onOpenFile={fn()}
            />
          </li>
        </OpenFindingsView>
        <ClosedFindingsView>
          <li>
            <AiFindingCardView
              severity="minor"
              state="dismissed"
              title="This line does nothing"
              place="src/cache.ts:3"
              published={false}
              onOpenFile={fn()}
            >
              <FindingDetailView label="Why it was dismissed" text="It warms the counter." />
            </AiFindingCardView>
          </li>
        </ClosedFindingsView>
      </CompletedReviewView>
    ),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Out of date")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Fix in a mission" }));
    await expect(fix).toHaveBeenCalledOnce();
    await userEvent.click(canvas.getByRole("button", { name: "Publish…" }));
    await expect(publish).toHaveBeenCalledOnce();
    await userEvent.click(canvas.getByRole("button", { name: "Run again…" }));
    await expect(restart).toHaveBeenCalledOnce();
  },
};

export const NoFindings: Story = {
  args: {
    children: (
      <CompletedReviewView
        clean
        openFindings={0}
        agentName="Reviewer"
        commit="0123456"
        finishedAt="2026-03-02T09:00:00Z"
        now={Date.parse("2026-03-02T11:00:00Z")}
        outdated={false}
        fromFork={false}
        summary="Nothing to fix."
      >
        <OpenFindingsView total={0} selected={0} publishable={0} handOff={null} />
      </CompletedReviewView>
    ),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "No problems found" })).toBeVisible();
  },
};
