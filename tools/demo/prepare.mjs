#!/usr/bin/env node
// Prepares a hosted demo: the demo shop with passwords nobody else knows, and the timers.
//   node tools/demo/prepare.mjs https://<demo address>
// Writes to .demo/ (never committed). Nothing is sent anywhere; docs/operations/demo.md says what to do with the files.
import { randomBytes, randomInt } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const out = join(root, ".demo");
const site = process.argv[2]?.replace(/\/$/, "");
if (!site || !/^https:\/\/[a-z0-9.-]+$/.test(site)) {
  console.error("Give the demo's address: node tools/demo/prepare.mjs https://my-demo.vercel.app");
  process.exit(1);
}
if (existsSync(join(out, "seed.sql"))) {
  console.error(".demo/ is there already. Its passwords may be in use: move it away first to make new ones.");
  process.exit(1);
}

const password = () => randomBytes(15).toString("base64url");
let pin;
do pin = String(randomInt(0, 1_000_000)).padStart(6, "0");
while (/^(\d)\1+$/.test(pin) || "0123456789 9876543210".includes(pin));
const secret = { shop: password(), team: password(), admin: password(), cron: randomBytes(32).toString("base64url") };

// The seed hashes one password for everyone, then one PIN. Both are replaced, and it must stay exactly so.
let seed = readFileSync(join(root, "supabase/seed.sql"), "utf8");
const hashed = [...seed.matchAll(/extensions\.crypt\('([^']+)'/g)];
if (hashed.length !== 2 || !/^\d{6}$/.test(hashed[1][1])) throw new Error("supabase/seed.sql changed: check which passwords it sets, then update this script");
seed = seed.replaceAll(hashed[0][1], secret.shop).replaceAll(hashed[1][1], pin);
const activity = /-- seed: activity begin[\s\S]*-- seed: activity end\n/;
if (!activity.test(seed)) throw new Error("supabase/seed.sql changed: its activity section is not marked any more");
const read = (name) => readFileSync(join(root, "tools/demo", name), "utf8");
const day = read("day.sql");
seed = seed.replace(activity, "") + `
${read("shop.sql")}
-- The platform's own people do not share the shop's password.
update auth.users set encrypted_password = extensions.crypt('${secret.admin}', extensions.gen_salt('bf')) where email = 'admin@demo.local';
update auth.users set encrypted_password = extensions.crypt('${secret.team}', extensions.gen_salt('bf')) where email in ('setup@demo.local', 'partner@demo.local');

${day}`;

// Free of charge inside the database, instead of a scheduler at the host.
const timers = { webhooks: "* * * * *", "line-reports": "*/5 * * * *", "line-menus": "10 20 * * *", "subscription-renewals": "20 20 * * *" };
const jobs = `-- Calls the app's timed jobs from the database. Run once in the SQL editor; again after changing the address or the secret.
create extension if not exists pg_cron;
create extension if not exists pg_net;
delete from vault.secrets where name = 'demo_cron_secret';
select vault.create_secret('${secret.cron}', 'demo_cron_secret');
${Object.entries(timers).map(([name, when]) => `select cron.schedule('demo-${name}', '${when}', $$
  select net.http_get('${site}/api/v1/jobs/${name}', headers => jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'demo_cron_secret')), timeout_milliseconds => 60000)
$$);`).join("\n")}
select cron.schedule('demo-tidy', '0 21 * * *', $$ delete from cron.job_run_details where end_time < now() - interval '3 days' $$);
`;

mkdirSync(out, { recursive: true, mode: 0o700 });
const write = (name, text) => writeFileSync(join(out, name), text, { mode: 0o600 });
write("seed.sql", seed);
write("day.sql", day);
write("jobs.sql", jobs);
write("vercel.env", `NEXT_PUBLIC_SITE_URL=${site}\nCRON_SECRET=${secret.cron}\n`);
write("accounts.txt", `${site}

Shop (owner@, manager@, cashier@, shabu@demo.local)   ${secret.shop}
Setup team and partner (setup@, partner@demo.local)   ${secret.team}
Platform admin (admin@demo.local)                     ${secret.admin}
Staff PIN                                             ${pin}
`);
console.log("Wrote .demo/seed.sql, day.sql, jobs.sql, vercel.env and accounts.txt. Keep them on this computer; delete them after the demo.");
