import {copy as c} from "./copy.js";

const $ = selector => document.querySelector(selector);
const all = selector => Array.from(document.querySelectorAll(selector));
const fields = [$("#practice"),$("#exam"),$("#seed")];
const [practice,exam,seed] = fields;
const grow = $("#grow");
const still = matchMedia("(prefers-reduced-motion: reduce)");
const phone = matchMedia("(max-width: 680px)");
const sha = "f920d5b42632ca645523221aa0fddff2c144423a";
let examples, quick, current, worker, readyTimeout, debounce, statDelay, growth;
let ready=false, paused=false, question=0, useFix=false, revision=0;
let watching=false, started=false, playing=false, step=0;
let patch, test, source, copyTimer;

function sceneLayout() {
  const narrow = phone.matches;
  $("#scene").setAttribute("viewBox", narrow ? "0 0 780 480" : "0 0 1120 354");
  $("#printer").setAttribute("transform", narrow ? "translate(268 0) scale(.82)" : "translate(410 10)");
  $("#yellow").setAttribute("transform", narrow ? "translate(25 190) rotate(-5 170 125)" : "translate(37 40) rotate(-7 170 125)");
  $("#white").setAttribute("transform", narrow ? "translate(399 190) rotate(5 170 125)" : "translate(736 40) rotate(6 170 125)");
}

function hero(row) {
  quick=row;
  const [i,a,j,b] = row.original.samples[question];
  $("#left-name").textContent = `${c.practice}  ${c.item(i)}`;
  $("#right-name").textContent = `${c.test}  ${c.item(j)}`;
  $("#left-sum").textContent = c.expression(a);
  $("#right-sum").textContent = c.expression(b);
  $("#scene").setAttribute("aria-label",c.illustration(row.original.samples[question]));
  $("#hero-data strong").textContent=c.seedLabel(row.seed);
  $("#hero-data span").textContent=c.spread(row.original.stats);
  $("#quick-fix").textContent=c.exampleResult(row);
  $("#quick-range").textContent=c.exampleRange(row.original.stats,row.fixed.stats);
}
function next() {
  question=(question+1)%quick.original.samples.length;
  hero(quick);
}
function motion() {
  const button=$("#motion");
  const stopped=paused||still.matches||$("dialog").open;
  button.querySelector("span").textContent=still.matches?c.next:paused?c.play:c.pause;
  button.querySelector("path").setAttribute("d",still.matches?"M1 1L8 7L1 13Z M9 1H11V13H9Z":
    paused?"M1 1L11 7L1 13Z":"M1 1H4.5V13H1ZM7.5 1H11V13H7.5Z");
  $("#desk").classList.toggle("paused",stopped);
  $("#replay").textContent=still.matches||paused?c.step:playing?c.pauseGrowth:c.replay;
  clearTimeout(growth);
  if (!stopped && playing && watching && ready) growth=setTimeout(advance,step===0?1550:2250);
}
function advance() {
  step=(step+1)%examples.presets.length;
  exam.value=examples.presets[step].exam;
  if (step===examples.presets.length-1) playing=false;
  submit(true);
  motion();
}
function autoplay() {
  if (!watching || started || !ready || still.matches || paused) return;
  started=playing=true;
  motion();
}
function takeOver() {
  started=true;
  playing=false;
  motion();
}
function replay() {
  if (still.matches || paused) {takeOver(); advance();return;}
  if (playing&&!paused) {takeOver();return;}
  started=playing=true;
  step=0;
  paused=false;
  exam.value=examples.presets[0].exam;
  submit(true);
  motion();
}

function display(row) {
  current=row;
  const active=useFix?row.fixed:row.original;
  $(".book").classList.toggle("large",row.startPractice>=1000);
  $("#run-seed").textContent=c.seedLabel(row.seed);
  $("#route").textContent=c.newTest(row);
  $("#flag").textContent=c.fixFlag(row.pool);
  for (const [side,result] of [["#old",row.original],["#fixed",row.fixed]]) {
    $(side+" strong").textContent=c.count(result.repeated,row.startPractice);
    $(side+" .spread").textContent=result.stats?c.sweep(result.stats):
      row.pool>examples.sweepLimit?c.single:c.running;
    $(side+" .avg").textContent=result.stats?c.avg(result.stats):"";
  }
  const [i,a,j,b]=active.samples[0];
  for (const [el,label,n,pair] of [
    [$(".slip:first-child"),c.practice,i,a],[$(".slip:last-child"),c.test,j,b]
  ]) {
    el.querySelector("small").textContent=c.sample(label,n);
    el.querySelector("b").textContent=c.expression(pair);
  }
  $("#pair").classList.toggle("hit",active.repeated>0);
  $(".book").classList.toggle("patched",useFix);
  $(".pair-note").textContent=(!useFix && row.exam===row.startExam)?c.same:
    `${useFix?c.fixed:c.original} · ${active.repeated?c.match:c.distinct}`;
  $("#spoken").textContent=[c.newTest(row),c.seedLabel(row.seed),c.original,c.count(row.original.repeated,row.startPractice),
    c.fixed,c.count(row.fixed.repeated,row.startPractice),c.illustration(active.samples[0])].join(". ");
}
function slider(value, keepBounds=false) {
  const [first]=examples.presets;
  if (!keepBounds) {
    grow.min=value<first.exam?1:first.exam;
    grow.max=Math.max(examples.presets.at(-1).exam,value);
  }
  grow.value=value;
  grow.style.setProperty("--fill",100*(value-Number(grow.min))/(Number(grow.max)-Number(grow.min))+"%");
  for (const el of all("#presets button")) el.setAttribute("aria-pressed",Number(el.value)===value);
}
function notice(state,msg="") {
  $("#experiment").dataset.state=state;
  $("#notice").textContent=msg;
  $("#replay").disabled=!ready||state==="invalid";
  $("#fix").disabled=!ready||state==="invalid";
}
function submit(immediate=false, fromSlider=false) {
  clearTimeout(debounce);
  clearTimeout(statDelay);
  const id=++revision;
  const invalid=fields.filter(f=>f===seed?!/^[+-]?\d{1,4300}$/.test(f.value.trim()):
    !/^\d+$/.test(f.value.trim())||Number(f.value)<1);
  const size=Number(exam.value);
  const tooMany=Number(practice.value)+Math.max(size,examples.presets[0].exam)>examples.limit;
  fields.forEach(f=>f.setAttribute("aria-invalid",invalid.includes(f)||(!invalid.length&&tooMany&&f!==seed)));
  if (invalid.length || tooMany) {
    takeOver();
    return notice("invalid",invalid.length?c.invalid:c.limit(examples.limit));
  }
  slider(size,fromSlider);
  notice("working",c.running);
  if(!playing)step=Math.max(0,examples.presets.findLastIndex(item=>item.exam<=size));
  const settings={quick:false,seed:seed.value.trim(),practice:Number(practice.value),exam:size,stats:false};
  const send=()=>worker.postMessage({id,settings});
  if (immediate) send();
  else debounce=setTimeout(send,50);
}
function response({data}) {
  if(data.failed) return failed();
  if(data.ready) {
    const {seed,practice,exam}=examples.quick;
    worker.postMessage({id:"quick",settings:{seed,practice,exam,quick:true,stats:false}});
    return;
  }
  if(data.id==="quick") {
    if(data.error) return failed();
    const r=data.result;
    for (const k of ["original","fixed"]) {
      if (r[k].repeated!==examples.quick[k].repeated) return failed();
      r[k].stats=examples.quick[k].stats;
    }
    clearTimeout(readyTimeout);
    hero(r);
    activate(true);
    status(c.live,"ready");
    submit(true);
    autoplay();
    return;
  }
  if (data.id!==revision) return;
  if (data.error) {takeOver(); return notice("invalid",c.invalid);}
  const r=data.result;
  // Only the sweep is cached. The selected seed always runs in Python.
  const preset=examples.presets.find(x=>x.exam===r.exam && x.practice===r.practice);
  if (preset) for (const k of ["original","fixed"]) r[k].stats=preset[k].stats;
  display(r);
  notice("ready",r.pool>examples.sweepLimit?c.custom(examples.sweepLimit):"");
  if (!r.original.stats && r.pool<=examples.sweepLimit) {
    statDelay=setTimeout(()=>worker.postMessage({id:data.id,settings:{quick:false,
      seed:r.seed,practice:r.practice,exam:r.exam,stats:true}}),250);
  }
}
function status(msg,state) {
  $("#status").textContent=msg;
  $("main").dataset.state=state;
}
function activate(enabled) {
  ready=enabled;
  for (const el of all(".controls input,.controls button")) el.disabled=!enabled;
}
function failed() {
  clearTimeout(readyTimeout);
  clearTimeout(debounce);
  clearTimeout(statDelay);
  clearTimeout(growth);
  worker?.terminate();
  activate(false);
  reset();
  status(c.error,"error");
  notice("error",c.error);
  $("#retry").hidden=false;
}
function start() {
  $("#retry").hidden=true;
  status(c.recorded,"recorded");
  notice("loading",c.loading);
  activate(false);
  try {
    worker=new Worker(new URL("./worker.js",import.meta.url));
    readyTimeout=setTimeout(failed,30000);
    worker.onerror=failed;
    worker.onmessage=response;
  } catch { failed(); }
}
function reset() {
  const initial=examples.presets[0];
  practice.value=initial.practice;
  seed.value=initial.seed;
  exam.value=initial.exam;
  slider(initial.exam);
  display(initial);
}
function codeView(regression) {
  source=regression?test:patch;
  clearTimeout(copyTimer);
  $("#copy").textContent=c.copy;
  $("#code-help").textContent=regression?c.testHelp:c.patchHelp;
  $("#patch").setAttribute("aria-pressed",!regression);
  $("#regression").setAttribute("aria-pressed",regression);
  const code=$("code");
  code.replaceChildren();
  for (const line of source.trimEnd().split("\n")) {
    const span=document.createElement("span");
    span.className=line.startsWith("+")?"add":line.startsWith("-")?"remove":"";
    span.textContent=line+"\n";
    code.append(span);
  }
}
async function copyCode() {
  try { await navigator.clipboard.writeText(source); $("#copy").textContent=c.copied; }
  catch {
    // Copying rendered block spans can add extra blank lines to a diff.
    $("code").textContent=source;
    const range=document.createRange();
    range.selectNodeContents($("code"));
    const selection=getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    $("#copy").textContent=c.manual;
  }
  clearTimeout(copyTimer);
  copyTimer=setTimeout(()=>$("#copy").textContent=c.copy,2400);
}
async function init() {
  document.title=c.name;
  for(const el of all("[data-copy]")) el.textContent=c[el.dataset.copy];
  const files=await Promise.all(["examples.json","scene.svg","pool.diff","regression.py"].map(async path=>{
    const response=await fetch(path);
    if (!response.ok) throw Error(path);
    return response.text();
  }));
  examples=JSON.parse(files[0]);
  patch=files[2];test=files[3];
  const picture=new DOMParser().parseFromString(files[1],"image/svg+xml").documentElement;
  $("#desk").append(document.importNode(picture,true));
  sceneLayout();
  phone.addEventListener("change",sceneLayout);
  still.addEventListener("change",()=>{if(still.matches)takeOver(); motion();});
  $("#motion").onclick=()=>{
    if (still.matches) return next();
    paused=!paused;
    autoplay();
    motion();
  };
  $(".print").addEventListener("animationiteration",()=> {
    if(!paused && !still.matches && !$("dialog").open) next();
  });
  $("#intro").textContent=c.intro(examples.presets[0]);
  $("#seed-note").textContent=c.seedHelp+" "+c.custom(examples.sweepLimit);
  $("#cmd-counts").textContent=c.bothRuns(examples.quick);
  $("#cmd-range").textContent=c.spread(examples.quick.original.stats)+". "+c.cleanSeeds(examples.quick.original.stats);
  $("#cmd1").textContent=examples.commands[0];
  $("#cmd2").textContent=examples.commands[1];
  all(".commands").forEach(el=>{el.setAttribute("aria-haspopup","dialog");el.onclick=()=>{$("dialog").showModal();motion();};});
  $("#close").onclick=()=>$("dialog").close();
  $("dialog").onclose=motion;
  $("#revision").href="https://github.com/hud-evals/hud-python/tree/"+sha+"/cookbooks/fireworks-rl-training";
  $("#revision").title=c.reference;
  $("#revision").textContent=c.revision(sha.slice(0,7));
  $("#patch").onclick=()=>codeView(false);
  $("#regression").onclick=()=>codeView(true);
  $("#copy").onclick=copyCode;
  codeView(false);
  $("#presets").setAttribute("aria-label",c.presets);
  for(const r of examples.presets) {
    const b=document.createElement("button");
    b.value=r.exam;
    b.textContent=r.exam;
    b.setAttribute("aria-label",c.sizeButton(r.exam));
    b.onclick=()=>{takeOver(); exam.value=r.exam; submit(true);};
    $("#presets").append(b);
  }
  grow.setAttribute("aria-label",c.slide);
  seed.title=c.seedHelp;
  for (const f of fields) {
    f.setAttribute("aria-describedby","notice");
    f.onfocus=takeOver;
    f.oninput=()=>{takeOver();submit();};
    f.onkeydown=e=>{if(e.key==="Enter")submit(true);};
  }
  grow.onfocus=grow.onpointerdown=takeOver;
  grow.oninput=()=>{takeOver();exam.value=grow.value;submit(false,true);};
  $("#fix").onclick=()=>{
    takeOver();
    useFix=!useFix;
    $("#fix").setAttribute("aria-checked",useFix);
    display(current);
  };
  $("#replay").onclick=replay;
  $("#retry").onclick=start;
  $("main").hidden=false;
  hero(examples.quick);
  reset();
  motion();
  start();
  const observer=new IntersectionObserver(([entry])=>{
    watching=entry.intersectionRatio>=.45;
    autoplay();
    motion();
  },{threshold:[0,.45]});
  observer.observe($(".workbench"));
}

init().catch(()=>{$("main").textContent=c.bootError;$("main").hidden=false;});
