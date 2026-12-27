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
  p.setDefaultTimeout(20000);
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
  const animations=()=>p.locator("#deals").evaluate(root=>root.getAnimations({subtree:true}).map(a=>a.animationName));
  const settle=()=>p.locator("#deals").evaluate(root=>Promise.all(root.getAnimations({subtree:true})
    .filter(a=>a.playState==="running").map(a=>a.finished.catch(()=>{}))).then(()=>true));
  const capture=async(name,full=false)=>{
    if(name!=="crossing")await settle();
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),engine+" "+width+" "+name);
    if (!dest || engine!=="chromium" && !["opening","fixed","fixed-17","regression","one-more","crossing","scroll-only","reduced-entry"].includes(name))return;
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
    assert.equal(await text("#across"),"Seeds 0–99");
    assert((await text("#old .spread")).includes(String(r.original.stats.mean)));
    assert((await text("#clean-count")).includes(String(r.original.stats.clean)));
    assert((await text("#route")).includes(`First test ${r.startExam} → Next test ${r.exam}`));
    assert.equal(await text("#run-seed"),"Seed "+r.seed);
    assert((await text("#old .spread")).includes(String(r.original.stats.low)));
    assert((await text("#old .spread")).includes(String(r.original.stats.high)));
  };
  const waitRow=async r=>{
    await p.waitForFunction(row=>document.querySelector("#experiment").dataset.state==="ready" &&
      document.querySelector("#exam").value===String(row.exam) &&
      document.querySelector("#old strong").textContent===row.original.repeated+" of "+row.startPractice,r);
    await sample(r);
  };
  const checkHero=async index=>{
    const r=examples.quick;
    const [i,pair,j,other]=r.original.samples[index];
    assert.equal(await text("#left-name"),"Practice #"+i);
    assert.equal(await text("#right-name"),"Test #"+j);
    assert.equal(await text("#left-sum"),pair.join(" × "));
    assert.equal(await text("#right-sum"),other.join(" × "));
    for(const [name,n,selected] of [["first",r.startPractice+r.startExam,i],["second",r.practice+r.exam,r.practice+j]]){
      const cards=p.locator("#"+name+"-strip rect");
      assert.equal(await cards.count(),n);
      assert.equal(await cards.nth(selected-1).getAttribute("fill"),"white");
    }
  };
  const checkMatches=async (r,offset=0)=>{
    const shown=await p.locator(".match-card").evaluateAll(cards=>cards.map(el=>[
      Number(el.dataset.practice),Number(el.dataset.test),el.querySelector("b").textContent.replace(/\s+/g," "),
      el.querySelector(".before").textContent,el.querySelector(".after").textContent
    ]));
    assert.deepEqual(shown,r.original.samples.slice(offset,offset+4).map(([i,a,j])=>
      [i,j,a.join(" × "),"Practice #"+i,"Test #"+j]));
    const positions=await p.locator("#later i[data-from]").evaluateAll(cards=>cards.map(el=>Number(el.dataset.from)||null));
    assert.deepEqual(positions,r.original.fromPositions);
  };
  const checkShuffle=async()=>{
    const r=examples.presets[1];
    await p.waitForSelector("#deals.dealing");
    const names=await animations();
    assert.equal(names.filter(n=>n==="reorder").length,r.practice+r.exam);
    assert.equal(names.filter(n=>n==="cross").length,r.original.repeated);
    assert.equal(await p.getAttribute("#prior","data-length"),String(r.startPractice+r.startExam));
    assert.equal(await p.getAttribute("#later","data-length"),String(r.practice+r.exam));
    await checkMatches(r);
    // Check both ends of every card's path against the real slots in the deck.
    await settle();
    const distances=await p.evaluate(()=>{
      const slot=(id,index)=>document.querySelector(id+" i:nth-child("+index+")").getBoundingClientRect();
      return [...document.querySelectorAll(".match-card")].flatMap(card=>{
        const box=card.getBoundingClientRect();
        const delta=name=>parseFloat(card.style.getPropertyValue(name));
        const p=document.querySelectorAll("#later i.practice").length;
        return [["from",slot("#prior",card.dataset.practice)],["to",slot("#later",p+Number(card.dataset.test))]]
          .map(([at,target])=>Math.hypot(box.x+box.width/2+delta("--"+at+"-x")-target.x-target.width/2,
            box.y+box.height/2+delta("--"+at+"-y")-target.y-target.height/2));
      });
    });
    for (const d of distances)assert(d<1.5,"card not aligned with its position: "+d);
  };
  const checkFixed=async r=>{
    await sample(r);
    const names=await animations();
    assert(names.includes("move-end")&&!names.includes("cross")&&!names.includes("reorder"));
    assert.equal(await p.locator(".match-card").count(),0);
    for(const [id,cut] of [["#prior",r.startPractice+r.startExam],["#later",r.practice+r.exam]]) {
      assert.equal(await p.getAttribute(id,"data-length"),String(r.pool));
      assert.equal(await p.getAttribute(id,"data-cut"),String(cut));
      assert.equal(await p.locator(id+" i").count(),r.pool);
    }
    assert.equal(await text(".single-card:first-child b"),r.fixed.samples[0][1].join(" × "));
    assert.equal(await text(".single-card:last-child b"),r.fixed.lastTest.join(" × "));
    assert.equal(await text(".single-card:last-child small"),"Test #"+r.exam);
    await settle();
    const end=await p.locator("#later .reserve").evaluate(el=>1-el.getBoundingClientRect().width/el.parentElement.getBoundingClientRect().width);
    assert(Math.abs(end-(r.practice+r.exam)/r.pool)<.001,"incorrect fixed cut");
  };
  const waitStats=()=>p.waitForFunction(()=>document.querySelector("#across").textContent!=="");
  const reload=async()=>{
    await p.goto("about:blank");
    await p.goto(base);
    await ready();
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
    assert(await p.isEnabled("#replay"));
    assert(await p.isEnabled("#fix"));
    assert(await p.isEnabled('#presets [value="17"]'));
    await capture("saved-fallback");
    await hit("#retry");
  }
  await ready();
  assert.equal(await text("#status"),"Live Python");
  await p.evaluate(()=>document.fonts.ready);
  assert(await p.evaluate(()=>document.fonts.check("650 18px Sora")&&
    document.fonts.check('600 18px "IBM Plex Mono"')&&
    [...document.fonts].filter(f=>f.status==="loaded").length>=2));
  assert(await p.evaluate(()=>document.querySelector("#begin").getBoundingClientRect().bottom<=innerHeight));
  await checkHero(1);
  const wc=await p.evaluate(()=>[...document.querySelectorAll("header,#start")]
    .map(n=>n.innerText).join(" ").trim().split(/\s+/).length);
  assert(wc<=60,"hero words "+wc);
  assert.equal(await text("#left-sum"),"1603 × 7721");
  assert((await text("#hero-data")).includes(examples.quick.original.stats.mean));
  for(const [role,name] of [["button","Pause"],["link","Grow the test"],
    ["switch","Use fixed pool"],["textbox","Seed"],["textbox","Practice per run"],
    ["textbox","Next test size"],["slider","Change the number of questions on the next test"]]){
    assert.equal(await p.getByRole(role,{name,exact:true}).count(),1,name);
  }
  assert.equal(await p.getByRole("img",{name:/^Practice question/}).count(),1);
  assert.equal(await p.getByRole("button",{name:"Next pair"}).count(),1);
  await hit("#motion");
  if (!phone) await p.mouse.move(0,0);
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
  await hit("#turn");
  await checkHero(0);
  await capture("second-match");
  await hit("#turn");
  await checkHero(1);
  await hit("#motion");
  // Press the main action with motion on, then let it run without interaction.
  await hit("#begin");
  await p.waitForURL("**/#experiment");
  await waitRow(examples.presets[1]);
  await p.waitForSelector("#deals.dealing");
  await p.waitForTimeout(860);
  await capture("crossing");
  await checkShuffle();
  await capture("one-more");
  await waitRow(examples.presets[2]);
  assert.equal(await text("#replay"),"Stop growth");
  // An edit takes over the automatic growth.
  await hit('#presets [value="16"]');
  await sample(examples.presets[0]);
  assert.equal(await text("#replay"),"Replay growth");
  await capture("unchanged");
  await hit('#presets [value="32"]');
  await sample(examples.presets[2]);
  await checkMatches(examples.presets[2]);
  await capture("test-32");
  await hit("#other");
  await checkMatches(examples.presets[2],4);
  await capture("test-32-rest");
  await hit("#other");
  await checkMatches(examples.presets[2]);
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
  await checkMatches(examples.presets.at(-1));
  await hit("#other");
  await checkMatches(examples.presets.at(-1),4);
  await capture("test-128-rest");
  await hit("#fix");
  assert.equal(await p.getAttribute("#fix","aria-checked"),"true");
  await checkFixed(examples.presets.at(-1));
  await capture("fixed");
  for(const row of [examples.presets[0],examples.presets[1],examples.presets.at(-1)]) {
    await hit('#presets [value="'+row.exam+'"]');
    await checkFixed(row);
    if(row.exam!==128)await capture("fixed-"+row.exam);
  }
  if(engine==="chromium"){
    await hit("#replay");
    for(const row of examples.presets) {
      await p.waitForFunction(n=>document.querySelector("#exam").value===String(n),row.exam);
      await sample(row);
    }
    await p.fill("#exam","2100");
    await ready();
    assert((await text("#notice")).includes("2,048"));
    assert.equal(await p.locator(".stock.band").count(),2);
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
  await waitStats();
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
  await waitStats();
  await capture("recovered");
  await p.fill("#practice","1");
  await p.fill("#exam","1");
  await ready();
  await waitStats();
  await capture("single");
  // A scroll without a click must also reveal 16 → 17, then continue on its own.
  await reload();
  await p.locator("#experiment").evaluate(el=>el.scrollIntoView());
  await p.waitForFunction(()=>document.querySelector("#replay").textContent==="Stop growth");
  await waitRow(examples.presets[1]);
  await checkShuffle();
  await capture("scroll-only");
  await waitRow(examples.presets[2]);
  await hit("#motion");
  assert(await p.locator("#deals").evaluate(d=>d.getAnimations({subtree:true}).every(a=>a.playState!=="running")));
  await p.evaluate(()=>window.scrollTo(0,0));
  await hit("#begin");
  await waitRow(examples.presets[1]);
  await capture("paused-entry");
  // Starting with reduced motion must skip the initial 0-of-8 frame.
  await p.emulateMedia({reducedMotion:"reduce"});
  await reload();
  const before=await text("#left-sum");
  await hit("#motion");
  assert.notEqual(await text("#left-sum"),before);
  await hit("#begin");
  await waitRow(examples.presets[1]);
  assert.deepEqual(await animations(),[]);
  await capture("reduced-entry");
  if(engine==="chromium"){
    await p.waitForTimeout(4700);
    await sample(examples.presets[1]);
  }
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
    for(const w of [320,340,360,370,371,375,390,410,411,600,601,680,768,800,850,851,930,931,1024,1100,1101,1280,1440,1920]){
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
