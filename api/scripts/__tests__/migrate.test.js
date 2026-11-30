import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { migrate, parseArgs } = require("../migrate.cjs");

const fakeClient = ({ applied = [], hasTables = false } = {}) => {
  const recorded = new Set(applied);
  const executed = [];
  return {
    executed,
    recorded,
    query: async (sql, params) => {
      if (sql.startsWith("SELECT filename FROM schema_migrations")) {
        return { rows: [...recorded].map((filename) => ({ filename })) };
      }
      if (sql.includes("information_schema.tables")) return { rows: hasTables ? [{}] : [] };
      if (sql.startsWith("INSERT INTO schema_migrations (filename) VALUES")) recorded.add(params[0]);
      else if (sql.startsWith("INSERT INTO schema_migrations")) params[0].forEach((file) => recorded.add(file));
      else if (sql.startsWith("-- ")) executed.push(sql);
      return { rows: [] };
    },
  };
};

const files = ["001_a.sql", "002_b.sql", "003_c.sql"];
const readSql = (file) => `-- ${file}`;
const log = () => {};

describe("migrate", () => {
  it("runs only unrecorded migrations in order and records them", async () => {
    const client = fakeClient({ applied: ["001_a.sql"] });

    const ran = await migrate({ client, files, readSql, log });

    expect(ran).toEqual(["002_b.sql", "003_c.sql"]);
    expect(client.executed).toEqual(["-- 002_b.sql", "-- 003_c.sql"]);
    expect([...client.recorded]).toEqual(files);
  });

  it("refuses to run against an existing schema without migration history", async () => {
    const client = fakeClient({ hasTables: true });

    await expect(migrate({ client, files, readSql, log })).rejects.toThrow(/--baseline/);
    expect(client.executed).toEqual([]);
  });

  it("runs every migration on an empty database", async () => {
    const client = fakeClient();

    await expect(migrate({ client, files, readSql, log })).resolves.toEqual(files);
  });

  it("baselines through a file without executing any SQL", async () => {
    const client = fakeClient({ hasTables: true });

    await migrate({ client, files, readSql, baseline: "002_b.sql", log });

    expect(client.executed).toEqual([]);
    expect([...client.recorded]).toEqual(["001_a.sql", "002_b.sql"]);
    await expect(migrate({ client, files, readSql, log })).resolves.toEqual(["003_c.sql"]);
  });

  it("rejects an unknown baseline file and unknown arguments", async () => {
    await expect(migrate({ client: fakeClient(), files, readSql, baseline: "999_x.sql", log })).rejects.toThrow(
      /Unknown migration/
    );
    expect(() => parseArgs(["028_image_chats.sql"])).toThrow(/Usage/);
  });
});
