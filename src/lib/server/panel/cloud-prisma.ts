import { PrismaLibSQL } from "@prisma/adapter-libsql/web";
import { PrismaClient } from "@prisma/client";

let client: PrismaClient | null = null;

/** Prisma on the shared Turso DB. Only the server ever sees the token. */
export function cloudPrisma(): PrismaClient {
  if (!client) {
    const adapter = new PrismaLibSQL(
      {
        url: process.env.TURSO_DATABASE_URL!.trim(),
        authToken: process.env.TURSO_AUTH_TOKEN!.trim(),
      },
      // The restaurant's SQLite stores dates as unix ms; date filters need the same here.
      { timestampFormat: "unixepoch-ms" },
    );
    client = new PrismaClient({ adapter, log: ["error"] });
  }
  return client;
}
