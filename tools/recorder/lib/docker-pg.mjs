// A throwaway Postgres 19.0 server in Docker. Replaces pgtrace's scripts/lib/native-pg.mjs, which
// started a local Postgres 18. The settings and lsnToNumber/RAW_TYPES come from that file.
//
// Every run gets its own container, reachable from this computer only (127.0.0.1, random port,
// random password), and removes it at the end. It never touches a server it didn't start.

import { execFileSync, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import pg from "pg";

/** The exact version every puzzle is proven on. */
export const IMAGE = "postgres:19.0";
export const VERSION = "19.0";

export const TRACE_SETTINGS = {
  TimeZone: "UTC",
  DateStyle: "ISO, MDY",
  extra_float_digits: "1",
  lc_messages: "C",
  jit: "off",
  max_parallel_workers_per_gather: "0",
  autovacuum: "off",
  synchronize_seqscans: "off",
  checkpoint_timeout: "1d",
  max_wal_size: "4GB",
  bgwriter_lru_maxpages: "0",
  wal_writer_delay: "10s",
  deadlock_timeout: "100ms",
  log_checkpoints: "on",
  log_line_prefix: "",
  log_min_messages: "warning",
  log_error_verbosity: "default",
  wal_level: "replica",
  full_page_writes: "on",
};

/** node-pg type config that keeps every value as the server's text (never parsed) */
export const RAW_TYPES = { getTypeParser: () => (v) => v };

/** "0/1549A28" → 22321704 (asserts it fits a js number exactly) */
export function lsnToNumber(s) {
  if (s == null) return null;
  const m = /^([0-9A-Fa-f]+)\/([0-9A-Fa-f]+)$/.exec(String(s).trim());
  if (!m) throw new Error(`not an LSN: ${s}`);
  const n = parseInt(m[1], 16) * 2 ** 32 + parseInt(m[2], 16);
  if (n >= 2 ** 53) throw new Error(`LSN ${s} doesn't fit in 53 bits`);
  return n;
}

const docker = (...args) => execFileSync("docker", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

const live = new Set();
const cleanup = () => {
  for (const id of live) spawnSync("docker", ["rm", "-f", "-v", id], { stdio: "ignore" });
  live.clear();
};
process.on("exit", cleanup);
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => process.exit(130));

export async function startCluster({ settings = TRACE_SETTINGS, checksums = false } = {}) {
  const password = crypto.randomBytes(16).toString("hex");
  const id = docker(
    "run", "-d", "--pull=never", "-p", "127.0.0.1::5432", "--label", "pgpuzzles=recorder",
    "-e", `POSTGRES_PASSWORD=${password}`,
    "-e", `POSTGRES_INITDB_ARGS=--no-locale -E UTF8 ${checksums ? "--data-checksums" : "--no-data-checksums"}`,
    IMAGE,
    ...Object.entries(settings).flatMap(([k, v]) => ["-c", `${k}=${v}`]),
  );
  live.add(id);
  const findPort = () => Number(/:(\d+)$/m.exec(docker("port", id, "5432/tcp"))[1]);
  let port = findPort();
  const clients = new Set();

  const connect = async ({ application_name }) => {
    const c = new pg.Client({ host: "127.0.0.1", port, user: "postgres", database: "postgres", password, application_name });
    c.on("error", () => {});
    await c.connect();
    clients.add(c);
    c.once("end", () => clients.delete(c));
    return c;
  };

  const ready = async () => {
    // While the image initialises itself its server has no TCP port, so the first
    // connection that works is to the real server.
    const deadline = Date.now() + 60_000;
    for (;;) {
      try {
        await (await connect({ application_name: "recorder start" })).end();
        break;
      } catch (e) {
        if (Date.now() > deadline) throw new Error(`Postgres didn't start: ${e.message}\n${logs(id)}`);
        await new Promise((r) => setTimeout(r, 100));
      }
    }
  };
  await ready();

  return {
    connect,
    log: () => logs(id),
    digest: docker("image", "inspect", IMAGE, "--format", "{{index .RepoDigests 0}}"),
    /** SIGKILL to every process at once, like a power cut: nothing is flushed or cleaned up */
    crash() {
      docker("kill", id);
      clients.clear();
    },
    /** the same data folder comes back up, so Postgres runs crash recovery */
    async restart() {
      docker("start", id);
      port = findPort(); // Docker picks a new port
      await ready();
    },
    async destroy() {
      await Promise.all([...clients].map((c) => c.end().catch(() => {})));
      spawnSync("docker", ["rm", "-f", "-v", id], { stdio: "ignore" });
      live.delete(id);
    },
  };
}

const logs = (id) => spawnSync("docker", ["logs", id], { encoding: "utf8" }).stderr;
