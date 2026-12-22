import { Author } from "@chef/domain";
import { SendAgentMessageCommand, SendMessageCommand } from "@chef/protocol";
import { Option, Schema } from "effect";

export type MessageCommand = SendMessageCommand | SendAgentMessageCommand;

const HeldRequest = Schema.fromJsonString(
  Schema.Struct({
    command: Schema.Union([SendMessageCommand, SendAgentMessageCommand]),
    author: Schema.optional(Author),
  }),
);

export type HeldRequest = typeof HeldRequest.Type;

export const encodeHeldRequest = Schema.encodeSync(HeldRequest);

const decode = Schema.decodeUnknownOption(HeldRequest);

export const decodeHeldRequest = (stored: string): HeldRequest | undefined =>
  Option.getOrUndefined(decode(stored));
