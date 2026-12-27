// Launch one isolated browser against the locally served site. No outbound requests.
const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const url = "http://127.0.0.1:5311/";
const dest = process.env.HUD_TEST_IMAGES;
const problems = [];
async function run() {
  const browser = await chromium.launch({headless:true,args:["--disable-dev-shm-usage","--renderer-process-limit=2"]});
  try {
    for (const [width,height] of [[1440,900],[390,844]]) {
      const phone = width===390;
      const page=await browser.newPage({viewport:{width,height},hasTouch:phone,isMobile:phone});
      const state = async s=>page.waitForSelector(`main[data-state="${s}"]`,{timeout:15000});
      const title = ()=>page.locator("h1").innerText();
      const snap = async name=>{
        if(dest) {
          fs.mkdirSync(dest,{recursive:true});
          await page.screenshot({path:`${dest}/${width}-${name}.png`,fullPage:true});
        }
      };
      const hit = async selector=>phone ? page.tap(selector) : page.click(selector);
      const ready = ()=>state("ready");
      page.on("pageerror",e=>problems.push(e.message));
      page.on("console",m=>{if(m.type()==="error") problems.push(m.text());});
      await page.route("**/*",route=>{
        if(!route.request().url().startsWith(url)) {
          problems.push(route.request().url());
          return route.abort();
        }
        return route.continue();
      });
      // Replace only the first worker bootstrap to test the recorded fallback.
      await page.route("**/worker.js",route=>route.fulfill({
        status:200,contentType:"application/javascript",
        body:"setTimeout(()=>self.postMessage({failed:true}),500)"
      }),{times:1});
      await page.goto(url);
      await state("recorded");
      assert.match(await title(), /All 8/);
      await state("error");
      assert(await page.isDisabled("#grow"));
      await snap("fallback");
      await hit("#retry");
      await ready();
      assert.match(await title(), /All 8/);
      await hit("#motion");
      const first = await page.locator("#left-sum").textContent();
      assert.equal(first,await page.locator("#right-sum").textContent());
      assert.equal(await page.locator("#desk").evaluate(d=>d.getAnimations({subtree:true}).every(a=>a.playState==="paused")),true);
      const wordCount=await page.evaluate(()=>{
        const visible=document.body.innerText.replace(Array.from(document.querySelectorAll("option")).map(o=>o.textContent).join("\n"),document.querySelector("select").selectedOptions[0].textContent);
        return visible.trim().split(/\s+/).length+3;
      });
      console.log(width,"words incl. numeric inputs",wordCount);
      assert(wordCount<=60);
      await snap("main");
      await hit("#motion");
      await page.waitForFunction(prev=>document.querySelector("#left-sum").textContent!==prev,first,{timeout:7000});
      await hit("#motion");
      await hit("#original");
      await ready();
      assert.match(await title(), /None/);
      assert.notEqual(await page.locator("#left-sum").textContent(),await page.locator("#right-sum").textContent());
      assert.equal(await page.locator(".marker").evaluate(m=>getComputedStyle(m).opacity),"0");
      await snap("original");
      if(phone) {
        const box=await page.locator("#grow").boundingBox();
        await page.touchscreen.tap(box.x+box.width-4,box.y+box.height/2);
      } else {
        await page.focus("#grow");
        await page.keyboard.press("End");
      }
      await ready();
      assert.equal(await page.inputValue("#exam"),"128");
      assert.match(await title(),/All 8/);
      await page.fill("#seed","42");
      await ready();
      assert.match(await title(),/7 of 8/);
      await snap("seed");
      await page.fill("#practice","5");
      await page.fill("#exam","44");
      await ready();
      const fresh = await title();
      await page.selectOption("#mode","fixed");
      await ready();
      assert.equal(await page.inputValue("#exam"),"44");
      assert.equal(await page.inputValue("#practice"),"5");
      assert.match(await title(),/None of the 5/);
      await snap("fixed");
      await page.selectOption("#mode","draw");
      await ready();
      assert.equal(await title(),fresh);
      await page.fill("#exam","0");
      await state("invalid");
      assert.equal(await title(),fresh);
      await snap("error");
      await page.fill("#exam","100001");
      await state("invalid");
      assert.equal(await title(),fresh);
      await page.fill("#seed","0");
      await page.selectOption("#mode","quick");
      await ready();
      assert.match(await title(),/All 2/);
      assert.equal(await page.inputValue("#exam"),"16");
      await snap("short");
      await page.emulateMedia({reducedMotion:"reduce"});
      await page.selectOption("#mode","draw");
      await ready();
      assert.equal(await page.locator("#desk").evaluate(d=>d.getAnimations({subtree:true}).length),0);
      const frozen=await page.locator("#left-sum").textContent();
      await hit("#motion");
      assert.notEqual(await page.locator("#left-sum").textContent(),frozen);
      await page.fill("#seed","-17");
      await page.fill("#practice","5");
      await page.fill("#exam","21");
      await ready();
      assert.match(await title(), /5 practice/);
      await page.fill("#seed","abc");
      await state("invalid");
      await page.fill("#seed","42");
      await ready();
      if (!phone) for(const w of [320,365,366,680,681,768,1024,1440]){
        await page.setViewportSize({width:w,height:860});
        await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`Overflow at ${w}`);
      }
      await page.close();
    }
    assert.deepEqual(problems,[]);
  } finally {await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
