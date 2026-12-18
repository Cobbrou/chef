import { AgentConversation, HandOffNote, handOffNoteLimit, ProjectId } from "@chef/domain";
import { StartMissionCommand } from "@chef/protocol";
import { Effect, Schema } from "effect";

import type { AgentMissions, AgentConversations } from "../../agents/request";
import { runPromise } from "../../shared/errors";
import type { PiTool } from "./sdk";
import { answer } from "./tool-reply";

const decodeCreate = Schema.decodeUnknownEffect(
  Schema.Struct({
    prompt: StartMissionCommand.fields.prompt,
    projectId: Schema.optionalKey(Schema.NullOr(ProjectId)),
    subMission: Schema.optionalKey(Schema.Boolean),
    owner: Schema.optionalKey(Schema.NullOr(Schema.String)),
  }),
);

// SAFETY: starting a Mission creates worktrees and starts a run, so the tool follows the chat's approval mode; keep it out of the answered and read-only tools.
export const missionTool = (missions: AgentMissions): PiTool => ({
  name: "create_mission",
  label: "Start mission",
  description:
    "Start a new Chef Mission that works on its own, in a worktree, owned by an agent who answers in it. Started from a Mission, it takes this Mission's agent account, model, effort and approval mode, and its owner by default; started from your agent chat, it is yours by default and takes its owner agent's settings, then the account defaults. It returns the new Mission's id and name as soon as it starts; the name is provisional until the Mission gets its title. It reports to its owner agent's chat when a turn ends with the work done, when it fails and when it waits on the user, and to your chat too when it ends if you started it for another agent; a Mission with no agent reports to no one. Use it to split independent work, like one Mission per repository or per bug, or to hand work to another agent by making it the owner. From a Mission it is a Mission of its own unless you set subMission to list it under this one; to delegate work that reports back to you, use start_conversation instead.",
  promptSnippet: "Start a new Chef Mission for independent work.",
  parameters: {
    type: "object",
    additionalProperties: false,
    required: ["prompt"],
    properties: {
      prompt: {
        type: "string",
        description:
          "The first message of the new Mission. Make it self-contained: the new Mission sees nothing of this chat.",
      },
      projectId: {
        anyOf: [{ type: "string" }, { type: "null" }],
        description:
          "The Project to run it in, by id. From a Mission, leave it out to use this Mission's Project; from your agent chat, choose one. null starts a Mission without a Project.",
      },
      owner: {
        anyOf: [{ type: "string" }, { type: "null" }],
        description:
          "The agent who owns the new Mission and answers in it, by name. Leave it out for the default: you in your agent chat, this Mission's owner in a Mission. null starts it with no agent.",
      },
      subMission: {
        type: "boolean",
        description:
          "Optional, from a Mission only. true lists the new Mission under this one in the sidebar; leave it out otherwise.",
      },
    },
  },
  execute: (_toolCallId, params) =>
    runPromise(
      Effect.flatMap(decodeCreate(params), ({ subMission, ...request }) =>
        answer(missions.start({ ...request, subMission: subMission ?? false })),
      ),
    ),
});

const decodeHandOff = Schema.decodeUnknownEffect(
  Schema.Struct({
    mission: Schema.optionalKey(Schema.String),
    agent: Schema.String,
    note: HandOffNote,
  }),
);

const decodeTakeOver = Schema.decodeUnknownEffect(
  Schema.Struct({ mission: Schema.optionalKey(Schema.String), note: HandOffNote }),
);

const missionParameter = {
  type: "string",
  description:
    "The Mission, by id or exact name. Leave it out in a Mission to mean this Mission; from your agent chat, name it.",
} as const;

const noteParameter = (description: string) =>
  ({ type: "string", maxLength: handOffNoteLimit, description }) as const;

export const ownerTools = (missions: AgentMissions): PiTool[] => [
  {
    name: "hand_off_mission",
    label: "Hand off mission",
    description:
      "Hand a Mission you own to another agent, who becomes its owner, answers in its conversation and continues the work in the same workspaces. Only the Mission's current owner can hand it off. The new owner gets a turn with your note once the Mission's current run ends, so your current turn finishes first: after handing off, stop working on the Mission and end your turn with a short summary.",
    promptSnippet: "Hand a Mission you own to another agent.",
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["agent", "note"],
      properties: {
        mission: missionParameter,
        agent: { type: "string", description: "The agent who takes the Mission over, by name." },
        note: noteParameter(
          "Where the work stands and what is left to do, for the new owner. It is shown in the Mission's conversation.",
        ),
      },
    },
    execute: (_toolCallId, params) =>
      runPromise(
        Effect.flatMap(decodeHandOff(params), (request) => answer(missions.handOff(request))),
      ),
  },
  {
    name: "take_over_mission",
    label: "Take over mission",
    description:
      "Make yourself the owner of a Mission, who answers in its conversation and continues the work in its workspaces. Only take over a Mission when the user asks you to, in your chat or in the Mission; never on your own initiative, even for a Mission with no agent. You get a turn in the Mission with your note once its current run ends: do the work there, not here.",
    promptSnippet: "Take over a Mission when the user asks you to.",
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["note"],
      properties: {
        mission: missionParameter,
        note: noteParameter(
          "What the user asked of you and what you will do first. It is shown in the Mission's conversation and starts your turn in it.",
        ),
      },
    },
    execute: (_toolCallId, params) =>
      runPromise(
        Effect.flatMap(decodeTakeOver(params), (request) => answer(missions.takeOver(request))),
      ),
  },
];

const decodeConversation = Schema.decodeUnknownEffect(
  Schema.Struct({
    title: AgentConversation.fields.title,
    brief: AgentConversation.fields.brief,
    assignee: Schema.String,
    access: Schema.optionalKey(AgentConversation.fields.access),
  }),
);

// SAFETY: a conversation starts a run of its own, so the tool follows the chat's approval mode like create_mission; keep it out of the answered and read-only tools.
export const conversationTool = (conversations: AgentConversations): PiTool => ({
  name: "start_conversation",
  label: "Start conversation",
  description:
    "Start a new conversation in this Mission and delegate it to an agent: the agent you assign works in it on its own, from your brief, while the user can follow and join it. Chef saves it and returns at once, so end your turn instead of waiting. When the agent finishes, its result comes back to you in this conversation as a new message. Conversations survive Stop and restarts. This is not a to-do list: track your own steps with update_tasks. Use create_mission instead for work that can ship as its own pull request. An edit conversation may change the shared workspace, and only one runs at a time; a read conversation only reads files and runs beside them.",
  promptSnippet:
    "Start a conversation in this Mission and delegate it to an agent, who reports back.",
  parameters: {
    type: "object",
    additionalProperties: false,
    required: ["title", "brief", "assignee"],
    properties: {
      title: { type: "string", description: "The conversation's name, a few words." },
      brief: {
        type: "string",
        description:
          "Everything the assignee needs: the goal, the relevant files, constraints and what done looks like. Make it self-contained: the assignee sees nothing of this chat.",
      },
      assignee: {
        type: "string",
        description:
          "The agent who works in the conversation: Pi, or one of this chat's agents, by name.",
      },
      access: {
        type: "string",
        enum: [...AgentConversation.fields.access.literals],
        description:
          "edit (the default) lets the agent run commands and change files; read only lets it read.",
      },
    },
  },
  execute: (_toolCallId, params) =>
    runPromise(
      Effect.flatMap(decodeConversation(params), ({ access, ...conversation }) =>
        answer(conversations.create({ ...conversation, access: access ?? "edit" })),
      ),
    ),
});
