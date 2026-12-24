import type { JsonObject } from "@earendil-works/pi-ai";
import { z } from "zod";

export const genericTool = "antigravity_tool";

const paths = [
  "Path",
  "AbsolutePath",
  "TargetFile",
  "DirectoryPath",
  "SearchPath",
  "SearchDirectory",
];

const patterns = ["Pattern", "Query"];
const commands = ["CommandLine"];

const piNames: ReadonlyMap<string, string> = new Map([
  ["run_command", "antigravity_command"],
  ["read_file", "antigravity_read"],
  ["view_file", "antigravity_read"],
  ["list_dir", "antigravity_read"],
  ["find_by_name", "antigravity_search"],
  ["grep_search", "antigravity_search"],
  ["write_file", "antigravity_edit"],
  ["write_to_file", "antigravity_edit"],
  ["edit_file", "antigravity_edit"],
  ["replace_file_content", "antigravity_edit"],
  ["multi_replace_file_content", "antigravity_edit"],
  ["sed_file", "antigravity_edit"],
]);

export const toolNames: ReadonlyArray<string> = [...new Set(piNames.values()), genericTool];

const named = (
  args: JsonObject,
  name: string,
  keys: ReadonlyArray<string>,
): Record<string, string> => {
  const value = keys.flatMap((key) => z.string().safeParse(args[key]).data ?? [])[0];

  return value === undefined ? {} : { [name]: value };
};

export interface PiCall {
  readonly name: string;
  readonly arguments: JsonObject;
}

export function piCall(tool: string, args: JsonObject): PiCall {
  const name = piNames.get(tool);
  const target =
    name === "antigravity_command" ? named(args, "command", commands) : named(args, "path", paths);

  return name === undefined || Object.keys(target).length === 0
    ? { name: genericTool, arguments: { ...args, tool } }
    : { name, arguments: { ...args, tool, ...named(args, "pattern", patterns), ...target } };
}

export const questionTool = "ask_user_question";

const Questions = z.object({
  questions: z
    .array(
      z.object({
        question: z.string().min(1),
        options: z.array(z.string().min(1)).min(2).max(4),
        is_multi_select: z.boolean().default(false),
      }),
    )
    .min(1)
    .max(4),
});

export function questionCall(args: JsonObject): PiCall | undefined {
  const asked = Questions.safeParse(args).data;

  return (
    asked && {
      name: questionTool,
      arguments: {
        questions: asked.questions.map(({ question, options, is_multi_select }) => ({
          question,
          options: options.map((label) => ({ label, description: "" })),
          multiSelect: is_multi_select,
        })),
      },
    }
  );
}
