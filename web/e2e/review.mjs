import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser=await chromium.launch({channel:process.env.PW_CHANNEL??"chrome"});
const base=process.env.BASE_URL??"http://localhost:15173";
try {
  const page=await browser.newPage();
  page.setDefaultTimeout(10000);
  await page.setContent("<p>TEST-19 42 17</p>");
  const buffer=await page.pdf();
  await page.goto(base+"/console");
  let submissions=0;
  page.on("request",r=>{if(r.method()==="POST"&&r.url().includes("/api/imports"))submissions++;});
  const file=page.locator('input[type=file]').first();
  await file.setInputFiles({name:"sample.pdf",mimeType:"application/pdf",buffer});
  const check=page.getByLabel("Include line 1");
  await check.waitFor();
  assert.equal(await check.isChecked(),false);
  assert.equal(await page.getByLabel("Quantity",{exact:true}).inputValue(),"42");
  await check.check();
  const approve=page.getByRole("button",{name:"Approve and upload 1 rows"});
  assert(await approve.isEnabled());
  await file.setInputFiles({name:"sample.csv",mimeType:"text/csv",buffer:Buffer.from("Revision,Available,Supplier SKU\n18,9,TEST-19")});
  await page.getByText("Match supplier columns").waitFor();
  assert(await approve.isEnabled());
  assert.equal(submissions,0);
  await page.getByLabel("Use dark theme").click();
  await page.reload();
  await page.getByLabel("Use light theme").waitFor();
  for(const path of ["/pricing","/integrations","/sandbox/"]){
    await page.goto(base+path);
    await page.locator("h1").waitFor();
  }
  for(let i=0;i<4;i++)await page.locator("#step").click();
  assert.equal(await page.locator("#stock").textContent(),"18 · v12");
  console.log("PASS PDF review, CSV aliases, no automatic sends, persistent theme, detail routes and recovery sandbox");
} finally {await browser.close();}
