import Sqlite from "better-sqlite3";
import { Cache, Context, Duration, Effect, Exit, Layer, Semaphore, Stream } from "effect";
import { Reactivity } from "effect/reactivity";
import { SqlClient, SqlError, Statement, type SqlConnection } from "effect/sql";

const failure = (message: string, operation: string) => (cause: unknown) =>
  new SqlError.SqlError({ reason: SqlError.classifySqliteError(cause, { message, operation }) });

const make = (filename: string) =>
  Effect.gen(function* () {
    const db = yield* Effect.acquireRelease(
      Effect.try({
        try: () => new Sqlite(filename),
        catch: failure("Failed to open database", "connect"),
      }),
      (db) => Effect.sync(() => db.close()),
    );

    yield* Effect.try({
      try: () => db.pragma("journal_mode = WAL"),
      catch: failure("Failed to configure database", "connect"),
    });

    const prepare = (sql: string) =>
      Effect.try({
        try: () => db.prepare(sql),
        catch: failure("Failed to prepare statement", "prepare"),
      });

    const prepareCache = yield* Cache.makeWith(prepare, {
      capacity: 200,
      timeToLive: (exit) => (Exit.isSuccess(exit) ? Duration.minutes(10) : Duration.zero),
    });

    const run = <A>(statement: Sqlite.Statement, execute: () => A) =>
      Effect.withFiber<A, SqlError.SqlError>((fiber) =>
        Effect.try({
          try: () => {
            statement.safeIntegers(Context.get(fiber.context, SqlClient.SafeIntegers));

            return execute();
          },
          catch: failure("Failed to execute statement", "execute"),
        }),
      );

    const rows = (statement: Sqlite.Statement, params: ReadonlyArray<unknown>) =>
      run(statement, (): ReadonlyArray<any> => {
        if (statement.reader) return statement.all(...params);

        statement.run(...params);

        return [];
      });

    const raw = (statement: Sqlite.Statement, params: ReadonlyArray<unknown>) =>
      run(statement, (): ReadonlyArray<unknown> | Sqlite.RunResult =>
        statement.reader ? statement.all(...params) : statement.run(...params),
      );

    const values = (statement: Sqlite.Statement, params: ReadonlyArray<unknown>) =>
      statement.reader
        ? Effect.acquireUseRelease(
            Effect.sync(() => statement.raw(true)),
            () =>
              run(statement, () => {
                // SAFETY: raw(true) makes better-sqlite3 return each row as an array of column values.
                return statement.all(...params) as ReadonlyArray<ReadonlyArray<unknown>>;
              }),
            () => Effect.sync(() => statement.raw(false)),
          )
        : Effect.as(
            run(statement, () => statement.run(...params)),
            [],
          );

    const connection: SqlConnection.Connection & { readonly db: Sqlite.Database } = {
      db,
      execute: (sql, params, transformRows) =>
        Effect.flatMap(Cache.get(prepareCache, sql), (statement) => rows(statement, params)).pipe(
          transformRows ? Effect.map(transformRows) : (effect) => effect,
        ),
      executeRaw: (sql, params) =>
        Effect.flatMap(Cache.get(prepareCache, sql), (statement) => raw(statement, params)),
      executeValues: (sql, params) =>
        Effect.flatMap(Cache.get(prepareCache, sql), (statement) => values(statement, params)),
      executeValuesUnprepared: (sql, params) =>
        Effect.flatMap(prepare(sql), (statement) => values(statement, params)),
      executeUnprepared: (sql, params, transformRows) =>
        Effect.flatMap(prepare(sql), (statement) => rows(statement, params ?? [])).pipe(
          transformRows ? Effect.map(transformRows) : (effect) => effect,
        ),
      executeStream: () => Stream.die("executeStream not implemented"),
    };

    const { acquirer, borrower, onCommitFailure, transactionAcquirer } =
      SqlClient.makeSqliteAcquirers({
        connection: Effect.succeed(connection),
        semaphore: yield* Semaphore.make(1),
        isTransaction: (conn) => conn.db.inTransaction,
      });

    return yield* SqlClient.make({
      acquirer,
      borrower,
      compiler: Statement.makeCompilerSqlite(),
      transactionAcquirer,
      onCommitFailure,
      spanAttributes: [["db.system.name", "sqlite"]],
    });
  });

export const layer = (filename: string): Layer.Layer<SqlClient.SqlClient, SqlError.SqlError> =>
  Layer.effect(SqlClient.SqlClient, make(filename)).pipe(Layer.provide(Reactivity.layer));
