import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "../shared/schema.js";
import { supabaseCA } from "./supabaseCA.js";

const { Pool } = pg;

const connectionString = process.env.DATABASE_URL || process.env.SUPABASE_DATABASE_URL;
if (!connectionString) {
  throw new Error("DATABASE_URL or SUPABASE_DATABASE_URL must be set");
}

const url = new URL(connectionString);
const direct = /^db\.([a-z0-9]+)\.supabase\.co$/.exec(url.hostname);
const poolerHost = process.env.SUPABASE_POOLER_HOST;
const poolerPattern = /^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/;

// Vercel cannot reach the direct IPv6 endpoint. Supavisor routes by role.project.
if (direct && poolerHost) {
  if (!poolerPattern.test(poolerHost)) throw new Error("Invalid Supabase pooler host");
  url.hostname = poolerHost;
  url.port = "6543";
  url.username += "." + direct[1];
}

const pooled = poolerPattern.test(url.hostname);
export const dbType = direct || pooled ? "supabase" : "replit";
if (dbType === "supabase") {
  // pg connection-string SSL flags would override the verified CA below.
  for (const key of ["ssl", "sslmode", "sslcert", "sslkey", "sslrootcert"]) {
    url.searchParams.delete(key);
  }
}

export const pool = new Pool({
  connectionString: url.href,
  ssl: dbType === "supabase" ? { ca: supabaseCA, rejectUnauthorized: true } : undefined,
  connectionTimeoutMillis: 8000,
  ...(pooled ? { max: 2 } : {}),
});
export const db = drizzle(pool, { schema });
