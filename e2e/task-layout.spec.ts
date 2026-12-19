import { test, expect, type Locator } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const origin = "http://localhost:3120";
test.use({ channel: "chrome", baseURL: origin, viewport: { width: 1440, height: 920 } });
test("Dropdown alignment, long text, activity markers, confirmation and attachment layout", async ({page}) => {
  test.setTimeout(180000);
  const issues: string[] = [];
  const measurements: {route:string; width:number; left:number; right:number}[] = [];
  page.on("pageerror", e=>issues.push(e.message));
  const post = async (path:string, data:object) => {
    const res=await page.request.post("/api/v1/"+path,{data,headers:{origin}});
    expect(res.ok(),path+" "+res.status()).toBeTruthy();
    return (await res.json()).data;
  };
  const shot = (name:string) => page.screenshot({path:"reports/live-ui/panel-"+name+".png",animations:"disabled"});
  const button = (name:string) => page.getByRole("button",{name,exact:true});
  const resize = async(width:number)=>{
    await page.setViewportSize({width,height:width<500?800:920});
    await page.waitForTimeout(90);
  };
  const check = async(trigger:Locator)=>{
    await trigger.click();
    const list=page.getByRole("listbox");
    await expect(list).toBeVisible();
    await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    const a=(await trigger.boundingBox())!, b=(await list.boundingBox())!;
    const left=Math.abs(a.x-b.x), right=Math.abs(a.x+a.width-b.x-b.width);
    const route=new URL(page.url()).pathname;
    const width=page.viewportSize()!.width;
    measurements.push({route,width,left,right});
    if(left>1 || right>1 || b.x<0 || b.x+b.width>width+1 || b.y<0 || b.y+b.height>page.viewportSize()!.height+1)
      issues.push(route+" "+width+" "+(await trigger.innerText())+" "+JSON.stringify({a,b}));
    if(await list.evaluate(el=>el.scrollWidth>el.clientWidth+1))issues.push("menu overflow "+route);
    if(route==="/board" && [375,1440].includes(width)) await shot("sprint-"+width);
    await page.keyboard.press("Escape");
    await expect(list).toBeHidden();
  };
  const fit = async (root:Locator)=>{
    const overflow=await root.evaluate(el=>Array.from([el,...el.querySelectorAll("button,label,.activity-list,.detail-section,.tf-choice>span,.attachment-row,.tf-dialog,.task-action-buttons,.sprint-panel")]).filter(n=>n.clientWidth>0&&n.scrollWidth>n.clientWidth+2).map(n=>n.className+" "+n.scrollWidth+"/"+n.clientWidth));
    if(overflow.length)issues.push(page.viewportSize()!.width+" "+overflow.join(","));
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  };
  await post("auth/sign-up/email",{name:"Devi Putri",email:randomUUID()+"@example.invalid",password:randomUUID()});
  const root="workspaces/"+(await post("workspaces",{name:"Studio Langit"})).id;
  const sprint=await post(root+"/sprints",{name:"Week 1",startDate:"2027-02-01T00:00:00.000Z",endDate:"2027-02-14T00:00:00.000Z"});
  await post(root+"/sprints/"+sprint.id+"/activate",{});
  await post(root+"/sprints",{name:"Week 2 - Review the latest dashboard changes with the team",startDate:"2027-02-15T00:00:00.000Z",endDate:"2027-02-22T00:00:00.000Z"});
  await post(root+"/tasks",{title:"Review task details and improve the weekly planning workflow"});
  await page.goto("/board");
  await page.locator(".sprint-selector .tf-choice").waitFor();
  await button("Toggle theme").click();
  const widths=[1440,1024,768,390,375,320];
  for(const w of widths){
    await resize(w);
    await fit(page.locator(".sprint-panel"));
    await check(page.locator(".sprint-selector .tf-choice"));
  }
  await resize(1440);
  await page.goto("/backlog");
  await button("Details").first().click();
  const panel=page.locator(".detail-scroll");
  await panel.locator("h2").waitFor();
  const status=panel.locator(".detail-status-row label > span");
  const confirm=page.locator(".tf-dialog");
  for(const w of widths){
    await resize(w);
    await fit(panel);
    const title=panel.locator(".task-title-input");
    expect(await title.evaluate(el=>el.scrollHeight-el.clientHeight)).toBeLessThanOrEqual(1);
    for(const field of await panel.locator(".detail-section input:not([type=checkbox]),textarea").all()){
      expect(await field.evaluate(el=>parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(14);
    }
    expect(await status.evaluate(el=>el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight))).toBeLessThan(1.2);
    for(const choice of await panel.locator(".tf-choice:enabled").all())await check(choice);
    await panel.evaluate(el=>el.scrollTop=0);
    if(w===1440 || w===375)await shot("information-"+w);
    await panel.evaluate(el=>el.scrollTop=el.scrollHeight);
    const delta=await panel.locator(".activity-dot").first().evaluate(el=>{
      const a=el.getBoundingClientRect(), b=el.parentElement!.getBoundingClientRect();
      return Math.abs((a.top+a.bottom-b.top-b.bottom)/2);
    });
    expect(delta).toBeLessThanOrEqual(1);
    if(w===1440 || w===375)await shot("actions-"+w);
    if(w===1440||w===320){
      for(const action of ["Move to trash","Delete permanently"]){
        await panel.getByRole("button",{name:action}).click();
        await expect(confirm).toBeVisible();
        await fit(confirm);
        if(action==="Delete permanently"){
          await expect(confirm.getByRole("button",{name:action})).toBeDisabled();
          await shot("confirm-"+w);
        }
        await confirm.getByRole("button",{name:"Cancel"}).click();
        await expect(confirm).toBeHidden();
        await expect(panel).toBeVisible();
      }
    }
  }
  // Verify the wrapping editor keeps the same single-line value after saving.
  const updatedTitle="Review the updated design for the planning workflow " + "A".repeat(135);
  const editor=panel.locator(".task-title-input");
  await editor.fill(updatedTitle);
  await editor.press("Enter");
  await expect(editor).toHaveValue(updatedTitle);
  expect(await editor.evaluate(el=>el.scrollHeight-el.clientHeight)).toBeLessThanOrEqual(1);
  await button("Save changes").click();
  await expect(panel.locator("h2")).toHaveText(updatedTitle);
  await fit(panel);
  await button("Close task details").click();
  await page.reload();
  await button("Details").first().click();
  await expect(editor).toHaveValue(updatedTitle);
  await button("Close task details").click();
  await page.goto("/support");
  const file=page.locator(".attachment-row input");
  await file.setInputFiles({name:"Screenshot-with-a-very-long-file-name-for-review-1234567890.png",mimeType:"image/png",buffer:readFileSync("apps/web/public/favicon.png")});
  for(const w of [1440,375,320]){
    await resize(w);
    await fit(page.locator(".screenshot-field"));
    await page.locator(".screenshot-field").evaluate(el=>el.scrollIntoView({block:"center"}));
    await shot("file-"+w);
  }
  await button("Remove screenshot").click();
  await expect(file).toHaveValue("");
  writeFileSync("reports/live-ui/panel-measurements.json",JSON.stringify({measurements,issues},null,2));
  expect(issues).toEqual([]);
});
