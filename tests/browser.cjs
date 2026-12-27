// Run with a loopback-only static server on port 5311. Each browser closes before the next.
const {chromium,firefox,webkit}=require("playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const examples=require("../examples.json");
const base="http://127.0.0.1:5311/";
const dest=process.env.HUD_TEST_IMAGES;
const errors=[];
const warnings=new Set();

async function check(browser,engine,width) {
  const phone=width===390;
  const p=await browser.newPage({viewport:{width,height:phone?844:900},hasTouch:phone,
    ...(phone && engine!=="firefox"?{isMobile:true}:{})});
  p.setDefaultTimeout(16000);
  p.on("pageerror",e=>errors.push(e.message));
  p.on("console",m=>{
    if(m.type()==="error")errors.push(m.text());
    if(m.type()==="warning")warnings.add(m.text().slice(0,115));
  });
  p.on("request",req=>{
    if(!req.url().startsWith(base)&&!req.url().startsWith("blob:"))errors.push(req.url());
  });
  // The test browser stores copies in memory, never the desktop clipboard.
  await p.addInitScript(()=>Object.defineProperty(navigator,"clipboard",{value:{
    writeText:async value=>{window.copied=value;}
  }}));
  const state=async s=>p.waitForSelector(`#experiment[data-state="${s}"]`);
  const text=s=>p.locator(s).textContent();
  const hit=s=>phone?p.tap(s):p.click(s);
  const capture=async(name,full=false)=>{
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),engine+" "+width+" "+name);
    if (!dest || engine!=="chromium" && !["opening","fixed","regression"].includes(name))return;
    const folder=path.join(dest,engine,String(width));
    fs.mkdirSync(folder,{recursive:true});
    const y=await p.evaluate(()=>window.scrollY);
    if(full)await p.evaluate(()=>window.scrollTo(0,0));
    await p.screenshot({path:path.join(folder,name+".png"),fullPage:full,timeout:15000});
    if(full)await p.evaluate(top=>window.scrollTo(0,top),y);
  };
  const ready=()=>state("ready");
  const sample=async r=>{
    await ready();
    assert.equal(await text("#old strong"),`${r.original.repeated} of ${r.startPractice}`);
    assert.equal(await text("#fixed strong"),`0 of ${r.startPractice}`);
    assert.equal(await p.inputValue("#exam"),String(r.exam));
    assert((await text("#old .avg")).includes(String(r.original.stats.mean)));
    assert((await text("#old .spread")).includes(String(r.original.stats.low)));
    assert((await text("#old .spread")).includes(String(r.original.stats.high)));
  };
  if (engine==="chromium") {
    await p.route("**/worker.js",route=>route.fulfill({status:200,contentType:"application/javascript",
      body:"setTimeout(()=>self.postMessage({failed:true}),1200)"}),{times:1});
  }
  await p.goto(base);
  if(engine==="chromium"){
    await state("loading");
    await capture("loading");
    await state("error");
    assert(await p.isDisabled("#grow"));
    await capture("saved-fallback");
    await hit("#retry");
  }
  await ready();
  assert.equal(await text("#status"),"Live Python");
  const wc=await p.evaluate(()=>[...document.querySelectorAll("header,#start")]
    .map(n=>n.innerText).join(" ").trim().split(/\s+/).length);
  assert(wc<=60,"hero words "+wc);
  assert.equal(await text("#left-sum"),await text("#right-sum"));
  assert((await text("#hero-data")).includes(examples.quick.original.stats.mean));
  for(const [role,name] of [["button","Pause"],["link","Grow the test"],
    ["switch","Use fixed pool"],["textbox","Seed"],["textbox","Practice per run"],
    ["textbox","Next test size"],["slider","Change the number of questions on the next test"]]){
    assert.equal(await p.getByRole(role,{name,exact:true}).count(),1,name);
  }
  assert.equal(await p.getByRole("img",{name:/^Practice question/}).count(),1);
  await hit("#motion");
  assert(await p.locator("#desk").evaluate(d=>d.getAnimations({subtree:true}).every(a=>a.playState==="paused")));
  await capture("opening");
  await capture("full",true);
  await hit("nav .commands");
  assert(await p.locator("dialog").isVisible());
  assert.equal(await text("#cmd1"),examples.commands[0]);
  assert.equal(await text("#cmd2"),examples.commands[1]);
  await capture("commands");
  await p.keyboard.press("Escape");
  await p.locator("dialog").waitFor({state:"hidden"});
  const prev=await text("#left-sum");
  await hit("#motion");
  await p.waitForFunction(old=>document.querySelector("#left-sum").textContent!==old,prev,{timeout:8000});
  await hit("#motion");
  await capture("second-match");
  await hit("#begin");
  await p.waitForURL("**/#experiment");
  await sample(examples.presets[0]);
  await capture("unchanged");
  await hit("#motion");
  await p.waitForFunction(()=>document.querySelector("#exam").value==="17");
  await sample(examples.presets[1]);
  await capture("one-more");
  // An edit takes over the automatic growth.
  await hit('#presets [value="32"]');
  await sample(examples.presets[2]);
  await capture("test-32");
  await hit('#presets [value="64"]');
  await sample(examples.presets[3]);
  await capture("test-64");
  if(phone) {
    const box=await p.locator("#grow").boundingBox();
    await p.touchscreen.tap(box.x+box.width-4,box.y+box.height/2);
  } else {
    await p.focus("#grow");
    await p.keyboard.press("End");
  }
  await sample(examples.presets.at(-1));
  await capture("test-128");
  const a=await text(".slip:first-child b");
  assert.equal(a,await text(".slip:last-child b"));
  await hit("#fix");
  assert.equal(await p.getAttribute("#fix","aria-checked"),"true");
  assert.notEqual(await text(".slip:first-child b"),await text(".slip:last-child b"));
  await capture("fixed");
  if(engine==="chromium"){
    await hit("#replay");
    for(const row of examples.presets) {
      await p.waitForFunction(n=>document.querySelector("#exam").value===String(n),row.exam);
      await sample(row);
    }
    await p.fill("#exam","2100");
    await ready();
    assert((await text("#notice")).includes("2,048"));
    await capture("large-pool");
    await hit('#presets [value="128"]');
    await ready();
  }
  await p.fill("#seed","42");
  await ready();
  assert.equal(await text("#old strong"),"7 of 8");
  await capture("seed-42");
  await p.fill("#practice","5");
  await p.fill("#exam","44");
  await ready();
  await p.waitForFunction(()=>document.querySelector("#old .avg").textContent!=="");
  assert.equal(await text("#old strong"),"3 of 5");
  assert.equal(await text("#fixed strong"),"0 of 5");
  await hit("#fix");
  await capture("custom");
  await p.fill("#exam","0");
  await state("invalid");
  assert.equal(await text("#old strong"),"3 of 5");
  await capture("invalid");
  await p.fill("#exam","100001");
  await state("invalid");
  await capture("limit");
  await p.fill("#exam","21");
  await p.fill("#seed","abc");
  await state("invalid");
  await p.fill("#seed","-17");
  await ready();
  await p.waitForFunction(()=>document.querySelector("#old .avg").textContent!=="");
  await capture("recovered");
  await p.fill("#practice","1");
  await p.fill("#exam","1");
  await ready();
  await p.waitForFunction(()=>document.querySelector("#old .avg").textContent!=="");
  await capture("single");
  await p.fill("#practice","8");
  await p.fill("#seed","0");
  await hit('#presets [value="17"]');
  await sample(examples.presets[1]);
  await p.emulateMedia({reducedMotion:"reduce"});
  await p.waitForFunction(()=>document.querySelector("#replay").textContent==="Next size");
  assert.equal(await p.locator("#desk").evaluate(d=>d.getAnimations({subtree:true}).length),0);
  await hit("#replay");
  await sample(examples.presets[2]);
  await capture("reduced");
  await hit(".more");
  await p.waitForURL("**/#change");
  await capture("patch");
  if(phone) {
    await p.locator(".code").evaluate(el=>el.scrollIntoView({block:"start"}));
    await capture("patch-code");
  }
  await hit("#copy");
  assert.equal(await p.evaluate(()=>window.copied),fs.readFileSync(path.join(__dirname,"../pool.diff"),"utf8"));
  await capture("copied");
  await hit("#regression");
  await hit("#copy");
  assert.equal(await p.evaluate(()=>window.copied),fs.readFileSync(path.join(__dirname,"../regression.py"),"utf8"));
  await capture("regression",true);
  await hit("#patch");
  if(engine==="chromium"){
    await p.evaluate(()=>{navigator.clipboard.writeText=()=>Promise.reject(new Error("Unavailable"));});
    await hit("#copy");
    assert.equal(await text("#copy"),"Select and copy");
    assert.equal((await p.evaluate(()=>getSelection().toString())).trimEnd(),
      fs.readFileSync(path.join(__dirname,"../pool.diff"),"utf8").trimEnd());
    await capture("manual-copy");
  }
  await hit("summary");
  await p.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
  await capture("scope");
  await hit("footer .commands");
  await hit("#close");
  await p.keyboard.press("Tab");
  if(!phone){
    for(const w of [320,340,360,361,375,390,410,411,680,681,768,800,801,970,971,1024,1280,1440,1920]){
      await p.setViewportSize({width:w,height:900});
      await p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
      const dimensions=await p.evaluate(()=>[document.documentElement.scrollWidth,innerWidth]);
      assert.equal(dimensions[0],dimensions[1],engine+" overflow at "+w);
    }
  }
  await p.close();
  console.log(engine,width,"passed",wc,"hero words");
}
(async()=>{
  for(const [name,type] of Object.entries({chromium,firefox,webkit})){
    if(process.argv.length>2&&!process.argv.slice(2).includes(name))continue;
    const b=await type.launch({headless:true});
    try {for(const width of [1440,390])await check(b,name,width);}
    finally {await b.close();}
  }
  console.log([...warnings]);
  assert.deepEqual(errors,[]);
})().catch(e=>{console.error(e);process.exitCode=1;});
