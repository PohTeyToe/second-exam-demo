import {copy as c} from "./copy.js";

const $=selector=>document.querySelector(selector);
function node(tag,kind,value) {
  const el=document.createElement(tag);
  el.className=kind;
  if (value!==undefined) el.textContent=value;
  return el;
}
function svg(tag,attrs) {
  const el=document.createElementNS("http://www.w3.org/2000/svg",tag);
  for (const [name,value] of Object.entries(attrs)) el.setAttribute(name,value);
  return el;
}

// The two strips show the whole short and resumed draws. The face below
// each strip enlarges the selected card from that run, in its own pile.
function strip(target,practice,exam,selected) {
  const total=practice+exam;
  const pitch=Math.min(40,358/total);
  const left=-pitch*total/2-6;
  const deck=$(target);
  deck.replaceChildren();
  for(let i=0;i<total;i++) {
    const x=left+i*pitch+(i>=practice?12:0);
    const back=svg("rect",{x,y:i===selected?-9:0,width:pitch-2,height:55,rx:Math.min(5,pitch/4),
      fill:i===selected?"white":i<practice?"#ea451b":"#007e70",
      stroke:"#302419","stroke-width":i===selected?3:1.5});
    deck.append(back);
  }
  const split=left+practice*pitch+5;
  deck.append(svg("path",{d:`M${split} -8v72`,stroke:"#261d15","stroke-width":3}));
}
export function opening(row,index) {
  const [i,a,j,b]=row.original.samples[index];
  // The live worker confirms the saved pair. Only animate a new selection.
  if ($("#scene").dataset.pair===String(index)) return;
  $("#scene").dataset.pair=index;
  $("#scene").classList.remove("show-pair");
  $("#scene").getBoundingClientRect();
  if (!document.body.classList.contains("paused")) $("#scene").classList.add("show-pair");
  $("#first-label").textContent=c.short;
  $("#second-label").textContent=c.resumed;
  $("#left-name").textContent=c.sample(c.practice,i);
  $("#right-name").textContent=c.sample(c.test,j);
  $("#left-sum").textContent=c.expression(a);
  $("#right-sum").textContent=c.expression(b);
  $("#scene").setAttribute("aria-label",c.illustration(row.original.samples[index]));
  strip("#first-strip",row.startPractice,row.startExam,i-1);
  strip("#second-strip",row.practice,row.exam,row.practice+j-1);
  // The two fanned backs and one face are already in the illustration.
  const edges=$("#stack-edges");
  if (!edges.childElementCount) {
    for(let i=row.exam-3;i>0;i--) edges.append(svg("rect",{
      width:350,height:452,x:0,y:i*2,rx:28,fill:"white",stroke:"#43332b","stroke-width":2
    }));
  }
}

function deck(el,p,n,length,scale,matches,from,initialCut) {
  el.replaceChildren();
  el.dataset.length=length;
  el.dataset.cut=p+n;
  el.setAttribute("aria-label",c.deck(length,p,n));
  el.nextElementSibling.textContent=length;
  const stock=node("div","stock");
  stock.classList.toggle("compact",scale>48);
  stock.style.width=100*length/scale+"%";
  stock.style.setProperty("--split-at",100*p/length+"%");
  // A proportional band replaces individual backs for large custom inputs.
  if (length<=136) {
    for(let i=0;i<length;i++) {
      const back=node("i",i<p?"practice":"test");
      if(matches.has(i+1)) back.classList.add("marked");
      if(from) {
        const original=from[i];
        back.dataset.from=original??"";
        back.style.setProperty("--slide",original?(original-i-1)*100+"%":"0%");
        back.style.setProperty("--lift",original?((i%4)-1)*5+"px":"-18px");
      }
      stock.append(back);
    }
  } else stock.classList.add("band");
  if(initialCut!==undefined) {
    const reserve=node("div","reserve");
    reserve.style.setProperty("--initial",100*initialCut/length+"%");
    reserve.style.left=100*(p+n)/length+"%";
    stock.append(reserve);
  }
  el.append(stock);
}

let key, page=0, previous, fixedOrder;
function faces(row,fixed) {
  const chosen=fixed?row.fixed:row.original;
  const list=$("#faces");
  const other=$("#other");
  const hits=chosen.repeated;
  list.replaceChildren();
  list.classList.toggle("separate",!hits);
  other.hidden=chosen.samples.length<=4;
  other.textContent=c.other(page?1:5,page?4:chosen.samples.length);
  let note;
  if(fixed) note=row.exam===row.startExam?c.identical:c.kept;
  else if(row.exam===row.startExam) note=c.identical;
  else note=row.exam>row.startExam?c.reshuffle:c.shorter;
  $("#deal-note").textContent=note;
  if(!hits) {
    const [i,a,j,b]=chosen.samples[0];
    for(const [name,pos,pair] of [[c.practice,i,a],[c.test,fixed?row.exam:j,fixed?chosen.lastTest:b]]) {
      const card=node("div","single-card");
      card.append(node("small","",c.sample(name,pos)),node("b","",c.expression(pair)));
      list.append(card);
    }
    return;
  }
  for(const [i,a,j] of chosen.samples.slice(page,page+4)) {
    const card=node("div","match-card");
    card.dataset.practice=i;
    card.dataset.test=j;
    card.setAttribute("role","img");
    card.setAttribute("aria-label",c.moves(i,a,j));
    const sum=node("b","",c.stacked(a));
    card.append(node("small","before",c.sample(c.practice,i)),sum,node("small","after",c.sample(c.test,j)));
    list.append(card);
  }
}

// Use the actual old and new deck indices. The source and destination rows
// can have different lengths, but both are drawn at the same scale.
export function dealMotion() {
  const root=$("#deals");
  root.classList.remove("dealing");
  if(document.body.classList.contains("paused")||matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const prior=$("#prior").getBoundingClientRect(),later=$("#later").getBoundingClientRect();
  const scale=Math.max(Number($("#prior").dataset.length),Number($("#later").dataset.length));
  const pitch=prior.width/scale;
  for(const [order,card] of Array.from(root.querySelectorAll(".match-card")).entries()) {
    const box=card.getBoundingClientRect();
    const x=box.x+box.width/2,y=box.y+box.height/2;
    const first=Number(card.dataset.practice)-.5;
    const second=previous.practice+Number(card.dataset.test)-.5;
    card.style.setProperty("--from-x",prior.left+pitch*first-x+"px");
    card.style.setProperty("--from-y",prior.top+prior.height/2-y+"px");
    card.style.setProperty("--to-x",later.left+pitch*second-x+"px");
    card.style.setProperty("--to-y",later.top+later.height/2-y+"px");
    card.style.setProperty("--mini-x",Math.min(0.32,Math.max(10,pitch)/box.width));
    card.style.setProperty("--mini-y",prior.height/box.height);
    card.style.setProperty("--lag",order*160+"ms");
  }
  root.classList.add("dealing");
}

export function deals(row,fixed,animate) {
  const next=[row.seed,row.practice,row.exam,fixed].join("/");
  if (key===next) return;
  key=next;
  page=0;
  const old=row.startPractice+row.startExam, now=row.practice+row.exam;
  const first=fixed?row.pool:old, second=fixed?row.pool:now;
  const scale=Math.max(first,second);
  const hits=fixed||!row.original.repeated?[]:row.original.samples;
  const identity=[row.seed,row.practice,row.pool].join("/");
  const cut=fixedOrder===identity?previous.practice+previous.exam:old;
  fixedOrder=fixed?identity:null;
  previous=row;
  $("#deals").classList.remove("dealing");
  $(".unused-key").hidden=!fixed;
  $(".marked-key").hidden=!hits.length || scale>136;
  deck($("#prior"),row.startPractice,row.startExam,first,scale,new Set(hits.map(h=>h[0])),null,fixed?old:undefined);
  deck($("#later"),row.practice,row.exam,second,scale,new Set(hits.map(h=>row.practice+h[2])),
    !fixed&&old!==now?row.original.fromPositions:null,fixed?cut:undefined);
  faces(row,fixed);
  if(animate) dealMotion();
}
export function nextFaces() {
  page=page?0:4;
  faces(previous,false);
  dealMotion();
}
