/// <reference types="bun-types" />

import { describe, expect, test } from "bun:test";
import { Readable } from "node:stream";

import { Effect, Schema, Stream } from "effect";

import { EngineProtocolError } from "../src/engines/Engine";
import {
  EngineCrashed,
  jsonLines,
  lines,
  makeEngineProcessGroup,
  spawnEngineProcess,
  StderrTail,
  stderrTailBytes,
} from "../src/engines/EngineProcess";
import { processTable } from "../src/processes";

const node = (script: string, environment: Record<string, string | undefined> = process.env) => ({
  command: "node",
  args: ["-e", script],
  environment,
  stripGitEnvironment: true,
});

const Json = Schema.Record(Schema.String, Schema.Unknown);
const Environment = Schema.Record(Schema.String, Schema.String);
const Pids = Schema.Array(Schema.Number);

const collect = (readable: Readable) =>
  Effect.runPromise(Stream.runCollect(jsonLines(readable, Json)));

async function alive(pids: readonly number[]) {
  const table = await processTable();

  return pids.filter((pid) =>
    table.some((entry) => entry.pid === pid && !entry.state.startsWith("Z")),
  );
}

describe("stderr tail", () => {
  test("keeps exactly the last 8 KiB of every write, in order", () => {
    const tail = new StderrTail();
    let written = Buffer.alloc(0);
    let seed = 7;

    for (let index = 0; index < 400; index++) {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      const chunk = Buffer.alloc(seed % 3000, String.fromCharCode(97 + (index % 26)));

      tail.push(chunk);
      written = Buffer.concat([written, chunk]);

      expect(tail.text()).toBe(written.subarray(-stderrTailBytes).toString("utf8"));
    }

    expect(Buffer.byteLength(tail.text())).toBe(stderrTailBytes);
  });

  test("drops a multibyte character cut by the bound instead of decoding half of it", () => {
    const tail = new StderrTail(8);

    tail.push(Buffer.from("a私cdefgh"));

    expect(tail.text()).toBe("cdefgh");
    expect(new StderrTail(8).text()).toBe("");
  });

  test("decodes a character split across two writes", () => {
    const tail = new StderrTail();
    const bytes = Buffer.from("crash: 私");

    tail.push(bytes.subarray(0, -1));
    tail.push(bytes.subarray(-1));

    expect(tail.text()).toBe("crash: 私");
  });
});

describe("engine process", () => {
  test("strips inherited GIT_* variables, sets NO_COLOR on request and keeps the rest", async () => {
    const environment = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const engine = yield* spawnEngineProcess({
            ...node("process.stdout.write(JSON.stringify(process.env) + '\\n')", {
              ...process.env,
              GIT_DIR: "/elsewhere/.git",
              GIT_INDEX_FILE: "/elsewhere/index",
              CHEF_KEPT: "kept",
            }),
            noColor: true,
          });

          const [printed] = yield* Stream.runCollect(jsonLines(engine.child.stdout, Environment));
          yield* engine.completion;

          return printed!;
        }),
      ),
    );

    expect(environment.CHEF_KEPT).toBe("kept");
    expect(environment.NO_COLOR).toBe("1");
    expect(Object.keys(environment).filter((key) => key.startsWith("GIT_"))).toEqual([]);
  });

  test("keeps GIT_* variables when the caller opts out of stripping", async () => {
    const environment = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const engine = yield* spawnEngineProcess({
            ...node("process.stdout.write(JSON.stringify(process.env) + '\\n')", {
              ...Object.fromEntries(
                Object.entries(process.env).filter(([key]) => key !== "NO_COLOR"),
              ),
              GIT_DIR: "/elsewhere/.git",
            }),
            stripGitEnvironment: false,
          });

          const [printed] = yield* Stream.runCollect(jsonLines(engine.child.stdout, Environment));

          return printed!;
        }),
      ),
    );

    expect(environment.GIT_DIR).toBe("/elsewhere/.git");
    expect(environment.NO_COLOR).toBeUndefined();
  });

  test.skipIf(process.platform === "win32")(
    "closing the scope stops the engine and the processes it started",
    async () => {
      const pids = await Effect.runPromise(
        Effect.scoped(
          Effect.gen(function* () {
            const engine = yield* spawnEngineProcess(
              node(`
                const { spawn } = require("node:child_process");
                const grandchild = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
                process.stdout.write(JSON.stringify([process.pid, grandchild.pid]) + "\\n");
                setInterval(() => {}, 1000);
              `),
            );

            const [started] = yield* Stream.runCollect(
              Stream.take(jsonLines(engine.child.stdout, Pids), 1),
            );

            const pids = started!;

            expect(yield* Effect.promise(() => alive(pids))).toEqual(pids);

            return pids;
          }),
        ),
      );

      expect(pids).toHaveLength(2);
      expect(await alive(pids)).toEqual([]);
    },
  );

  test("reports a crash as EngineCrashed with the bounded stderr tail", async () => {
    const crash = await Effect.runPromise(
      Effect.scoped(
        Effect.gen(function* () {
          const engine = yield* spawnEngineProcess(
            node(`
              process.stderr.write("x".repeat(20000));
              process.stderr.write("\\nControlled engine crash.\\n", () => process.exit(3));
            `),
          );

          return yield* Effect.flip(engine.completion);
        }),
      ),
    );

    expect(crash).toBeInstanceOf(EngineCrashed);
    expect(crash.exitCode).toBe(3);
    expect(crash.signal).toBeNull();
    expect(Buffer.byteLength(crash.stderrTail)).toBe(stderrTailBytes);
    expect(crash.stderrTail.endsWith("\nControlled engine crash.\n")).toBe(true);
    expect(crash.message).toStartWith("The engine process exited with code 3. stderr: xxx");
  });

  test.skipIf(process.platform === "win32")(
    "a group terminates later spawns too and reports the signal of a killed engine",
    async () => {
      const crash = await Effect.runPromise(
        Effect.scoped(
          Effect.gen(function* () {
            const group = yield* makeEngineProcessGroup;
            const first = group.spawn(node("setInterval(() => {}, 1000)"));

            yield* group.terminate;
            const second = group.spawn(node("setInterval(() => {}, 1000)"));

            yield* group.terminate;

            expect(yield* first.exit).toEqual({ exitCode: null, signal: "SIGKILL" });

            return yield* Effect.flip(second.completion);
          }),
        ),
      );

      expect(crash).toMatchObject({ exitCode: null, signal: "SIGKILL", stderrTail: "" });
      expect(crash.message).toBe("The engine process was terminated by signal SIGKILL");
    },
  );
});

describe("JSONL framing", () => {
  test("splits on LF only, so U+2028 and U+2029 inside a JSON string stay in their line", async () => {
    const values = await collect(Readable.from([`{"text":"one two three"}\n{"text":"four"}\n`]));

    expect(values).toEqual([{ text: "one two three" }, { text: "four" }]);
  });

  test("reassembles lines and multibyte characters split across chunks", async () => {
    const bytes = Buffer.from('{"label":"私の棚"}\n{"n":1}\n{"n":2}');
    const chunks = [3, 9, 10, 11, 21, bytes.length].map((end, index, ends) =>
      bytes.subarray(index === 0 ? 0 : ends[index - 1], end),
    );

    expect(await collect(Readable.from(chunks))).toEqual([{ label: "私の棚" }, { n: 1 }, { n: 2 }]);
  });

  test("keeps CR in the framed line, which JSON parsing then ignores as whitespace", async () => {
    const framed = await Effect.runPromise(
      Stream.runCollect(lines(Readable.from(['{"a":1}\r\n{"b":2}\r\n']))),
    );

    expect(framed).toEqual(['{"a":1}\r', '{"b":2}\r']);
    expect(await collect(Readable.from(['{"a":1}\r\n{"b":2}\r\n']))).toEqual([{ a: 1 }, { b: 2 }]);
  });

  test("skips blank lines and fails on a line that isn't JSON without echoing it", async () => {
    expect(await collect(Readable.from(["\n  \n", '{"a":1}\n\n']))).toEqual([{ a: 1 }]);

    const failure = await Effect.runPromise(
      Effect.flip(
        Stream.runCollect(jsonLines(Readable.from(['{"a":1}\nPRIVATE not json\n']), Json)),
      ),
    );

    expect(failure).toBeInstanceOf(EngineProtocolError);
    expect(failure.message).not.toContain("PRIVATE");
  });
});
