// Run from the project root with Node.js. Secrets stay out of the build context.
import { createECDH, randomBytes } from "node:crypto";
import {
  appendFileSync,
  existsSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const [action = "start"] = process.argv.slice(2);
const project = "taskflow-live";
const file = ".env.live";
const root = fileURLToPath(new URL(".", import.meta.url));
const bundled = join(
  process.env.LOCALAPPDATA || "",
  "Programs/DockerDesktop/resources/bin/docker.exe",
);
const docker =
  process.platform === "win32" && existsSync(bundled) ? bundled : "docker";
const secret = () => randomBytes(40).toString("hex");

function compose(args, sql) {
  const result = spawnSync(
    docker,
    [
      "compose",
      "-f",
      "compose.live.yaml",
      "-p",
      project,
      "--env-file",
      file,
      ...args,
    ],
    {
      cwd: root,
      encoding: "utf8",
      stdio: sql ? ["pipe", "pipe", "inherit"] : "inherit",
      input: sql,
    },
  );
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
  return result.stdout?.trim();
}

if (action === "start") {
  if (!existsSync(join(root, file))) {
    writeFileSync(
      join(root, file),
      `LIVE_AUTH_SECRET=${secret()}\nLIVE_DB_PASSWORD=${secret()}\nLIVE_PORT=3100\n`,
      { flag: "wx", mode: 0o600 },
    );
  }
  // VAPID keys belong to this deployment and must survive rebuilds.
  const config = readFileSync(join(root, file), "utf8");
  if (
    !/^VAPID_(PUBLIC|PRIVATE)_KEY=/m.test(config) &&
    !process.env.VAPID_PRIVATE_KEY &&
    !process.env.VAPID_PUBLIC_KEY
  ) {
    const pair = createECDH("prime256v1");
    pair.generateKeys();
    appendFileSync(
      join(root, file),
      "\nVAPID_PUBLIC_KEY=" +
        pair.getPublicKey().toString("base64url") +
        "\nVAPID_PRIVATE_KEY=" +
        pair.getPrivateKey().toString("base64url") +
        "\n",
    );
  }
  compose(["up", "-d", "--build", "--wait"]);
  compose(["ps"]);
} else if (action === "apply-mail") {
  // Apply .env.live to the API alone, preserving the database and other services.
  for (const name of ["RESEND_API_KEY", "MAIL_FROM", "RESEND_TEST_RECIPIENT"]) delete process.env[name];
  compose(["up", "-d", "--wait", "--no-deps", "--no-build", "api"]);
} else {
  console.error("Usage: node taskflow-live.mjs start | apply-mail");
  process.exit(1);
}
