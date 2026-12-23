import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";

const state = process.env.CHEF_TEST_AGY_STATE;
const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const log = (entry) => appendFileSync(path.join(state, "agy.log"), `${JSON.stringify(entry)}\n`);
const send = (line) => process.stdout.write(`${JSON.stringify(line)}\n`);
const signedIn = () => existsSync(path.join(state, "signed-in"));

const usage = {
  input_tokens: 100,
  output_tokens: 5,
  thinking_tokens: 0,
  cache_read_tokens: 40,
  total_tokens: 105,
};

const conversation = option("--conversation") ?? "0b8c3e1a-2d4f-4a6b-8c9d-1e2f3a4b5c6d";
let step = 0;
let turns = 0;

const update = (fields) =>
  send({
    event: "step_update",
    step_update: { conversation_id: conversation, step_index: step, ...fields },
  });

const result = (fields) =>
  send({
    event: "result",
    result: {
      conversation_id: conversation,
      status: "SUCCESS",
      response: "",
      duration_seconds: 0.1,
      num_turns: turns,
      usage,
      ...fields,
    },
  });

function hook(event, fields) {
  const file = path.join(option("--add-dir"), ".agents", "hooks.json");
  const [first] = JSON.parse(readFileSync(file, "utf8")).chef[event];
  const { command } = first.hooks?.[0] ?? first;
  const run = spawnSync("sh", ["-c", command], {
    input: JSON.stringify({ hookEventName: event, conversationId: conversation, ...fields }),
    encoding: "utf8",
  });

  return JSON.parse(run.stdout || "{}");
}

function invoke() {
  const injected = hook("PreInvocation", { invocationNum: step }).injectSteps ?? [];

  for (const { userMessage } of injected) log({ steered: userMessage });
}

function say(text) {
  update({ state: "ACTIVE", step_type: "agent_response", text_delta: text });
  update({ state: "DONE", step_type: "agent_response", text_delta: "\n", usage });
  step += 1;
}

function call(name, toolArgs, run) {
  const toolCall = { id: `agy-${step}`, name, args: toolArgs };

  update({
    state: "ACTIVE",
    step_type: "tool",
    tool_name: name,
    tool_info: { name, parameters: toolArgs },
  });

  const { decision, reason } = hook("PreToolUse", { stepIdx: step, toolCall });
  const allowed = decision === "auto_approve";
  const output = allowed ? run() : undefined;
  const error = allowed
    ? undefined
    : { type: "TOOL_ERROR", message: `tool call denied by pre-tool hook: ${reason}` };

  log({ tool: name, decision, reason });

  if (allowed) hook("PostToolUse", { stepIdx: step, toolCall, result: output, error: "" });

  update({
    state: allowed ? "DONE" : "ERROR",
    step_type: "tool",
    tool_name: name,
    tool_info: { name, parameters: toolArgs, output, error },
  });

  step += 1;

  return output;
}

const shell = (command) => () => spawnSync("sh", ["-c", command], { encoding: "utf8" }).stdout;

function answer(prompt) {
  turns += 1;
  log({ prompt });
  update({ state: "DONE", step_type: "user_input" });
  step += 1;
  invoke();

  if (prompt.includes("Hang now")) {
    say("Waiting");
    setInterval(() => undefined, 1000);

    return;
  }

  if (prompt.includes("Use the shelf")) {
    say("Looking at the shelf.");
    const found = call("read_file", { Path: path.join(process.cwd(), "shelf.txt") }, () =>
      existsSync("shelf.txt") ? readFileSync("shelf.txt", "utf8") : "nothing",
    );

    invoke();
    const removed = call("run_command", { CommandLine: "rm shelf.txt" }, shell("rm shelf.txt"));

    invoke();
    call("run_command", { CommandLine: "echo labelled > label.txt" }, () => {
      shell("echo labelled > label.txt")();

      return "labelled";
    });

    invoke();
    say(`The shelf holds ${found}${removed === undefined ? " and stays" : " no more"}.`);
  } else say(`Heard: ${prompt.trim().split("\n").at(-1)}`);

  result({ response: "done" });
}

if (args[0] === "login") {
  if (args.includes("--status")) process.exit(signedIn() ? 0 : 1);

  process.stdout.write(
    "Open this URL in a browser to sign in with Google:\n\n  https://accounts.google.com/o/oauth2/auth?client_id=agy\n\nPaste the authorization code (or full callback URL) and press Enter:\n",
  );

  createInterface({ input: process.stdin }).once("line", (code) => {
    if (code !== "4/code") {
      process.stderr.write("Error: login failed: the code is not valid\n");
      process.exit(1);
    }

    writeFileSync(path.join(state, "signed-in"), "");
    process.exit(0);
  });
} else if (args.includes("models")) {
  const models = [
    { id: "gemini-4-hydrogen-high", label: "Gemini 4 Hydrogen (High)" },
    { id: "gemini-4-hydrogen-low", label: "Gemini 4 Hydrogen (Low)" },
    { id: "claude-opus-4-6-thinking", label: "Claude Opus 4.6 (Thinking)" },
  ];

  send({ status: "SUCCESS", command: { name: "models", data: { models } } });
} else if (!signedIn()) {
  result({ conversation_id: "", status: "ERROR", error: "authentication failed or timed out" });
  process.exit(1);
} else {
  log({ args, cwd: process.cwd(), pid: process.pid });
  send({ event: "init", conversation_id: conversation, init: { cwd: process.cwd(), tools: [] } });
  createInterface({ input: process.stdin }).on("line", (line) =>
    answer(JSON.parse(line).message.content),
  );
}
