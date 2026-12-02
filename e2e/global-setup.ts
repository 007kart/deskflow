import { execSync } from "node:child_process";
import { Pool } from "pg";
import { AI_ENV } from "../playwright.config";

// Creates the e2e database if needed, applies migrations and loads the demo data.
export default async function globalSetup() {
  const url = process.env.E2E_DATABASE_URL ?? "postgres://postgres:postgres@localhost:5432/deskflow_e2e";
  const target = new URL(url);
  const dbName = target.pathname.slice(1);

  const admin = new URL(url);
  admin.pathname = "/postgres";
  const pool = new Pool({ connectionString: admin.toString() });
  try {
    const { rowCount } = await pool.query("select 1 from pg_database where datname = $1", [dbName]);
    if (!rowCount) await pool.query(`create database "${dbName.replace(/"/g, '""')}"`);
  } finally {
    await pool.end();
  }

  const env = { ...process.env, DATABASE_URL: url };
  execSync("npm run db:migrate", { stdio: "inherit", env });
  execSync("npm run db:seed", { stdio: "inherit", env });
  // Index the seeded tickets (through the stub) so "Similar tickets" has data to search.
  execSync("npm run ai:embed", { stdio: "inherit", env: { ...env, ...AI_ENV } });
}
