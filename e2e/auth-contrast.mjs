import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";

const browser=await chromium.launch({channel:"chrome"});
try {
  const dir="reports/live-ui";
  mkdirSync(dir,{recursive:true});
  const page=await browser.newPage({baseURL:"http://localhost:3120"});
  await page.goto("/");
  const form=page.locator(".login-content");
  await form.waitFor();
  const rows=[];
  for (let i=0;i<2;i++){
    await page.locator('[name="email"]').blur();
    await page.waitForTimeout(250);
    const data=await page.evaluate(async()=>{
      const root=document.documentElement;
      const theme=root.dataset.theme;
      const canvas=document.createElement("canvas").getContext("2d");
      const rgb=value=>{
        canvas.fillStyle=value;
        canvas.fillRect(0,0,1,1);
        return [...canvas.getImageData(0,0,1,1).data.slice(0,3)];
      };
      const token=key=>rgb(getComputedStyle(root).getPropertyValue("--"+key).trim());
      const color=(sel,prop="color",pseudo=null)=>rgb(getComputedStyle(document.querySelector(sel),pseudo)[prop]);
      const luminance=channels=>channels.reduce((sum,v,i)=>{
        const s=v/255;
        return sum+[.2126,.7152,.0722][i]*(s<=.04045?s/12.92:((s+.055)/1.055)**2.4);
      },0);
      const hex=c=>"#"+c.map(n=>n.toString(16).padStart(2,"0")).join("");
      const results=[];
      const check=(name,fg,bg,min=4.5)=>{
        const a=luminance(fg),b=luminance(bg);
        const ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
        results.push({theme,name,fg:hex(fg),bg:hex(bg),ratio:+ratio.toFixed(2),min,pass:ratio>=min});
      };
      for(const bg of ["canvas","surface","card","elevated"]){
        for(const fg of ["text","text-secondary","text-muted"])check(fg+" on "+bg,token(fg),token(bg));
      }
      const field=color(".login-field","backgroundColor");
      check("placeholder",color(".login-field input","color","::placeholder"),field);
      check("input",color(".login-field input"),field);
      check("icon",color(".login-field"),field,3);
      check("field border",color(".login-field","borderTopColor"),field,3);
      check("primary action",color(".login-content .button-primary"),color(".login-content .button-primary","backgroundColor"));
      document.querySelector(".login-field input").focus();
      await new Promise(resolve=>setTimeout(resolve,220));
      check("focus",color(".login-field","borderTopColor"),field,3);
      return results;
    });
    rows.push(...data);
    await page.getByRole("button",{name:/Switch to .* theme/}).click();
  }
  writeFileSync(dir+"/contrast.json",JSON.stringify(rows,null,2));
  console.log(rows.length,"pairs",JSON.stringify(rows.filter(row=>!row.pass)));
  assert.equal(new Set(rows.map(x=>x.theme)).size,2);
  assert(rows.every(row=>row.pass));
} finally { await browser.close(); }
