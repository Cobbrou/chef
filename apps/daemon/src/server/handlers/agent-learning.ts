import { Effect, Match } from "effect";

import { attempt } from "../../shared/errors";
import { commandsOf, sent, type CommandOf, type Handler } from "../exchange";

const types = [
  "agent-memory",
  "save-agent-memory",
  "delete-agent-memory",
  "agent-change",
  "undo-agent-change",
] as const;

export const isAgentLearningCommand = commandsOf(types);

export const agentLearningCommand: Handler<CommandOf<(typeof types)[number]>> = (
  { threads },
  { id, send },
  command,
) =>
  Effect.gen(function* () {
    if (command.type === "agent-change" || command.type === "undo-agent-change") {
      const change = yield* attempt(() =>
        command.type === "agent-change"
          ? threads.agentChange(command.changeId)
          : threads.undoAgentChange(command.changeId),
      );

      send({ id, type: "agent-change", change });

      return sent;
    }

    const files = yield* attempt(() =>
      Match.value(command).pipe(
        Match.when({ type: "agent-memory" }, ({ botId }) => threads.agentMemory(botId)),
        Match.when({ type: "save-agent-memory" }, ({ botId, name, content }) =>
          threads.saveAgentMemory(botId, name, content),
        ),
        Match.when({ type: "delete-agent-memory" }, ({ botId, name }) =>
          threads.deleteAgentMemory(botId, name),
        ),
        Match.exhaustive,
      ),
    );

    send({ id, type: "agent-memory", botId: command.botId, files });

    return sent;
  });
