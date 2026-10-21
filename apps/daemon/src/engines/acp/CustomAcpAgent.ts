import type {
  AgentAccount,
  CustomAcpAgent,
  CustomAcpAgentSummary,
  StoredCustomAcpAgent,
} from "@chef/domain";
import { Result } from "effect";

import type { EngineDriver } from "../Engine";
import { acpDriver } from "./AcpDriver";
import type { AcpPreset } from "./AcpPresets";

export interface CustomAcpAgentInput {
  readonly command: string;
  readonly args: readonly string[];
  readonly env: Readonly<Record<string, string>>;
}

const variableName = /^[A-Za-z_][A-Za-z0-9_]*$/;
const textLimit = 4096;
const valueLimit = 32768;
const argumentLimit = 64;
const variableLimit = 100;
const nameLimit = 128;

function reservedVariable(key: string): string | null {
  if (key === "PATH") return "Chef sets PATH for the agent itself. Remove it from the environment.";

  if (key.startsWith("GIT_"))
    return `Chef removes GIT_ variables from agent processes. Remove ${key} from the environment.`;

  if (key.startsWith("CHEF_"))
    return `CHEF_ variables are reserved for Chef. Remove ${key} from the environment.`;

  return null;
}

// SAFETY: env values may be secrets, so no message here quotes a value; keys and the command are not secret.
export function validateCustomAcpAgent(
  input: CustomAcpAgentInput,
): Result.Result<CustomAcpAgent, string> {
  const problem = definitionProblem(input);

  return problem === null
    ? Result.succeed({
        command: input.command.trim(),
        args: [...input.args],
        env: { ...input.env },
      })
    : Result.fail(problem);
}

function definitionProblem(input: CustomAcpAgentInput): string | null {
  const command = input.command.trim();

  if (!command) return "Enter the command that starts the agent.";
  if (command.length > textLimit) return `Shorten the command to at most ${textLimit} characters.`;
  if (command.includes("\0")) return "The command can't contain a null character.";
  if (input.args.length > argumentLimit) return `Use at most ${argumentLimit} arguments.`;

  for (const argument of input.args) {
    if (argument.length > textLimit)
      return `Shorten each argument to at most ${textLimit} characters.`;

    if (argument.includes("\0")) return "Arguments can't contain a null character.";
  }

  const entries = Object.entries(input.env);

  if (entries.length > variableLimit) return `Use at most ${variableLimit} environment variables.`;

  for (const [key, value] of entries) {
    if (key.length > nameLimit || !variableName.test(key))
      return key.length > nameLimit
        ? `Shorten environment variable names to at most ${nameLimit} characters.`
        : `"${key}" isn't a valid environment variable name. Use letters, digits and underscores, and don't start with a digit.`;

    const reserved = reservedVariable(key);

    if (reserved) return reserved;
    if (value.length > valueLimit) return `The value of ${key} is too long.`;
    if (value.includes("\0")) return `The value of ${key} can't contain a null character.`;
  }

  return null;
}

export const summarizeCustomAcpAgent = (
  agent: CustomAcpAgent | StoredCustomAcpAgent,
): CustomAcpAgentSummary => ({
  command: agent.command,
  args: agent.args,
  envKeys: Object.keys(agent.env).toSorted(),
});

const customAcpPreset = (name: string, agent: CustomAcpAgent): AcpPreset => ({
  id: "custom-acp",
  displayName: name,
  command: agent.command,
  args: agent.args,
  env: agent.env,
  versionProbe: false,
});

// SAFETY: runs reach the driver by engine kind only, so the shared driver launches no definition of its own: Chef resolves the account's command, arguments and env into the session input.
export const customAcpDriver = acpDriver({
  id: "custom-acp",
  displayName: "Custom ACP agent",
  command: "",
  args: [],
});

export const customAcpAgentDriver = (account: AgentAccount, agent: CustomAcpAgent): EngineDriver =>
  acpDriver(customAcpPreset(account.name, agent));
