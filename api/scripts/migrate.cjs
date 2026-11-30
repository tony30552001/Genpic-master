const fs = require("fs");
const path = require("path");

const MIGRATIONS_DIR = path.resolve(__dirname, "..", "..", "db", "migrations");
const LOCK_ID = 7_294_013;

const listMigrations = (dir = MIGRATIONS_DIR) =>
  fs.readdirSync(dir).filter((file) => file.endsWith(".sql")).sort();

const migrate = async ({ client, files, readSql, baseline = null, log = console.log }) => {
  await client.query("SELECT pg_advisory_lock($1)", [LOCK_ID]);
  try {
    await client.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (filename text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())"
    );

    if (baseline) {
      const index = files.indexOf(baseline);
      if (index === -1) throw new Error(`Unknown migration: ${baseline}`);
      const marked = files.slice(0, index + 1);
      await client.query(
        "INSERT INTO schema_migrations (filename) SELECT unnest($1::text[]) ON CONFLICT DO NOTHING",
        [marked]
      );
      log(`Baselined ${marked.length} migrations through ${baseline}`);
      return [];
    }

    const { rows } = await client.query("SELECT filename FROM schema_migrations");
    const applied = new Set(rows.map((row) => row.filename));
    if (applied.size === 0) {
      const existing = await client.query(
        "SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name <> 'schema_migrations' LIMIT 1"
      );
      if (existing.rows.length > 0) {
        throw new Error(
          "Database has tables but no migration history. Run: node api/scripts/migrate.cjs --baseline <last-applied-file>"
        );
      }
    }

    const pending = files.filter((file) => !applied.has(file));
    for (const file of pending) {
      log(`Running ${file}`);
      await client.query(readSql(file));
      await client.query("INSERT INTO schema_migrations (filename) VALUES ($1)", [file]);
    }
    if (pending.length === 0) log("No pending migrations");
    return pending;
  } finally {
    await client.query("SELECT pg_advisory_unlock($1)", [LOCK_ID]);
  }
};

const parseArgs = (argv) => {
  if (argv.length === 0) return { baseline: null };
  if (argv.length === 2 && argv[0] === "--baseline") return { baseline: argv[1] };
  throw new Error("Usage: migrate.cjs [--baseline <file>]");
};

const main = async () => {
  const { baseline } = parseArgs(process.argv.slice(2));
  if (!process.env.DATABASE_URL) throw new Error("Missing DATABASE_URL");
  const { Client } = require("pg");
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized: false } : undefined,
  });
  await client.connect();
  try {
    await migrate({
      client,
      files: listMigrations(),
      readSql: (file) => fs.readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"),
      baseline,
    });
  } finally {
    await client.end();
  }
};

if (require.main === module) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}

module.exports = { migrate, listMigrations, parseArgs };