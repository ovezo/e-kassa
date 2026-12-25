import { createClient, type Client, type InStatement } from "@libsql/client/http";
import type { Statement } from "./statements";
import { SyncError } from "./sync-error";

const REQUEST_TIMEOUT_MS = 90_000;

/** The shared Turso database, reached over plain HTTPS. */
export type Cloud = {
  /** Each statement returns one JSON column `j`; all of them see the same moment. */
  read(statements: Statement[]): Promise<unknown[][][]>;
  /** All or nothing. */
  write(statements: Statement[]): Promise<void>;
  close(): void;
};

function toLibsql(s: Statement): InStatement {
  return { sql: s.sql, args: s.json === undefined ? [] : [JSON.stringify(s.json)] };
}

function toSyncError(e: unknown): Error {
  const parts: string[] = [];
  for (let x: unknown = e; x instanceof Error && parts.length < 5; x = x.cause) {
    parts.push(`${x.name}: ${x.message}`);
  }
  const text = parts.join(" <- ");
  if (/\b401\b|\b403\b|unauthorized|JWT/i.test(text)) return new SyncError("auth", text);
  if (/fetch failed|network|timeout|abort|ENOTFOUND|ECONN|EAI_AGAIN|ETIMEDOUT|\b50[234]\b/i.test(text)) {
    return new SyncError("network", text);
  }
  return e instanceof Error ? e : new Error(text);
}

export function connectCloud(url: string, authToken: string): Cloud {
  const client: Client = createClient({
    url,
    authToken,
    fetch: (request: Request) =>
      fetch(request, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }),
  });

  async function batch(statements: Statement[], mode: "read" | "write") {
    try {
      return await client.batch(statements.map(toLibsql), mode);
    } catch (e) {
      throw toSyncError(e);
    }
  }

  return {
    async read(statements) {
      const results = await batch(statements, "read");
      return results.map((r) => r.rows.map((row) => JSON.parse(String(row.j)) as unknown[]));
    },
    async write(statements) {
      await batch(statements, "write");
    },
    close: () => client.close(),
  };
}
