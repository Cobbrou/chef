import { randomUUID } from "node:crypto";
import { SqlClient } from "@effect/sql";
import { SqliteClient } from "@effect/sql-sqlite-node";
import { Machine, Project, ProjectId } from "@chef/domain";
import { Effect, ManagedRuntime, Schema } from "effect";

export interface Database {
  snapshot(): Promise<{ machine: Machine; projects: ReadonlyArray<Project>; lastProjectId: string | null }>;
  importProject(project: { name: string; repositoryPath: string; gitDirectory: string }): Promise<void>;
  selectProject(projectId: string | null): Promise<void>;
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
      const columns = yield* sql<{ name: string }>`PRAGMA table_info(projects)`;
      if (!columns.some((column) => column.name === "repository_path")) {
        yield* sql.withTransaction(Effect.gen(function* () {
          yield* sql`ALTER TABLE projects ADD COLUMN repository_path TEXT NOT NULL DEFAULT ''`;
          yield* sql`ALTER TABLE projects ADD COLUMN git_directory TEXT NOT NULL DEFAULT ''`;
          yield* sql`CREATE UNIQUE INDEX projects_git_directory ON projects(git_directory)`;
        }));
      }
      yield* sql`CREATE TABLE IF NOT EXISTS navigation (
        singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
        project_id TEXT REFERENCES projects(id)
      )`;
      yield* sql`INSERT OR IGNORE INTO navigation (singleton, project_id) VALUES (1, NULL)`;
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
      const projects = yield* sql`SELECT id, name, repository_path AS repositoryPath FROM projects ORDER BY name, id`;
      const [navigation] = yield* sql`SELECT project_id AS lastProjectId FROM navigation WHERE singleton = 1`;
      return {
        machine: Schema.decodeUnknownSync(Machine)(machine),
        projects: Schema.decodeUnknownSync(Schema.Array(Project))(projects),
        lastProjectId: Schema.decodeUnknownSync(Schema.Struct({ lastProjectId: Schema.NullOr(ProjectId) }))(navigation).lastProjectId,
      };
    })),
    importProject: (project) => runtime.runPromise(Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`INSERT INTO projects (id, name, repository_path, git_directory)
        VALUES (${randomUUID()}, ${project.name}, ${project.repositoryPath}, ${project.gitDirectory})
        ON CONFLICT(git_directory) DO NOTHING`;
    })),
    selectProject: (projectId) => runtime.runPromise(Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql.withTransaction(Effect.gen(function* () {
        if (projectId !== null) {
          const projects = yield* sql`SELECT id FROM projects WHERE id = ${projectId}`;
          if (projects.length === 0) return yield* Effect.fail(new Error("Projet introuvable"));
        }
        yield* sql`UPDATE navigation SET project_id = ${projectId} WHERE singleton = 1`;
      }));
    })),
    close: () => runtime.dispose(),
  };
}
