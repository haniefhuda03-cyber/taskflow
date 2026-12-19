// Package a verified public-only Next.js build without shipping framework scripts or server code.
import { chromium } from "@playwright/test";
import { copyFileSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import assert from "node:assert/strict";

const local = new URL(process.argv[2]);
assert.ok(["127.0.0.1","localhost"].includes(local.hostname));
const base = resolve("reports/public-release");
assert.ok(!existsSync(base),"Choose a clean release directory before packaging.");
const output = join(base,"site");
mkdirSync(output,{recursive:true});
const read = async path => {
  const r = await fetch(new URL(path,local));
  assert.ok(r.ok,path);
  return r.text();
};
const sitemap = await read("/sitemap.xml");
const addresses = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>new URL(m[1]));
const origin = addresses[0].origin;
const template = text => text.replaceAll(origin,"__TASKFLOW_ORIGIN__");
const styles = new Set();
const browser = await chromium.launch({channel:"chrome",headless:true});
try {
  const page = await browser.newPage({javaScriptEnabled:false});
  for (const url of [...addresses, new URL("/_not-found-page",origin)]) {
    const missing = url.pathname === "/_not-found-page";
    assert.equal(url.origin, origin);
    assert.match(url.pathname,/^\/[a-z_-]*$/);
    const response = await page.goto(new URL(url.pathname, local).href);
    assert.equal(response.status(),missing ? 404 : 200);
    if (!missing) {
      assert.equal(await page.locator(".guide > main").count(),1);
      assert.equal(await page.locator("form,.boot-screen").count(),0);
    }
    const result = await page.evaluate(()=>{
      document.querySelectorAll('script:not([type="application/ld+json"]),link[as="script"],link[rel="modulepreload"]').forEach(n=>n.remove());
      document.querySelectorAll('link[rel="stylesheet"]').forEach((n,i)=>{
        n.dataset.source = n.getAttribute("href");
        n.href = "/styles-"+i+".css";
      });
      const links = Array.from(document.querySelectorAll("link[data-source]")).map(n=>{
        const pair=[n.dataset.source,n.getAttribute("href")];
        n.removeAttribute("data-source");
        return pair;
      });
      return { links, html: "<!doctype html>\n"+document.documentElement.outerHTML };
    });
    assert.ok(!result.html.includes("/_next/"));
    for (const [src,dest] of result.links) {
      assert.ok(src.startsWith("/_next/static/"));
      if(!styles.has(src)){
        assert.equal(styles.size, Number(dest.match(/\d+/)[0]));
        writeFileSync(join(output,dest),await read(src));
        styles.add(src);
      }
    }
    const file = missing ? "404" : url.pathname.slice(1) || "index";
    writeFileSync(join(output,file+".html"),template(result.html));
  }
} finally { await browser.close(); }
for (const name of ["sitemap.xml","robots.txt","llms.txt"]) {
  writeFileSync(join(output,name),template(await read("/"+name)));
}
for (const asset of [
  "icon.svg","team-at-work.jpg","favicon.png","apple-touch-icon.png",
  "taskflow-192.png","taskflow-512.png","site.webmanifest",
  "fonts/inter-latin.woff2","fonts/inter-LICENSE.txt",
  ...["jetbrains-mono"].flatMap(font=>["LICENSE.txt","400.woff2","500.woff2","600.woff2","700.woff2"].map(s=>"fonts/"+font+"-"+s))
]) {
  const target=join(output,asset);
  mkdirSync(dirname(target),{recursive:true});
  copyFileSync(join("apps/web/public",asset),target);
}
copyFileSync("scripts/hosting/build.mjs",join(base,"build.mjs"));
writeFileSync(join(base,"vercel.json"), JSON.stringify({
  buildCommand:"node build.mjs", outputDirectory:"dist", cleanUrls:true,
  headers:[{source:"/(.*)",headers:[
    {key:"X-Content-Type-Options",value:"nosniff"},
    {key:"Referrer-Policy",value:"strict-origin-when-cross-origin"},
    {key:"Content-Security-Policy",value:"default-src 'self'; script-src 'none'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"}
  ]}]
},null,2));
writeFileSync(join(base,"netlify.toml"), `[build]
  command = "node build.mjs"
  publish = "dist"

[[headers]]
  for = "/*"
  [headers.values]
    X-Content-Type-Options = "nosniff"
    Referrer-Policy = "strict-origin-when-cross-origin"
    Content-Security-Policy = "default-src 'self'; script-src 'none'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
`);
console.log("Packaged",addresses.length,"public pages and a 404 page in",base);
