import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "pg";

const MIGRATIONS_DIR = join(__dirname, "..", "migrations");
const BOOTSTRAP = join(__dirname, "00_bootstrap.sql");

export interface TestDb {
  url: string;
  stop: () => void;
}

function bin(name: string): string {
  // Resolve initdb/pg_ctl from PATH (Homebrew postgresql@18 lives in /opt/homebrew/bin).
  return name;
}

async function waitReady(url: string, tries = 40): Promise<void> {
  for (let i = 0; i < tries; i++) {
    const c = new Client({ connectionString: url });
    try {
      await c.connect();
      await c.end();
      return;
    } catch {
      await c.end().catch(() => {});
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  throw new Error("Postgres did not become ready in time");
}

/**
 * Spin up a throwaway Postgres cluster, apply the auth shim + every migration,
 * and return a connection URL. No Docker / Supabase CLI required.
 */
export async function startTestDb(): Promise<TestDb> {
  const dataDir = mkdtempSync(join(tmpdir(), "creaseos-pg-"));
  const port = 55000 + Math.floor(Math.random() * 4000);

  execFileSync(
    bin("initdb"),
    ["-D", dataDir, "-U", "postgres", "--auth-local=trust", "--auth-host=trust", "-E", "UTF8"],
    { stdio: "ignore" },
  );

  execFileSync(
    bin("pg_ctl"),
    [
      "-D", dataDir,
      "-o", `-p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=${dataDir} -c fsync=off`,
      "-w", "-t", "30",
      "-l", join(dataDir, "server.log"),
      "start",
    ],
    { stdio: "ignore" },
  );

  const adminUrl = `postgresql://postgres@127.0.0.1:${port}/postgres`;
  await waitReady(adminUrl);

  const admin = new Client({ connectionString: adminUrl });
  await admin.connect();
  await admin.query("create database creaseos_test");
  await admin.end();

  const url = `postgresql://postgres@127.0.0.1:${port}/creaseos_test`;
  const db = new Client({ connectionString: url });
  await db.connect();

  // Apply bootstrap, then migrations in filename order.
  await db.query(readFileSync(BOOTSTRAP, "utf8"));
  const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort();
  for (const f of files) {
    try {
      await db.query(readFileSync(join(MIGRATIONS_DIR, f), "utf8"));
    } catch (e) {
      await db.end().catch(() => {});
      throw new Error(`Migration ${f} failed: ${(e as Error).message}`);
    }
  }
  await db.end();

  const stop = () => {
    try {
      execFileSync(bin("pg_ctl"), ["-D", dataDir, "-m", "immediate", "stop"], { stdio: "ignore" });
    } catch {
      /* already down */
    }
    rmSync(dataDir, { recursive: true, force: true });
  };

  return { url, stop };
}
