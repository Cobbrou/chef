import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { once } from "node:events";

import type { AgentAccount, AgentAccountLogin } from "@chef/domain";

import { AgentAccountError, type AgentAccountManager } from "./agent-accounts";
import { EngineRegistry } from "./engines/EngineRegistry";

const loginTimeout = 10 * 60 * 1000;
const outputLimit = 64 * 1024;

interface LoginSession {
  child: ChildProcessWithoutNullStreams;
  draft: AgentAccount | null;
  state: AgentAccountLogin;
  output: string;
  ending: "cancelled" | "timed-out" | null;
  settled: Promise<void>;
}

function failure(output: string, ending: LoginSession["ending"]): string {
  if (ending === "timed-out") return "Sign-in timed out. Start it again when you're ready.";
  const lines = output
    .split(/\r?\n/)
    .map((line) => line.replace(/^.*Paste code here if prompted >\s*/, "").trim())
    .filter(Boolean);

  const reported = lines.findLast((line) => /fail|error|invalid|denied/i.test(line));

  return reported && reported.length <= 300 ? reported : "Sign-in didn't complete. Try again.";
}

export class AgentAccountLogins {
  private readonly sessions = new Map<string, LoginSession>();
  private readonly starting = new Map<string, Promise<AgentAccountLogin>>();

  constructor(
    private readonly accounts: AgentAccountManager,
    private readonly publish: (login: AgentAccountLogin) => void,
    private readonly registered: () => Promise<void> = async () => undefined,
  ) {}

  start(id: string): Promise<AgentAccountLogin> {
    const session = this.sessions.get(id);

    if (session) return Promise.resolve(session.state);
    const pending = this.starting.get(id);

    if (pending) return pending;
    const started = this.spawn(id, null).finally(() => this.starting.delete(id));

    this.starting.set(id, started);

    return started;
  }

  async startNew(harnessId: AgentAccount["harnessId"], name: string): Promise<AgentAccountLogin> {
    const draft = await this.accounts.prepare(harnessId, name);

    return this.spawn(draft.id, draft).catch(async (cause: unknown) => {
      await this.accounts.discard(draft);

      throw cause;
    });
  }

  submitCode(id: string, code: string): AgentAccountLogin {
    const session = this.sessions.get(id);

    if (!session || session.child.stdin.writableEnded)
      throw new AgentAccountError("No sign-in is waiting for this account. Start sign-in again.");

    session.child.stdin.end(`${code.trim()}\n`);

    return session.state;
  }

  async cancel(id: string): Promise<AgentAccountLogin> {
    await this.starting.get(id)?.catch(() => undefined);
    const session = this.sessions.get(id);

    if (session) {
      session.ending ??= "cancelled";
      await this.stop(session);
    }

    return { agentAccountId: id, status: "cancelled", url: null, message: null };
  }

  async close(): Promise<void> {
    await Promise.allSettled(this.starting.values());
    await Promise.all(
      [...this.sessions.values()].map((session) => {
        session.ending ??= "cancelled";

        return this.stop(session);
      }),
    );
  }

  private async spawn(id: string, draft: AgentAccount | null): Promise<AgentAccountLogin> {
    const target = await this.accounts.loginTarget(draft ?? (await this.accounts.account(id)));

    const child = spawn(target.executable, target.arguments, {
      env: target.environment,
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });

    await once(child, "spawn").catch((cause: unknown) => {
      throw new AgentAccountError(
        `Couldn't start the native sign-in: ${cause instanceof Error ? cause.message : String(cause)}`,
      );
    });

    const closed = Promise.withResolvers<number | null>();

    child.once("close", (code: number | null) => closed.resolve(code));
    const session: LoginSession = {
      child,
      draft,
      state: { agentAccountId: id, status: "waiting", url: null, message: null },
      output: "",
      ending: null,
      settled: closed.promise.then((code) => this.finish(session, code)),
    };

    const read = (chunk: Buffer) => {
      if (session.output.length < outputLimit)
        session.output = (session.output + chunk.toString("utf8")).slice(0, outputLimit);

      if (session.state.url !== null) return;
      const url = /https:\/\/\S+/.exec(session.output)?.[0];

      if (!url || !URL.canParse(url)) return;
      session.state = { ...session.state, url };
      this.publish(session.state);
    };

    child.stdout.on("data", read);
    child.stderr.on("data", read);
    child.stdin.on("error", () => undefined);
    child.on("error", () => undefined);

    const timer = setTimeout(() => {
      session.ending ??= "timed-out";
      void this.stop(session);
    }, loginTimeout);

    void session.settled.finally(() => clearTimeout(timer));
    this.sessions.set(id, session);

    return session.state;
  }

  private async finish(session: LoginSession, code: number | null): Promise<void> {
    const id = session.state.agentAccountId;
    let state: AgentAccountLogin =
      session.ending === "cancelled"
        ? { agentAccountId: id, status: "cancelled", url: null, message: null }
        : code === 0 && session.ending === null
          ? { agentAccountId: id, status: "completed", url: null, message: null }
          : {
              agentAccountId: id,
              status: "failed",
              url: null,
              message: failure(session.output, session.ending),
            };

    if (session.draft && state.status === "completed") {
      const draft = session.draft;
      const subscription = EngineRegistry.find(draft.harnessId)?.accounts.profileSubscription;

      state = await this.accounts
        .statusOf(draft)
        .then(async (status) => {
          if (
            status.authentication !== "ready" ||
            (subscription && status.authKind !== "subscription")
          )
            throw new AgentAccountError(
              subscription
                ? `This sign-in isn't a ${subscription} subscription. Sign in with a ${subscription} subscription to add this profile.`
                : `This sign-in didn't complete. Sign in to ${EngineRegistry.displayName(draft.harnessId)} again to add this profile.`,
            );

          await this.accounts.register(draft);
          await this.registered();

          return state;
        })
        .catch((cause: unknown): AgentAccountLogin => ({
          agentAccountId: id,
          status: "failed",
          url: null,
          message:
            cause instanceof AgentAccountError
              ? cause.message
              : "The profile couldn't be added. Try again.",
        }));
    }

    if (session.draft && state.status !== "completed")
      await this.accounts.discard(session.draft).catch(() => undefined);

    if (this.sessions.get(id) === session) this.sessions.delete(id);
    session.state = state;
    this.publish(state);
  }

  private async stop(session: LoginSession): Promise<void> {
    if (session.child.exitCode === null && session.child.signalCode === null) {
      session.child.kill("SIGTERM");
      const forced = setTimeout(() => session.child.kill("SIGKILL"), 3000);

      await session.settled.finally(() => clearTimeout(forced));

      return;
    }

    await session.settled;
  }
}
