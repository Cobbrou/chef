import { randomUUID } from "node:crypto";
import { SqlClient } from "@effect/sql";
import { SqliteClient } from "@effect/sql-sqlite-node";
import { Machine, Project } from "@chef/domain";
import { Effect, ManagedRuntime, Schema } from "effect";

export interface Database {
  snapshot(): Promise<{ machine: Machine; projects: ReadonlyArray<Project> }>;
  close(): Promise<void>;
}

export async function openDatabase(filename: string): Promise<Database> {
  const runtime = ManagedRuntime.make(SqliteClient.layer({ filename }));

  try {
    await runtime.runPromise(Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`CREATE TABLE IF NOT EXISTS machine (
        singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
        id TEXT NOT NULL
      )`;
      yield* sql`CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL
      )`;
      yield* sql`INSERT OR IGNORE INTO machine (singleton, id) VALUES (1, ${randomUUID()})`;
    }));
  } catch (error) {
    await runtime.dispose();
    throw error;
  }

  return {
    snapshot: () => runtime.runPromise(Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const [machine] = yield* sql`SELECT id FROM machine WHERE singleton = 1`;
      const projects = yield* sql`SELECT id, name FROM projects ORDER BY name, id`;
      return {
        machine: Schema.decodeUnknownSync(Machine)(machine),
        projects: Schema.decodeUnknownSync(Schema.Array(Project))(projects),
      };
    })),
    close: () => runtime.dispose(),
  };
}
