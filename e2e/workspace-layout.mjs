// Only run against an isolated Live QA database with test email disabled.
import { chromium, firefox, webkit } from "@playwright/test";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";

const origin="http://localhost:3120";
const sizes=[[320,568],[375,667],[390,844],[412,915],[430,932],[768,1024],[1024,768],[1280,720],[1440,900],[1920,1080],[844,390]];
const pages=["/","/personal","/journal","/team-logbook","/profile","/members","/inbox","/support","/board","/backlog","/auth","/docs"];
const report="reports/live-ui";
mkdirSync(report,{recursive:true});
const results=[],errors=[];
const only = process.argv.find(arg => arg.startsWith("--engine="))?.slice(9);
const engines = [chromium, firefox, webkit].filter(engine => !only || only === engine.name());
assert(engines.length, "Unknown browser engine");
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function run(engine) {
  const name=engine.name();
  const browser=await engine.launch(name==="chromium"?{channel:"chrome"}:{});
  try {
    const context=await browser.newContext({baseURL:origin, reducedMotion:"reduce"});
    let page=await context.newPage();
    context.setDefaultTimeout(15000);
    context.on("weberror",e=>errors.push([name,e.error().message.slice(0,110)]));
    async function post(path,data){
      const res=await page.request.post("/api/v1/"+path,{data,headers:{origin}});
      assert(res.ok(),path+" "+res.status());
      return (await res.json()).data;
    }
    await post("auth/sign-up/email",{name:"QA Layout",email:randomUUID()+"@example.invalid",password:randomUUID()});
    await post("workspaces",{name:"Test Studio"});
    await page.route("**/api/v1/me/tasks",r=>r.fulfill({status:503,json:{error:{code:"SERVICE_UNAVAILABLE",message:"SERVICE_UNAVAILABLE"}}}));
    await page.goto("/personal");
    await page.getByText("Service temporarily unavailable",{exact:true}).waitFor();
    for(const [width,height] of sizes){
      await page.setViewportSize({width,height});
      await delay(80);
      const offset=await page.evaluate(()=>{
        const r=document.querySelector(".status-card").getBoundingClientRect();
        const m=document.querySelector("main").getBoundingClientRect();
        const y=document.querySelector(".tf-bar").getBoundingClientRect().bottom;
        return Math.max(Math.abs(r.x+r.width/2-m.x-m.width/2),Math.abs(r.y+r.height/2-(innerHeight+y)/2));
      });
      if(offset>2)errors.push([name,"card",width,offset]);
    }
    await page.unroute("**/api/v1/me/tasks");
    await page.getByRole("button",{name:"Try again"}).click();
    await page.getByRole("button",{name:"New task"}).waitFor();
    for(const path of process.argv.includes("--cards-only") ? [] : pages){
      for(const theme of ["dark","light"]){
        // Use the site's own persisted preference. Start each resize sweep on a
        // fresh page, without injecting scripts into third-party or blank frames.
        await page.evaluate(value => localStorage.setItem("taskflow_theme", value), theme);
        await page.close();
        page=await context.newPage();
        console.log(name,path,theme);
        await page.goto(path,{waitUntil:"domcontentloaded"});
        await page.locator("main h1").first().waitFor();
        await page.locator(".tf-loading").first().waitFor({state:"hidden"});
        await page.evaluate(()=>document.fonts.ready);
        await page.locator('html[data-theme="'+theme+'"]').waitFor();
        for(const [width,height] of sizes){
          await page.setViewportSize({width,height});
          await delay(80);
          const metrics=await page.evaluate(()=>{
            const root=document.documentElement;
            const clip=[...document.querySelectorAll("button,a,label,h1,h2,h3,.tf-pill,th,td")].filter(el=>{
              const css=getComputedStyle(el);
              return el.clientWidth>0 && (el.scrollWidth>el.clientWidth+2 && ["hidden","clip"].includes(css.overflowX) || el.scrollHeight>el.clientHeight+2 && ["hidden","clip"].includes(css.overflowY));
            }).map(el=>el.className);
            return {overflow:Math.max(0,root.scrollWidth-root.clientWidth),clip,failed:!!document.querySelector(".status-card")};
          });
          results.push({name,path,theme,width,height,...metrics});
          if(metrics.overflow||metrics.clip.length||metrics.failed)errors.push(results.at(-1));
        }
      }
    }
    console.log(name,results.filter(r=>r.name===name).length,"measurements");
  } finally {await browser.close();}
}
for(const engine of engines){
  try {await run(engine);} catch(e){errors.push([engine.name(),e.message.slice(0,280)]);}
}
writeFileSync(report+"/workspace-layout"+(only?"-"+only:"")+".json",JSON.stringify({results,errors},null,2));
console.log(errors.length, "issues",JSON.stringify(errors.slice(0,5)));
assert.equal(errors.length,0);
