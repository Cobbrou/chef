import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, userEvent } from "storybook/test";

import {
  ChangedFilesLoadView,
  PublishAiReviewView,
  PublishedCommentView,
  PublishFormView,
} from "../../../../src/renderer/pages/contributions/ui/PublishAiReviewView";

const publish = fn();
const retry = fn();

const comment = (
  <PublishedCommentView path="src/cache.ts" line={2} body="Importing the cache empties it." />
);

const meta = {
  title: "Contributions/Publish AI review",
  component: PublishAiReviewView,
  argTypes: { open: { control: false } },
  args: {
    noun: "pull request",
    viewer: "sam",
    open: true,
    onOpenChange: fn(),
    children: (
      <PublishFormView
        body="One blocker to fix."
        comments={1}
        forgeName="GitHub"
        sending={false}
        onBodyChange={fn()}
        onPublish={publish}
        onCancel={fn()}
      >
        {comment}
      </PublishFormView>
    ),
  },
} satisfies Meta<typeof PublishAiReviewView>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Ready: Story = {
  play: async () => {
    await expect(await screen.findByRole("region", { name: "Line comments" })).toHaveTextContent(
      "Importing the cache empties it.",
    );

    await userEvent.click(screen.getByRole("button", { name: "Publish to GitHub" }));
    await expect(publish).toHaveBeenCalledOnce();
  },
};

export const NothingToPublish: Story = {
  args: {
    children: (
      <PublishFormView
        body=""
        comments={0}
        forgeName="GitHub"
        sending={false}
        onBodyChange={fn()}
        onPublish={fn()}
        onCancel={fn()}
      />
    ),
  },
  play: async () => {
    await expect(await screen.findByRole("button", { name: "Publish to GitHub" })).toBeDisabled();
  },
};

export const Failed: Story = {
  args: {
    children: (
      <PublishFormView
        body="One blocker to fix."
        comments={1}
        forgeName="GitHub"
        sending={false}
        error="The AI review wasn’t published. GitHub took too long to answer."
        onBodyChange={fn()}
        onPublish={fn()}
        onCancel={fn()}
      >
        {comment}
      </PublishFormView>
    ),
  },
  play: async () => {
    await expect(await screen.findByRole("button", { name: "Try again" })).toBeEnabled();
  },
};

export const LoadingFiles: Story = { args: { children: <ChangedFilesLoadView onRetry={fn()} /> } };

export const FilesFailed: Story = {
  args: {
    children: <ChangedFilesLoadView error="GitHub took too long to answer." onRetry={retry} />,
  },
  play: async () => {
    await userEvent.click(await screen.findByRole("button", { name: "Retry" }));
    await expect(retry).toHaveBeenCalledOnce();
  },
};
