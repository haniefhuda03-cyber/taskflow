// Run from the repo root: node e2e/check-seo.mjs <local origin> <canonical origin> [live]
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const [local, canonical, mode = "public"] = process.argv.slice(2);
const root = new URL(local);
assert.ok(["localhost", "127.0.0.1"].includes(root.hostname));
const base = new URL(canonical).origin;
const appPaths = readdirSync("apps/web/src/app", {recursive: true})
  .map(name => name.replaceAll("\\", "/"))
  .filter(name => /(^|\/)page\.tsx$/.test(name) && name !== "guides/[topic]/page.tsx")
  .map(name => "/" + name.replace(/\/?page\.tsx$/, "")).sort();
const paths = appPaths.map(path => mode === "live" && path !== "/" ? "/guides" + path : path).sort();
const read = async path => {
  const response = await fetch(new URL(path, root));
  assert.equal(response.status, 200, path);
  return response;
};
const map = await (await read("/sitemap.xml")).text();
assert.deepEqual([...map.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]).sort(),paths.map(path => base + path));
const robots = await (await read("/robots.txt")).text();
for (const bot of ["Googlebot", "bingbot", "PerplexityBot", "*"]) assert.ok(robots.includes("User-Agent: " + bot));
assert.ok(robots.includes("Sitemap: " + base + "/sitemap.xml"));
assert.ok(robots.includes("Allow: /") && robots.includes("Disallow: /api/"));
const llms = await (await read("/llms.txt")).text();
const manifest = await (await read("/site.webmanifest")).json();
assert.equal(manifest.name, "TaskFlow");
for (const icon of [...manifest.icons, {src:"/apple-touch-icon.png",sizes:"180x180"}, {src:"/favicon.png",sizes:"96x96"}]) {
  const response = await read(icon.src);
  const png = Buffer.from(await response.arrayBuffer());
  assert.equal(png.subarray(1,4).toString(), "PNG");
  assert.equal(png.readUInt32BE(16) + "x" + png.readUInt32BE(20), icon.sizes);
}
assert.match((await read("/team-at-work.jpg")).headers.get("content-type"), /image\/jpeg/);
const browser = await chromium.launch({channel:"chrome", headless:true});
try {
  const page = await browser.newPage({javaScriptEnabled:false, viewport:{width:375,height:850}});
  const titles = new Set();
  for (const path of paths) {
    const url = base + path;
    assert.ok(llms.includes("(" + url + ")"),path);
    const response = await page.goto(new URL(path,root).href);
    assert.equal(response.status(),200);
    const title = await page.title();
    assert.ok(title.length > 0 && title.length < 60 && !titles.has(title),title);
    titles.add(title);
    const head = page.locator("head");
    const meta = name => head.locator('meta[name="' + name + '" i], meta[property="' + name + '"]').getAttribute("content",{timeout:3000});
    const link = rel => head.locator('link[rel="' + rel + '"]').getAttribute("href",{timeout:3000});
    assert.equal(await page.locator("html").getAttribute("lang"),"en");
    assert.match(await meta("viewport"),/width=device-width/);
    assert.equal(new URL(await link("canonical")).href,url);
    assert.equal(await link("sitemap"),base + "/sitemap.xml");
    assert.equal(await link("manifest"),"/site.webmanifest");
    assert.equal(await link("icon"),"/favicon.png");
    assert.equal(await link("apple-touch-icon"),"/apple-touch-icon.png");
    assert.equal(new URL(await meta("og:url")).href,url);
    assert.equal(await meta("og:type"),"website");
    assert.equal(await meta("twitter:card"),"summary_large_image");
    for(const field of ["author","description"]) assert.ok(await meta(field));
    for(const platform of ["og","twitter"]){
      assert.equal(await meta(platform+":image"),base + "/team-at-work.jpg");
      assert.ok(await meta(platform+":image:alt"));
      assert.equal(await meta(platform+":title"),title);
      assert.equal(await meta(platform+":description"),await meta("description"));
    }
    for (const bot of ["robots","googlebot","bingbot","PerplexityBot"]) assert.match(await meta(bot),/^index, follow/);
    assert.equal(await page.locator("h1").count(),1);
    assert.equal(await page.locator("main").count(),1);
    const verification = head.locator('meta[name="google-site-verification"]');
    if (path === "/" && base === "https://taskflow-id.netlify.app") {
      assert.equal(await verification.count(),1);
      assert.equal(await meta("google-site-verification"),"cXs_QFBTvKQjOBf6Oar16-fZKHJMKHyY-PCUAFdYgnY");
    } else {
      assert.equal(await verification.count(),0);
    }
    if (mode === "live" && path === "/") {
      assert.equal(await page.locator("#guide, .guide-discover").count(),0);
      assert.match(await page.locator("noscript").first().textContent(),/enable JavaScript/);
      assert.match(await page.locator("main").textContent(),/Scrum board/);
      assert.equal(await page.locator('nav a[href^="/guides/"]').count(),3);
    } else {
      for(const tag of ["header","nav","footer","h2"]) assert.ok(await page.locator(tag).count());
      const links = await page.locator("#features a").evaluateAll(nodes=>nodes.map(a=>new URL(a.href).pathname).sort());
      assert.deepEqual(links, paths);
    }
    assert.equal(await page.locator("img:not([alt]),img[alt='']").count(),0);
    const schema = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
    assert.equal(schema["@graph"][1]["@type"],"WebApplication");
    assert.equal(schema["@graph"][1].url,base+"/");
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth > innerWidth),false,path);
    console.log("PASS",path,title);
  }
  if (mode === "live") {
    for (const path of appPaths.filter(p=>p!=="/")) {
      assert.equal((await page.goto(new URL(path,root).href)).status(),200);
      for (const bot of ["robots","googlebot","bingbot","PerplexityBot"]) {
        assert.equal(await page.locator('meta[name="'+bot+'" i]').getAttribute("content"),"noindex, nofollow",path);
      }
      assert.ok(!llms.includes("(" + base + path + ")"));
    }
    assert.equal((await page.goto(new URL("/guides/unknown",root).href)).status(),404);
    console.log("PASS private routes excluded from indexing and invalid guide returns 404");
  }
  const interactive = await browser.newPage({viewport:{width:1440,height:900}});
  const errors = [], api = [];
  interactive.on("pageerror",e=>errors.push(e.message));
  interactive.on("request",r=>{if(new URL(r.url()).pathname.startsWith("/api/"))api.push(r.method())});
  if (mode === "live") {
    await interactive.goto(new URL("/guides/board",root).href,{waitUntil:"networkidle"});
    await interactive.locator("#features a[href='/guides/journal']").click();
    await interactive.getByRole("heading",{name:"Keep a private daily logbook",exact:true}).waitFor({timeout:10000});
    assert.deepEqual(api,[]);
    await interactive.getByRole("link",{name:"TaskFlow home"}).click();
    await interactive.waitForURL(root.href);
  } else {
    await interactive.goto(root.href,{waitUntil:"networkidle"});
  }
  if(mode === "live"){
    await interactive.locator("#sign-in form").first().waitFor({timeout:10000});
    const checkForm = async () => {
      await interactive.locator("#sign-in form").waitFor();
      assert.equal(await interactive.locator("#guide, .guide-discover, #features, a[href='#guide']").count(),0);
      assert.equal(await interactive.locator("header").count(),1);
      assert.equal(await interactive.locator("footer").count(),1);
      assert.equal(await interactive.evaluate(() =>
        document.documentElement.scrollHeight <= Math.ceil(Math.max(innerHeight, document.querySelector("#sign-in").getBoundingClientRect().bottom + scrollY)) + 1
      ),true);
    };
    const click = name => interactive.getByRole("button",{name,exact:true}).click();
    for(const width of [1440, 375]) {
      await interactive.setViewportSize({width,height:850});
      await checkForm();
      assert.equal(await interactive.evaluate(()=>document.documentElement.scrollWidth > innerWidth),false);
      if (process.env.SEO_SCREENSHOTS) await interactive.screenshot({path:"reports/live-ui/seo-live"+(width===375?"-mobile":"")+".png",fullPage:true});
      await click("Create account");
      await checkForm();
      await click("Sign in");
      await click("Forgot password?");
      await checkForm();
      await click("Back to sign in");
      await interactive.goto(new URL("/?token=layout-test",root).href);
      await interactive.getByRole("button",{name:"Save new password"}).waitFor();
      await checkForm();
      await click("Back to sign in");
    }
  } else {
    assert.equal(await interactive.locator("form").count(),0);
    await interactive.locator("#guide-heading").waitFor();
    if (process.env.SEO_SCREENSHOTS) await interactive.screenshot({path:"reports/live-ui/seo-public.png",fullPage:true});
    await interactive.setViewportSize({width:375,height:850});
    await interactive.locator("#features a[href='/board#guide']").click();
    await interactive.waitForURL("**/board#guide");
    await interactive.getByText("Plan and track a team sprint",{exact:true}).waitFor({timeout:10000});
    if (process.env.SEO_SCREENSHOTS) await interactive.screenshot({path:"reports/live-ui/seo-public-mobile.png",fullPage:true});
    assert.deepEqual(api,[]);
  }
  assert.deepEqual(errors,[]);
  const missing = await page.goto(new URL("/does-not-exist",root).href);
  assert.equal(missing.status(),404);
  assert.ok((await page.locator('meta[name="robots"]').allTextContents()).length);
  assert.ok(await page.locator('meta[name="robots"][content*="noindex"]').count());
  console.log(mode, paths.length,"pages, no-JS metadata, social preview, icons, sitemap, robots, llms, hydration, navigation and 404 passed.");
} finally {
  await browser.close();
}
