import {copy as c} from "./copy.js";

const $ = selector => document.querySelector(selector);
const fields = [$("#practice"), $("#exam"), $("#seed")];
const [practice, exam, seed] = fields;
const mode = $("#mode"), slider = $("#grow");
const still = matchMedia("(prefers-reduced-motion: reduce)");
const phone = matchMedia("(max-width: 680px)");
let cases, current, worker, timer, waiter;
let paused = false, question = 0, revision = 0, lastMode = "draw";
const cap = 100000;

function sceneLayout() {
  const narrow = phone.matches;
  $("#scene").setAttribute("viewBox", narrow ? "0 0 780 480" : "0 0 1120 354");
  $("#printer").setAttribute("transform", narrow ? "translate(268 0) scale(.82)" : "translate(410 10)");
  $("#yellow").setAttribute("transform", narrow ? "translate(25 190) rotate(-5 170 125)" : "translate(37 40) rotate(-7 170 125)");
  $("#white").setAttribute("transform", narrow ? "translate(399 190) rotate(5 170 125)" : "translate(736 40) rotate(6 170 125)");
}
function showQuestion() {
  const pair = current.samples[question];
  const [i, a, j, b] = pair;
  $("#left-name").textContent = `${c.practice}   ${c.item(i)}`;
  $("#right-name").textContent = `${c.test}   ${c.item(j)}`;
  $("#left-sum").textContent = c.expression(a);
  $("#right-sum").textContent = c.expression(b);
  $("#scene").setAttribute("aria-label", c.illustration(pair));
  $("#desk").classList.toggle("match", current.repeated > 0);
}
function next() {
  question = (question+1) % current.samples.length;
  showQuestion();
}
function motion() {
  const button = $("#motion");
  button.querySelector("span").textContent = still.matches ? c.next : paused ? c.play : c.pause;
  button.querySelector("path").setAttribute("d", still.matches ? "M1 1L8 7L1 13Z M9 1H11V13H9Z" :
    paused ? "M1 1L11 7L1 13Z" : "M1 1H4.5V13H1ZM7.5 1H11V13H7.5Z");
  button.disabled = still.matches && current.samples.length<2;
  $("#desk").classList.toggle("paused", paused);
}
function paint(r) {
  const [accent, rest] = c.result(r);
  $("h1 em").textContent = accent;
  $("h1 span").textContent = rest;
  $("#explain").textContent = c.description(r);
  $("#practice-label").textContent = r.mode === "quick" ? c.resumed : c.training;
  $("#original").textContent = c.original(r.startExam);
  $("#larger").textContent = c.larger(cases.draw.exam);
  current = r;
  question = 0;
  showQuestion();
  motion();
  for (const a of $("#scene").getAnimations({subtree:true})) a.currentTime = 0;
}
function setSlider(value) {
  const low=cases[mode.value].startExam;
  slider.min = value < low ? 1 : low;
  slider.max = Math.max(cases.draw.exam, value);
  slider.value = value;
  slider.style.setProperty("--fill", 100*(value-Number(slider.min))/(Number(slider.max)-Number(slider.min))+"%");
}
function preset(name) {
  const r = cases[name];
  lastMode = mode.value = r.mode;
  practice.value = r.practice;
  exam.value = r.exam;
  seed.value = r.seed;
  setSlider(r.exam);
}
function status(msg, state) {
  $("#status").textContent = msg;
  $("#status").title = state==="recorded" ? c.loading : "";
  $("main").dataset.state = state;
}
function submit(immediate=false) {
  clearTimeout(timer);
  const id = ++revision;
  const invalid = fields.filter(f => f === seed ?
    !/^[+-]?\d{1,4300}$/.test(f.value.trim()) : !/^\d+$/.test(f.value.trim()) || Number(f.value)<1);
  const tooMany = Number(practice.value) + Math.max(Number(exam.value),mode.value==="fixed" ? cases.draw.exam : cases[mode.value].startExam)>cap;
  fields.forEach(f => f.setAttribute("aria-invalid", invalid.includes(f) || (!invalid.length && tooMany && f!==seed)));
  if (invalid.length || tooMany) return status(invalid.length ? c.invalid : c.limit(cap), "invalid");
  setSlider(Number(exam.value));
  status(c.working,"working");
  const send = () => worker.postMessage({id, settings:{
    mode:mode.value,practice:Number(practice.value),exam:Number(exam.value),seed:seed.value.trim(),capacity:cases.draw.exam
  }});
  if (immediate) send();
  else timer = setTimeout(send, 65);
}
function activate(enabled) {
  for (const el of $("#controls").querySelectorAll("input,button,select")) el.disabled=!enabled;
}
function failed() {
  clearTimeout(waiter);
  clearTimeout(timer);
  worker?.terminate();
  activate(false);
  preset("draw");
  paint(cases.draw);
  status(c.error,"error");
  $("#retry").hidden=false;
}
function start() {
  $("#retry").hidden=true;
  status(c.recorded,"recorded");
  activate(false);
  try {
    worker = new Worker(new URL("./worker.js", import.meta.url));
    waiter = setTimeout(failed,30000);
    worker.onerror = failed;
    worker.onmessage = ({data}) => {
      if (data.failed) return failed();
      if (data.ready) {
        clearTimeout(waiter);
        activate(true);
        submit(true);
      } else if (data.id===revision) {
        if (data.error) return status(c.invalid, "invalid");
        paint(data.result);
        status(c.ready,"ready");
      }
    };
  } catch { failed(); }
}
async function init() {
  document.title=c.name;
  document.querySelectorAll("[data-copy]").forEach(el=>el.textContent=c[el.dataset.copy]);
  $("#source").title=c.sourceTitle;
  const [example, svg] = await Promise.all([fetch("examples.json"),fetch("scene.svg")]);
  cases = await example.json();
  const picture = new DOMParser().parseFromString(await svg.text(),"image/svg+xml").documentElement;
  $("#desk").append(document.importNode(picture,true));
  sceneLayout();
  phone.addEventListener("change",sceneLayout);
  still.addEventListener("change",motion);
  $("#motion").onclick=() => {
    if (still.matches) return next();
    paused=!paused;
    motion();
  };
  $("#printer .print").addEventListener("animationiteration",()=> {
    if (!paused && !still.matches) next();
  });
  for (const [name,text] of Object.entries(c.modes)) mode.add(new Option(text,name));
  mode.setAttribute("aria-label", c.scenario);
  practice.title=c.trainingHint;
  slider.setAttribute("aria-label",c.slide);
  fields.forEach(f=>{
    f.setAttribute("aria-describedby","status");
    f.addEventListener("input",()=>submit());
    f.addEventListener("keydown",event=>{
      if (event.key==="Enter") submit(true);
    });
  });
  mode.onchange=()=>{
    if (mode.value==="quick" || lastMode==="quick") {
      const s=seed.value;
      preset(mode.value);
      seed.value=s;
    }
    lastMode=mode.value;
    submit(true);
  };
  slider.oninput=()=>{
    exam.value=slider.value;
    submit();
  };
  $("#original").onclick=()=>{ exam.value=cases[mode.value].startExam; submit(true); };
  $("#larger").onclick=()=>{ exam.value=cases.draw.exam; submit(true); };
  $("#retry").onclick=start;
  preset("draw");
  $("main").hidden=false;
  paint(cases.draw);
  start();
}

init().catch(()=>{ $("main").textContent=c.bootError; $("main").hidden=false; });
