import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, rmSync } from "node:fs";

const env = process.env;
const production = env.CONTEXT === "production" && env.BRANCH === "main";
const embedded = production && env.TASKFLOW_NETLIFY_API === "true" &&
  env.TASKFLOW_PUBLIC_ONLY !== "true";
const files = ["taskflow-api.mjs", "taskflow-reminders.mjs"];
const output = "apps/api/dist/functions/";
mkdirSync(output, { recursive: true });
for (const file of files) rmSync(output + file, { force: true });

function run(workspace, task, overrides = {}) {
  execFileSync("npm", ["run", task, "--workspace", "@taskflow/" + workspace], {
    stdio: "inherit", env: { ...env, ...overrides },
  });
}

if (!production) {
  env.TASKFLOW_PUBLIC_ONLY = "true";
  delete env.TASKFLOW_API_INTERNAL;
}
if (embedded) {
  if (env.TASKFLOW_API_INTERNAL) throw Error("Remove TASKFLOW_API_INTERNAL for local Netlify Functions.");
  for (const key of ["DATABASE_URL", "REDIS_URL", "BETTER_AUTH_SECRET", "BETTER_AUTH_URL"]) {
    if (!env[key]) throw Error("Missing Netlify setting: " + key);
  }
  if (!env.URL?.startsWith("https://") || env.BETTER_AUTH_URL !== env.URL) {
    throw Error("BETTER_AUTH_URL must match the primary Netlify HTTPS URL without a trailing slash.");
  }
  env.NEXT_PUBLIC_API_MODE = "live";
  env.NEXT_PUBLIC_API_BASE_URL = "/api/v1";
  env.NEXT_PUBLIC_DEMO_MODE = "false";
  run("api", "prisma:generate");
  run("api", "build");
}
run("web", "build");
if (embedded) {
  // Use the direct Neon connection for migrations if runtime uses pooling.
  run("api", "prisma:migrate:deploy", { DATABASE_URL: env.DIRECT_URL || env.DATABASE_URL });
  for (const file of files) copyFileSync("apps/api/netlify/functions/" + file, output + file);
}
