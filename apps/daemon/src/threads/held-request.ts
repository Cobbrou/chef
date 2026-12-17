import { Author } from "@chef/domain";
import { SendMessageCommand } from "@chef/protocol";
import { Option, Schema } from "effect";

const HeldRequest = Schema.fromJsonString(
  Schema.Struct({ command: SendMessageCommand, author: Schema.optional(Author) }),
);

export type HeldRequest = typeof HeldRequest.Type;

export const encodeHeldRequest = Schema.encodeSync(HeldRequest);

const decode = Schema.decodeUnknownOption(HeldRequest);

export const decodeHeldRequest = (stored: string): HeldRequest | undefined =>
  Option.getOrUndefined(decode(stored));
