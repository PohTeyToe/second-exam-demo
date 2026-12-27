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
  const options={viewport:{width,height:phone?844:900},hasTouch:phone,
    ...(phone && engine!=="firefox"?{isMobile:true}:{})};
  const folder=dest && path.join(dest,engine,String(width));
  if(folder)fs.mkdirSync(folder,{recursive:true});
  const simple=await browser.newPage({...options,javaScriptEnabled:false});
  await simple.goto(base);
  assert((await simple.title()).includes("HUD"));
  assert((await simple.getAttribute('meta[name="description"]',"content")).includes("arithmetic"));
  assert(await simple.isVisible("noscript p"));
  const fallback=await simple.textContent("noscript p");
  assert(fallback.includes(`both of its ${examples.quick.startPractice} practice questions return on the ${examples.quick.exam}-question test`));
  assert(fallback.includes("only the built-in arithmetic generator"));
  assert(fallback.trim().split(/\s+/).length<=60);
  if(folder)await simple.screenshot({path:path.join(folder,"no-script.png")});
  await simple.close();

  // Pyodide used to swallow a failed WASM download until the 30-second fallback.
  const blocked=await browser.newPage(options);
  let stoppedAt;
  await blocked.route("**/pyodide.asm.wasm",route=>{stoppedAt=Date.now();return route.abort();},{times:1});
  await blocked.goto(base);
  await blocked.waitForSelector('#experiment[data-state="error"]',{timeout:7000});
  const failureDelay=Date.now()-stoppedAt;
  assert(failureDelay<3000,"blocked WASM took "+failureDelay+"ms");
  assert(await blocked.isEnabled("#retry") && await blocked.isDisabled("#grow"));
  await checkOpeningResult(blocked);
  await openingWords(blocked);
  await blocked.locator(phone?".controls":"#experiment").evaluate(el=>el.scrollIntoView());
  await blocked.waitForSelector("header.scrolled");
  assert((await blocked.textContent("#status")).includes("Saved examples only"));
  if(folder)await blocked.screenshot({path:path.join(folder,"wasm-blocked.png")});
  await blocked.click("#retry");
  await blocked.waitForSelector('#experiment[data-state="ready"]',{timeout:20000});
  assert(await blocked.isEnabled("#grow"));
  await blocked.close();

  const p=await browser.newPage(options);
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
  const targets=async()=>{
    if(!phone)return;
    const small=await p.evaluate(()=>[...document.querySelectorAll("button,a:not(.skip),input,summary")].flatMap(el=>{
      const {width:w,height:h}=el.getBoundingClientRect();
      return w&&h&&(w<43.99||h<43.99)?[[el.id||el.textContent,w,h]]:[];
    }));
    assert.deepEqual(small,[],"small controls "+JSON.stringify(small));
  };
  const capture=async(name,full=false)=>{
    if(name!=="crossing"&&engine==="chromium")await settle();
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),engine+" "+width+" "+name);
    if (!dest || engine!=="chromium" && !["opening","fixed","fixed-17","regression","one-more","crossing","scroll-only","reduced-entry"].includes(name))return;
    await targets();
    const y=await p.evaluate(()=>window.scrollY);
    if(full)await p.evaluate(()=>window.scrollTo(0,0));
    await p.screenshot({path:path.join(folder,name+".png"),fullPage:full,timeout:15000});
    if(full)await p.evaluate(top=>window.scrollTo(0,top),y);
  };
  const ready=()=>state("ready");
  const sample=async r=>{
    await ready();
    assert.notEqual(await text("#replay"),"Stop growth","pause automatic growth before reading fields");
    for(const [id,result] of [["#old",r.original],["#fixed",r.fixed]]) {
      const n=result.repeated;
      assert.equal(await text(id+" .share"), n+"/"+r.exam+" · "+Math.round(100*n/r.exam)+"% of test");
    }
    assert.equal(await text("#old strong"),`${r.original.repeated} of ${r.startPractice}`);
    assert.equal(await text("#fixed strong"),`0 of ${r.startPractice}`);
    assert.equal(await p.inputValue("#exam"),String(r.exam));
    assert.equal(await text("#across"),"Seeds 0–99");
    assert((await text("#old .spread")).includes(String(r.original.stats.mean)));
    const {first,last,clean}=r.original.stats;
    const range=`from ${first} to ${last}`;
    const outcome=clean===last-first+1?`none of the seeds ${range} had repeats`:
      clean?`${clean} of the seeds ${range} had no repeats`:`every seed ${range} had at least one repeat`;
    assert.equal(await text("#clean-count"),`For the ${r.exam}-question test, ${outcome} with HUD’s code.`);
    assert((await text("#intro")).startsWith(`Both runs use ${r.practice} practice cards and the same seed.`));
    assert((await text("#route")).includes(`First test ${r.startExam} → Next test ${r.exam}`));
    assert.equal(await text("#run-seed"),"Seed "+r.seed);
    assert((await text("#old .spread")).includes(String(r.original.stats.low)));
    assert((await text("#old .spread")).includes(String(r.original.stats.high)));
  };
  const waitRow=async r=>{
    await p.waitForFunction(row=>document.querySelector("#experiment").dataset.state==="ready" &&
      document.querySelector("#exam").value===String(row.exam) &&
      document.querySelector("#old strong").textContent===row.original.repeated+" of "+row.startPractice,r);
    const running=await text("#replay")==="Stop growth";
    if(running)await hit("#motion");
    await sample(r);
    if(running)await hit("#motion");
  };
  async function openingWords(page) {
    const count=await page.evaluate(()=>[...document.querySelectorAll("header,#start")]
      .map(n=>n.innerText).join(" ").trim().split(/\s+/).length);
    assert(count<=60,"hero words "+count);
    return count;
  }
  async function checkOpeningResult(page) {
    const r=examples.quick;
    const line=await page.textContent("#held-log");
    assert.equal(line,examples.log.text);
    assert.equal(line,`Evaluation reward=... on ${r.exam} held-out tasks`);
    assert.equal(await page.textContent("#held-result"),`${r.original.repeated} of these ${r.exam} were practice.`);
    assert.doesNotMatch(await page.textContent("#start"),/Separately|\b17\b/);
  }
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
  await p.waitForSelector("#flight",{state:"attached"});
  // Inspect the first second of the actual CSS animation without relying on screenshot latency.
  const inFlight=await p.evaluate(()=>{
    const el=document.querySelector("#flight");
    const anim=el.getAnimations()[0];
    if(!anim)return false;
    anim.currentTime=580;
    const x=n=>{const b=n.getBoundingClientRect();return b.x+b.width/2;};
    return getComputedStyle(el).opacity==="1"&&x(el)>x(document.querySelector("#face-left"))+20&&
      x(el)<x(document.querySelector(".face-right"))-20;
  });
  assert(inFlight,"opening card must cross between the piles in the first second");
  if(folder)await p.screenshot({path:path.join(folder,"first-second.png")});
  if(engine==="chromium"){
    await state("loading");
    await capture("loading");
    await state("error");
    assert(await p.isDisabled("#grow"));
    assert(await p.isEnabled("#replay"));
    assert(await p.isEnabled("#fix"));
    assert(await p.isEnabled('#presets [value="17"]'));
    await p.locator(phone?".controls":"#experiment").evaluate(el=>el.scrollIntoView());
    await p.waitForSelector("header.scrolled");
    await capture("saved-fallback");
    await hit("#retry");
    await hit(".brand");
    await p.waitForSelector("header:not(.scrolled)");
  }
  await ready();
  assert.equal(await text("#status"),"Live Python");
  await p.evaluate(()=>document.fonts.ready);
  assert(await p.evaluate(()=>document.fonts.check("650 18px Sora")&&
    document.fonts.check('600 18px "IBM Plex Mono"')&&
    [...document.fonts].filter(f=>f.status==="loaded").length>=2));
  assert(await p.evaluate(()=>document.querySelector("#begin").getBoundingClientRect().bottom<=innerHeight));
  await checkHero(1);
  await p.locator("#flight").evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)).then(()=>true));
  await checkOpeningResult(p);
  assert((await p.getAttribute("#held-log","href")).endsWith("/train.py#L675"));
  const stats=examples.quick.original.stats;
  const spread=`Seeds ${stats.first}–${stats.last}: ${stats.mean} of ${examples.quick.startPractice} practice cards repeat on average (range ${stats.low}–${stats.high}).`;
  assert.equal(await text("#hero-data span"),spread);
  assert((await text("#alternative")).includes("0 repeats across seeds 0 to 99"));
  assert.equal(await text('[data-copy="note"]'),"Independent check. No model ran.");
  assert.equal(await p.getAttribute(".brand","aria-label"),await p.title());
  for(const selector of ['[data-copy="why"]','[data-copy="scope"]']){
    const flags=await p.locator(selector+" .option-name").evaluateAll(nodes=>
      nodes.map(n=>[n.textContent,n.getClientRects().length]));
    assert.deepEqual(flags,[["--tasks-file",1]]);
    assert.doesNotMatch(await text(selector),/--taskset/);
  }
  const wc=await openingWords(p);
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
  assert(await p.locator("#desk").evaluate(d=>d.getAnimations({subtree:true}).every(a=>a.playState!=="running")));
  await capture("opening");
  await capture("full",true);
  await hit("nav .commands");
  assert(await p.locator("dialog").isVisible());
  assert.equal(await text("#cmd1"),examples.commands[0]);
  assert.equal(await text("#cmd2"),examples.commands[1]);
  assert.equal(await text("#cmd-range"),spread+` ${stats.clean} seeds had no repeats.`);
  await targets();
  await capture("commands");
  await p.keyboard.press("Escape");
  await p.locator("dialog").waitFor({state:"hidden"});
  await hit("#turn");
  await checkHero(0);
  assert.equal(await p.locator(".face-right").evaluate(el=>getComputedStyle(el).opacity),"1");
  await capture("second-match");
  await hit("#turn");
  await checkHero(1);
  await hit("#motion");
  // Press the main action with motion on, then let it run without interaction.
  await hit("#begin");
  await p.waitForURL("**/#experiment");
  await p.waitForSelector("#deals.dealing");
  await waitRow(examples.presets[1]);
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
  await p.focus("#begin");
  await p.keyboard.press("Tab");
  assert.notEqual(await p.evaluate(()=>document.activeElement.id),"run-seed");
  assert.equal(await p.getAttribute("#run-seed","tabindex"),"-1");
  await p.locator("#experiment").evaluate(el=>el.scrollIntoView());
  await hit('#presets [value="32"]');
  await sample(examples.presets[2]);
  await checkMatches(examples.presets[2]);
  await targets();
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
  // A small scroll reveals the switch with both counts still in view.
  // Playwright's default tap would center the switch and hide the result.
  if(phone)await p.locator(".readout").evaluate(el=>el.scrollIntoView());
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
      await waitRow(row);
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
  assert((await text("#intro")).startsWith("Both runs use 5 practice cards and the same seed."));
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
  assert((await text("#intro")).startsWith("Both runs use 1 practice "));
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
  await hit("#motion");
  assert.equal(await text("#replay"),"Stop growth");
  await waitRow(examples.presets[2]);
  await hit("#replay");
  await capture("resumed-growth");
  // Starting with reduced motion must skip the initial 0-of-8 frame.
  await p.emulateMedia({reducedMotion:"reduce"});
  await reload();
  await openingWords(p);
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
  const diff=await p.locator("code").evaluate(code=>{
    const headers=[...code.children].filter(el=>/^([+]{3}|-{3}) /.test(el.textContent));
    return {headers:headers.map(el=>el.className),adds:code.querySelectorAll(".add").length,
      removals:code.querySelectorAll(".remove").length,
      nowrap:[...code.children].every(el=>el.offsetHeight<=Math.ceil(parseFloat(getComputedStyle(el).lineHeight))+1),
      scrollable:code.parentElement.scrollWidth>code.parentElement.clientWidth};
  });
  assert.deepEqual(diff.headers,["","","",""]);
  assert(diff.adds>0 && diff.removals>0 && diff.nowrap);
  if(phone)assert(diff.scrollable);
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
  await targets();
  assert.deepEqual(await p.locator("#log-links a").evaluateAll(links=>links.map(a=>Number(a.hash.slice(2)))),examples.log.lines);
  await capture("scope");
  if(engine==="chromium") {
    for (const row of examples.presets.slice(0,2)) {
      await hit(`#presets [value="${row.exam}"]`);
      await sample(row);
      await p.locator("#clean-count").evaluate(el=>el.scrollIntoView({block:"center"}));
      await capture("scope-"+row.exam);
    }
  }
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
  if(!phone)await p.setViewportSize(options.viewport);
  const [license]=await Promise.all([p.waitForResponse(r=>r.url().endsWith("/hud/LICENSE.txt")),hit('[data-copy="license"]')]);
  assert(license.ok() && license.headers()["content-type"].startsWith("text/plain"));
  await p.waitForURL("**/hud/LICENSE.txt");
  assert((await text("body")).includes("MIT License"));
  if(folder)await p.screenshot({path:path.join(folder,"license.png")});
  await p.close();
  console.log(engine,width,"passed",wc,"hero words, blocked WASM reported in",failureDelay,"ms");
}
(async()=>{
  for(const [name,type] of Object.entries({chromium,firefox,webkit})){
    if(process.argv.length>2&&!process.argv.slice(2).includes(name))continue;
    const b=await type.launch({headless:true});
    try {
      for(const width of [1440,390]) {
        if(process.env.HUD_TEST_WIDTH && Number(process.env.HUD_TEST_WIDTH)!==width)continue;
        await check(b,name,width);
      }
    }
    finally {await b.close();}
  }
  console.log([...warnings]);
  assert.deepEqual(errors,[]);
})().catch(e=>{console.error(e);process.exitCode=1;});
