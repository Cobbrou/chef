import { unmentionedAttachments } from "@chef/client-runtime/mentions";
import { isHeldReaction } from "@chef/client-runtime/reactions";
import type { HeldMessage } from "@chef/domain";

import { HeldMessageView } from "./held-messages-view";

function preview({ prompt, context }: HeldMessage): string {
  const count = unmentionedAttachments(context).length;

  return count === 0
    ? prompt
    : `${prompt} (${count} ${count === 1 ? "attachment" : "attachments"})`.trim();
}

export function HeldMessages({ messages }: { readonly messages: ReadonlyArray<HeldMessage> }) {
  return messages
    .filter((message) => !isHeldReaction(message))
    .map((message) => <HeldMessageView key={message.id} prompt={preview(message)} />);
}
