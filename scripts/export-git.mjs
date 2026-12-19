// Copy committed main history to a new local bare repository for a SHA-256 remote.
// No working-tree files, other refs, tags, network calls or pushes are included.
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const git = (cwd, args, input) =>
  execFileSync("git", args, { cwd, input, maxBuffer: 256 * 1024 * 1024 });
const source = (...args) => git(root, args).toString().trim();
if (source("rev-parse", "--show-object-format") !== "sha1")
  throw Error("Only use this export for an existing SHA-1 working copy.");
if (source("rev-parse", "--is-shallow-repository") !== "false")
  throw Error("Full history is required.");
if (source("log", "--format=%G?", "main").split(/\s+/).some(s => s !== "N"))
  throw Error("Review signed commits before exporting to another object format.");
const exportArgs = ["fast-export", "--reencode=no", "refs/heads/main"];
const data = git(root, exportArgs);
const dest = mkdtempSync(join(root, ".env.git-export-"));
git(dest, ["init", "--bare", "--quiet", "--object-format=sha256", "-b", "main"]);
git(dest, ["fast-import", "--quiet"], data);
git(dest, ["fsck", "--strict", "--no-progress"]);
if (!data.equals(git(dest, exportArgs))) throw Error("History export mismatch. Do not push.");
console.log("Verified main history and file contents:", source("rev-list","--count","main"), "commits.");
console.log("Source", source("rev-parse","main"));
console.log("Export", git(dest,["rev-parse","main"]).toString().trim());
console.log("Directory", relative(root,dest));
