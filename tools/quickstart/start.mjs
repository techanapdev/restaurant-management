#!/usr/bin/env node
// From a fresh clone to a running app with demo data, in one command:
//   node tools/quickstart/start.mjs              install, start the local database, open the site
//   node tools/quickstart/start.mjs --setup-only everything except starting the site
//   node tools/quickstart/start.mjs --reset      also wipe the LOCAL database back to the demo data
// Needs Node 22+ and a running Docker. Everything stays on this computer. Safe to run again: it keeps the
// database and an existing apps/web/.env.local. Uses only Node's own modules, as nothing is installed yet.
import { spawn, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const windows = process.platform === "win32";
const known = ["--setup-only", "--reset"];
const args = process.argv.slice(2);
const SUPABASE = "2.90.0"; // the version CI uses
// Supabase's own admin screens and extras; the app uses none of them, and a small Docker runs out of memory with them.
const EXTRAS = "studio,postgres-meta,logflare,vector,edge-runtime,imgproxy";
const SHOP = "b0000000-0000-0000-0000-000000000001";
const BRANCH = "c0000000-0000-0000-0000-000000000001";

const say = (text) => console.log(`\n▸ ${text}`);
function stop(text) {
  console.error(`\n✖ ${text}`);
  process.exit(1);
}
const run = (cmd, options = {}) => spawnSync(cmd[0], cmd.slice(1), { cwd: root, stdio: "inherit", shell: windows, ...options });
const read = (cmd) => {
  const done = run(cmd, { stdio: ["ignore", "pipe", "ignore"], encoding: "utf8" });
  return done.status === 0 ? done.stdout.trim() : null;
};
function must(cmd, hint) {
  if (run(cmd).status !== 0) stop(hint);
}

const unknown = args.find((a) => !known.includes(a));
if (unknown) stop(`Unknown option ${unknown}. Options: ${known.join(", ")}`);
if (Number(process.versions.node.split(".")[0]) < 22) stop(`Node 22 or newer is needed, this is ${process.versions.node}. Get it from https://nodejs.org`);
const memory = Number(read(["docker", "info", "--format", "{{.MemTotal}}"]) ?? "0");
if (!memory)
  stop("Docker is not running. Install Docker Desktop (https://www.docker.com/products/docker-desktop), open it, wait until it says it is running, then run this again.");

if (memory < 3.5e9) console.warn(`Careful: Docker has only ${(memory / 1e9).toFixed(1)} GB of memory. If pages fail or time out, give it 4 GB or more (Docker Desktop > Settings > Resources).`);

// Use what is installed; otherwise fetch the right version for this run, without installing it for the whole computer.
const { packageManager } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const pnpm = read(["pnpm", "--version"]) ? ["pnpm"] : ["npx", "--yes", packageManager];
const supabase = read(["supabase", "--version"])?.startsWith("2.") ? ["supabase"] : ["npx", "--yes", `supabase@${SUPABASE}`];

say("Installing packages");
must([...pnpm, "install", "--frozen-lockfile"], "Installing packages failed. The reason is above.");

say("Starting the local database (the first time downloads a few GB and can take a while)");
mkdirSync(join(root, "supabase/.temp"), { recursive: true });
copyFileSync(join(root, "supabase/postgres-version"), join(root, "supabase/.temp/postgres-version"));
must([...supabase, "start", "--exclude", EXTRAS], "The local database did not start. Port already in use: another copy of this project may be running. Container unhealthy: Docker may be short of memory; give it 4 GB or more (Docker Desktop > Settings > Resources), then run this again.");
if (args.includes("--reset")) must([...supabase, "db", "reset", "--local"], "Resetting the local database failed. The reason is above.");
else must([...supabase, "migration", "up", "--local"], "The local database could not be brought up to date. If nothing in it matters to you, run this again with --reset: it wipes the LOCAL database back to the demo data.");

const env = Object.fromEntries((read([...supabase, "status", "-o", "env"]) ?? "").split(/\r?\n/).flatMap((line) => {
  const m = /^([A-Z_]+)="?(.*?)"?$/.exec(line);
  return m ? [[m[1], m[2]]] : [];
}));
if (!env.API_URL || !env.PUBLISHABLE_KEY || !env.SECRET_KEY) stop("Could not read the local database's address and keys from `supabase status`.");

const envFile = join(root, "apps/web/.env.local");
if (existsSync(envFile)) {
  say("Keeping apps/web/.env.local as it is");
  if (!readFileSync(envFile, "utf8").includes(`NEXT_PUBLIC_SUPABASE_URL=${env.API_URL}`))
    console.warn(`  Careful: it does not point at the local database (${env.API_URL}).`);
} else {
  const values = { NEXT_PUBLIC_SUPABASE_URL: env.API_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: env.PUBLISHABLE_KEY, SUPABASE_SECRET_KEY: env.SECRET_KEY };
  let text = readFileSync(join(root, "apps/web/.env.example"), "utf8");
  for (const [name, value] of Object.entries(values)) text = text.replace(new RegExp(`^${name}=.*$`, "m"), () => `${name}=${value}`);
  writeFileSync(envFile, text, { mode: 0o600 });
  say("Wrote apps/web/.env.local with this computer's own keys (git ignores it)");
}

const free = (port) => new Promise((resolve) => {
  const server = createServer().once("error", () => resolve(false)).once("listening", () => server.close(() => resolve(true)));
  server.listen(port);
});
let port = 3000;
while (!(await free(port))) if (++port > 3020) stop("No free port between 3000 and 3020.");
const site = `http://localhost:${port}`;

const guide = `
  Open            ${site}/login
  Sign in with    owner@demo.local (the shop's owner). The password is on the first line of supabase/seed.sql
  Then look at    ${site}/t/${SHOP}                       overview
                  ${site}/t/${SHOP}/b/${BRANCH}/floor     floor plan
  More screens and accounts: docs/start-here.md`;

if (args.includes("--setup-only")) {
  say("Ready. Start the site with: pnpm dev");
  process.exit(0);
}
say(`Starting the site. Leave this window open; Ctrl+C stops it.\n${guide}\n`);
const web = spawn(pnpm[0], [...pnpm.slice(1), "--filter", "@rm/web", "dev", "--port", String(port)], {
  cwd: root, stdio: "inherit", shell: windows,
  env: port === 3000 ? process.env : { ...process.env, NEXT_PUBLIC_SITE_URL: site },
});
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => web.kill(signal));
web.on("exit", (code) => process.exit(code ?? 0));
