import { chromium, firefox, webkit } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";

const origin = "http://localhost:3120";
const sizes = [[320,568],[375,667],[390,844],[412,915],[430,932],[768,1024],[1024,768],[1280,720],[1440,900],[1920,1080],[844,390]];
const dir = "reports/live-ui";
mkdirSync(dir,{recursive:true});
const checks = [];
async function run(engine) {
  const name = engine.name();
  const browser = await engine.launch(name==="chromium" ? {channel:"chrome"} : {});
  try {
    const page = await browser.newPage({baseURL:origin, reducedMotion:"reduce"});
    page.setDefaultTimeout(12500);
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    const button = text => page.getByRole("button",{name:text,exact:true});
    async function measure(state) {
      for (const [width,height] of sizes) {
        await page.setViewportSize({width,height});
        await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});
        const metrics = await page.evaluate(()=>{
          const root=document.documentElement;
          const inputs=[...document.querySelectorAll(".login-field input")];
          const card=document.querySelector(".status-card")?.getBoundingClientRect();
          const issues=[];
          if (root.scrollWidth>root.clientWidth+1) issues.push("page overflow");
          for (const input of inputs) {
            const wrap=input.parentElement;
            const rect=wrap.getBoundingClientRect(), css=getComputedStyle(input);
            if (parseFloat(css.borderLeftWidth)||parseFloat(css.borderTopWidth)||parseFloat(getComputedStyle(wrap).borderLeftWidth)!==1) issues.push("double border");
            if (rect.width>innerWidth||rect.left<0||rect.right>innerWidth+1||rect.height<46) issues.push("field size");
            for (const child of wrap.children) {
              const r=child.getBoundingClientRect();
              if (Math.abs((r.top+r.bottom-rect.top-rect.bottom)/2)>1.1) issues.push("misaligned "+child.tagName);
            }
          }
          if (card && (card.width>400 || Math.abs(card.x+card.width/2-innerWidth/2)>1 || Math.abs(card.y+card.height/2-innerHeight/2)>1)) issues.push("card position");
          if (getComputedStyle(root).scrollbarWidth==="none" && root.scrollHeight>innerHeight) {
            scrollTo(0,root.scrollHeight);
            if (!scrollY) issues.push("cannot scroll");
            scrollTo(0,0);
          }
          return {fields:inputs.length,card:card?.width,theme:root.dataset.theme,issues};
        });
        checks.push({name,state,width,height,...metrics});
        assert.deepEqual(metrics.issues,[],JSON.stringify(checks.at(-1)));
        assert(state==="offline"?metrics.card:metrics.fields);
        if (name==="chromium" && [375,768,1440].includes(width)) await page.screenshot({path:dir+"/auth-"+state+"-"+width+".png",fullPage:true,animations:"disabled"});
      }
    }
    await page.route("**/api/v1/auth/get-session",r=>r.abort("failed"));
    await page.goto("/");
    await page.getByText("Unable to connect").waitFor();
    await measure("offline");
    await page.unroute("**/api/v1/auth/get-session");
    await button("Try again").click();
    await button("Sign in").waitFor();
    await measure("login");
    await page.locator("[name=password]").fill("test-only");
    await button("Show password").click();
    assert.equal(await page.locator("[name=password]").getAttribute("type"),"text");
    await button("Hide password").click();
    await page.getByRole("button",{name:/Switch to .* theme/}).click();
    await measure("alternate");
    await button("Create account").click();
    for(const role of ["Owner","Member","Viewer","Personal"]){
      await page.getByRole("combobox").click();
      await page.getByRole("option",{name:new RegExp("^"+role)}).click();
      await measure("signup-"+role);
    }
    await button("Sign in").click();
    await button("Forgot password?").click();
    await button("Send reset link").waitFor();
    await measure("forgot");
    await button("Back to sign in").click();
    await page.goto("/?token=layout-test");
    await button("Save new password").waitFor();
    await measure("reset");
    await button("Show password").click();
    await button("Back to sign in").click();
    assert.equal(await page.locator("[name=password]").getAttribute("type"),"password");
    await page.goto("/missing-qa-page");
    await page.getByRole("heading",{name:"Page not found"}).waitFor();
    assert.deepEqual(errors,[]);
    console.log("PASS",name,checks.filter(c=>c.name===name).length);
  } finally {await browser.close();}
}
for (const engine of [chromium,firefox,webkit]) {
  try {await run(engine);} catch (e) { console.error(engine.name(),e.message.slice(0,490));process.exitCode=1; }
}
writeFileSync(dir+"/auth-layout.json", JSON.stringify(checks,null,2));
