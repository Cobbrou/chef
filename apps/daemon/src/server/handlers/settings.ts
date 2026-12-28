import { Effect } from "effect";

import { attempt } from "../../shared/errors";
import { changed, commandsOf, type CommandOf, type Handler } from "../exchange";

const types = [
  "rename-machine",
  "set-rephrase-settings",
  "set-thread-settings",
  "delete-credential",
] as const;

export const isSettingCommand = commandsOf(types);

export const settingCommand: Handler<CommandOf<(typeof types)[number]>> = (
  { store, credentials, pullRequestWatcher },
  _exchange,
  command,
) =>
  Effect.gen(function* () {
    if (command.type === "rename-machine") {
      yield* attempt(() => store.renameMachine(command.name));
    } else if (command.type === "set-rephrase-settings") {
      yield* attempt(() => store.setRephraseSettings(command.settings));
    } else if (command.type === "delete-credential") {
      yield* attempt(() => credentials.remove(command.credentialId));
    } else {
      yield* attempt(() => store.setThreadSettings(command.settings));
      pullRequestWatcher.poke();
    }

    return changed;
  });
