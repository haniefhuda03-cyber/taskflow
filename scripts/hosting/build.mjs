// Dependency-free build for the public-only distribution.
import { cpSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

const production = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const raw = process.env.TASKFLOW_SITE_URL ||
  (production && "https://" + production) ||
  (process.env.NETLIFY === "true" && process.env.URL);
if (!raw) throw Error("Enable hosting system variables or set TASKFLOW_SITE_URL.");
const url = new URL(raw);
if (url.protocol !== "https:" || url.username || url.password ||
    url.pathname !== "/" || url.hash || url.search) {
  throw Error("Expected an HTTPS production origin.");
}
const preview = (process.env.VERCEL === "1" && process.env.VERCEL_ENV !== "production") ||
  (process.env.NETLIFY === "true" && process.env.CONTEXT !== "production");
cpSync("site", "dist", {recursive:true});
for (const name of readdirSync("dist")) {
  if (!/\.(html|txt|xml)$/.test(name)) continue;
  const file = "dist/" + name;
  let text = readFileSync(file, "utf8").replaceAll("__TASKFLOW_ORIGIN__", url.origin);
  if (preview && name.endsWith(".html")) {
    text = text.replace(/content="index, follow[^"]*"/g, 'content="noindex, nofollow"');
  }
  writeFileSync(file,text);
}
console.log("TaskFlow public site built for",url.origin, preview ? "(preview)" : "(production)");
