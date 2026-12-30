import type { Meta, StoryObj } from "@storybook/react-vite";
import { useRef, type ReactNode } from "react";
import { expect, fn, userEvent, waitFor } from "storybook/test";

import {
  ChatTranscriptView,
  ChefNoticeView,
  EmptyTranscriptView,
  ErrorNoticeView,
  ExtensionNoticeView,
  NoAnswerTextView,
  ResponseIssueView,
  RestoringView,
  WithdrawnInterfaceView,
} from "../../../../src/renderer/widgets/chat-transcript/ui/ChatTranscriptView";
import { Message } from "../../../../src/renderer/widgets/chat-transcript/ui/thread-transcript";

function Transcript({ busy, children }: { busy: boolean; children: ReactNode }) {
  const viewport = useRef<HTMLElement | null>(null);
  const leaveLiveEdge = useRef<(() => void) | null>(null);

  return (
    <div className="h-112 w-2xl">
      <ChatTranscriptView
        busy={busy}
        viewportRef={viewport}
        leaveLiveEdgeRef={leaveLiveEdge}
        onFollowChange={fn()}
      >
        {children}
      </ChatTranscriptView>
    </div>
  );
}

const meta = {
  title: "Chat transcript/Transcript",
  component: Transcript,
  args: {
    busy: false,
    children: (
      <>
        <Message from="user" label="Ada">
          <p className="text-body">Keep the sidebar where it was.</p>
        </Message>
        <Message from="assistant" label="Chef">
          <p className="text-body">The sidebar keeps its scroll position now.</p>
        </Message>
      </>
    ),
  },
} satisfies Meta<typeof Transcript>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Conversation: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("log", { name: "Messages" })).toHaveAttribute(
      "aria-busy",
      "false",
    );
  },
};

export const Restoring: Story = { args: { busy: true, children: <RestoringView /> } };

export const Empty: Story = {
  args: { children: <EmptyTranscriptView /> },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "No messages yet" })).toBeVisible();
  },
};

export const NoAnswer: Story = {
  args: {
    children: (
      <>
        <NoAnswerTextView live />
        <NoAnswerTextView live={false} />
      </>
    ),
  },
};

export const WithdrawnInterface: Story = {
  args: { children: <WithdrawnInterfaceView title="Release plan" /> },
};

export const Notices: Story = {
  args: {
    children: (
      <>
        <ErrorNoticeView text="The connector is offline." />
        <ChefNoticeView text="Chef made the conversation shorter to fit the model." />
        <ExtensionNoticeView source="Formatter" level="warning" text="Two files were skipped." />
        <ExtensionNoticeView source={null} level="note" text="The cache is warm." />
      </>
    ),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Formatter reported a warning" }));
    await waitFor(async () =>
      expect(await canvas.findByText("Two files were skipped.")).toBeVisible(),
    );

    await expect(
      canvas.getByRole("button", { name: "An extension reported a note" }),
    ).toBeVisible();
  },
};

export const ResponseFailed: Story = {
  args: { children: <ResponseIssueView issue="failed" message="The model is overloaded." /> },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Response failed" })).toBeVisible();
    await userEvent.click(canvas.getByText("Error details"));
    await expect(canvas.getByText("The model is overloaded.")).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Retry thread" })).not.toBeInTheDocument();
  },
};

export const ResponseInterrupted: Story = {
  args: { children: <ResponseIssueView issue="interrupted" /> },
};

export const HistoryUnavailable: Story = {
  args: {
    children: (
      <ResponseIssueView
        issue="unavailable"
        error="The server closed the connection."
        onRetry={fn()}
      />
    ),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Retry thread" })).toBeEnabled();
  },
};
