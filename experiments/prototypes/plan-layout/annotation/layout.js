"use strict";
window.layout = (()=>{
const $ = id => document.getElementById(id==="undo"?"layoutUndo":id);
const scene = $("scene");
const NS = "http://www.w3.org/2000/svg";
const catalog = {
  bed: ["Кровать", 160, 200, "M2 32H98M6 6H46V25H6ZM54 6H94V25H54Z"],
  sofa: ["Диван", 210, 90, "M12 95V28H88V95M50 28V95M2 28H98"],
  chair: ["Стул", 46, 50, "M3 22H97M8 3V18M92 3V18M15 35H85V86H15Z"],
  table: ["Стол", 120, 75, "M8 8H92V92H8Z"],
  wc: ["Унитаз", 40, 68, "M1 22H99M50 29C-3 29 5 93 50 93S103 29 50 29ZM44 10H56"],
  tub: ["Ванна", 75, 170, "M12 22Q12 6 50 6T88 22V78Q88 94 50 94T12 78ZM45 16H55"]
};
const blue = "#1464db", ink = "#263b56";
let original, signature, plan, selected, anchor, drag;
let tool="move", zoom=1, dirty=false;
let past=[], future=[];
const copy = value => structuredClone(value);
const dist = (a,b) => Math.hypot(a[0]-b[0], a[1]-b[1]);
const clamp = (x, max) => Math.max(0, Math.min(max,x));
function svg(tag, attrs, parent) {
  const node=document.createElementNS(NS,tag);
  for (const [k,v] of Object.entries(attrs)) node.setAttribute(k,v);
  parent.append(node);
  return node;
}
const icons={
  move:"M5 3 19 13 12 14 9 21Z",
  outline:"M4 4H20V20H4Z M2 2H6V6H2Z M18 2H22V6H18Z M2 18H6V22H2Z M18 18H22V22H18Z",
  measure:"M2 16 16 2 22 8 8 22Z M6 12 9 15 M10 8 12 10 M14 4 17 7",
  wall:"M4 20V4H20V10H10V20Z",
  eye:"M2 12Q12 -3 22 12Q12 27 2 12Z M15 12A3 3 0 1 1 9 12A3 3 0 1 1 15 12",
  hidden:"M3 3L21 21M2 12Q4 8 7 7M10 5Q17 4 22 12L19 16M5 15Q10 21 16 18",
  locked:"M5 10H19V21H5ZM8 10V7A4 4 0 0 1 16 7V10M12 14V17",
  open:"M5 10H19V21H5ZM8 10V7A4 4 0 0 1 16 7",
  undo:"M9 5 3 11 9 17M3 11H15Q21 11 21 18",
  redo:"M15 5 21 11 15 17M21 11H9Q3 11 3 18",
  rotate:"M5 8A8 8 0 1 1 4 15M5 3V9H11",
  remove:"M3 6H21M6 6 7 21H17L18 6M9 6V3H15V6M10 10V17M14 10V17"
};
function icon(button,key,label) {
  button.replaceChildren();
  button.title=label;
  button.setAttribute("aria-label",label);
  const el=svg("svg",{viewBox:"0 0 24 24",width:20,height:20,fill:"none",
    stroke:"currentColor","stroke-linecap":"round","stroke-linejoin":"round","stroke-width":1.7},button);
  svg("path",{d:icons[key]},el);
}
for(const button of document.querySelectorAll("[data-tool]"))
  icon(button,button.dataset.tool,button.textContent);
for(const id of ["undo","redo","rotate","remove"])icon($(id),id,$(id).title||$(id).textContent);
$("closeLayoutGuide").onclick=()=>$("layoutGuide").close();
$("openProject").onclick=()=>$("import").click();

const layerNames={Items:"Мебель",Walls:"Перегородки",Outline:"Контур",Photo:"Фото"};
const locks=new Set(["Photo"]);
function syncLayer(key) {
  const button=$("show"+key),locked=locks.has(key);
  icon(button,button.checked?"eye":"hidden", (button.checked?"Скрыть · ":"Показать · ")+layerNames[key]);
  button.setAttribute("aria-pressed",String(button.checked));
  button.parentElement.classList.toggle("muted",!button.checked);
  const lock=$("lock"+key);
  icon(lock,locked?"locked":"open",key==="Photo"?"Фото закреплено":(locked?"Разблокировать · ":"Закрепить · ")+layerNames[key]);
  lock.setAttribute("aria-pressed",String(locked));
  $("opacity").disabled=!$("showPhoto")?.checked;
}
function toolLayer(key) {
  return key==="wall"?"Walls":key==="outline"?"Outline":Object.hasOwn(catalog,key)?"Items":null;
}
for(const [key,name] of Object.entries(layerNames)){
  const row=document.createElement("div"), eye=document.createElement("button"),lock=document.createElement("button");
  const label=document.createElement("span");
  label.textContent=name;
  row.className="layer";
  eye.id="show"+key;eye.checked=true;
  lock.id="lock"+key;
  lock.disabled=key==="Photo";
  row.append(eye,label,lock);
  $("layers").append(row);
  eye.onclick=()=>{eye.checked=!eye.checked;syncLayer(key);mode("move");};
  lock.onclick=()=>{
    if(locks.has(key))locks.delete(key);else locks.add(key);
    syncLayer(key);mode("move");
  };
}
$("opacity").oninput=()=>{
  $("percent").textContent=$("opacity").value+"%";
  draw();
};
function itemGlyph(parent, kind, color) {
  const attrs={stroke:color, "stroke-width":1.6,"vector-effect":"non-scaling-stroke","stroke-linejoin":"round"};
  svg("rect",{x:1,y:1,width:98,height:98,rx:kind==="wc"?22:6,fill:"#f1f6ff",...attrs},parent);
  svg("path",{d:catalog[kind][3],fill:"none",...attrs},parent);
}
for (const [kind,[name]] of Object.entries(catalog)) {
  const b=document.createElement("button");
  b.dataset.tool=kind;
  b.title="Поставить на план · "+name;
  itemGlyph(svg("svg",{viewBox:"-6 -6 112 112"},b),kind,ink);
  b.setAttribute("aria-label",name);
  $("palette").append(b);
}
function download(name, text, mime) {
  const link=document.createElement("a");
  link.download=name;
  link.href=URL.createObjectURL(new Blob([text],{type:mime}));
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}
function record(before) {
  past.push(before);
  if(past.length>80) past.shift();
  future=[];
  dirty=true;
}
function change(action) {
  const before=copy(plan);
  action();
  record(before);
  draw();
}
function historyStep(from,to) {
  if(!from.length)return;
  to.push(plan);
  plan=from.pop();
  dirty=true;
  mode("move");
}
function mode(next) {
  tool=next; selected=anchor=drag=null;
  const layer=toolLayer(tool);
  if(layer){
    if(locks.has(layer))tool="move";
    else { $("show"+layer).checked=true; syncLayer(layer); }
  }
  draw();
}
function projectPoint(e) {
  const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(scene.getScreenCTM().inverse());
  return [clamp(p.x,plan.w),clamp(p.y,plan.h)];
}
function unit() {
  const px=scene.getScreenCTM()?.a;
  return px>0 ? 1/px : 1;
}
function nodeAt(point,attrs) {
  svg("circle",{cx:point[0],cy:point[1],r:5*unit(),fill:"white",stroke:blue,"stroke-width":1.6*unit(),...attrs},scene);
}
function render(root,interactive) {
  const {w,h,outline,walls,items,pxPerCm}=plan;
  root.replaceChildren();
  root.setAttribute("viewBox", [0,0,w,h].join(" "));
  if(interactive && $("showPhoto").checked)
    svg("image",{href:original,width:w,height:h,opacity:Number($("opacity").value)/100,"pointer-events":"none"},root);
  const stroke=Math.max(w,h)/420;
  if($("showOutline").checked) {
    const boundary=svg("g",{id:"boundary","pointer-events":tool==="outline"?"auto":"none"},root);
    svg("polygon",{points:outline.map(p=>p.join(",")).join(" "),fill:"#1363db", "fill-opacity":.04,
      stroke:blue,"stroke-width":stroke,"stroke-linejoin":"round","data-edge":"outline","pointer-events":tool==="outline"?"stroke":"none"},boundary);
  }
  if($("showWalls").checked) {
    const segments=svg("g",{id:"partitions","pointer-events":tool==="move"&&!locks.has("Walls")?"auto":"none"},root);
    walls.forEach(([a,b],i)=>{
      const active=interactive && selected?.kind==="wall" && selected.i===i;
      svg("line",{x1:a[0],y1:a[1],x2:b[0],y2:b[1],stroke:active?blue:ink,
        "stroke-width":pxPerCm?10*pxPerCm:stroke*2.7,"stroke-linecap":"round",
        "data-kind":"wall","data-index":i},segments);
    });
  }
  if($("showItems").checked) {
    const furnishings=svg("g",{id:"furniture","pointer-events":tool==="move"&&!locks.has("Items")?"auto":"none"},root);
    items.forEach((v,i)=>{
      const active=interactive && selected?.kind==="item" && selected.i===i;
      const scale=pxPerCm||Math.max(w,h)/1200;
      const g=svg("g",{"data-kind":"item","data-index":i,
        transform:"translate("+v.x+" "+v.y+") rotate("+v.angle+") scale("+v.width*scale/100+" "+v.depth*scale/100+") translate(-50 -50)"},furnishings);
      itemGlyph(g,v.kind,active?blue:ink);
    });
  }
  if(!interactive){
    for(const node of root.querySelectorAll("*")){
      for (const attr of ["pointer-events","data-index","data-kind","data-edge"])node.removeAttribute(attr);
    }
    return;
  }
  if(tool==="outline" && $("showOutline").checked){
    outline.forEach((p,i)=>nodeAt(p,{"data-kind":"vertex","data-index":i,
      fill:selected?.kind==="vertex" && selected.i===i?blue:"white"}));
  }
  if(selected?.kind==="wall" && $("showWalls").checked)
    walls[selected.i].forEach((p,j)=>nodeAt(p,{"data-kind":"endpoint","data-index":selected.i,"data-end":j}));
  if(anchor)nodeAt(anchor,{fill:blue});
}
function panel() {
  const item=selected?.kind==="item"?plan.items[selected.i]:null;
  $("selection").hidden=!selected;
  $("dimensions").hidden=$("rotate").hidden=!item;
  $("remove").disabled=selected?.kind==="vertex" && plan.outline.length<=3;
  if(item) {
    $("objectName").textContent=catalog[item.kind][0]+" · см";
    $("width").value=item.width;
    $("depth").value=item.depth;
  } else $("objectName").textContent=selected?.kind==="wall"?"Перегородка":"Вершина";
  $("hint").hidden=!anchor;
  $("hint").textContent=anchor?"Вторая точка":"";
  $("scaleLabel").textContent=plan.pxPerCm?Math.round(plan.pxPerCm*100)+" px/м":"Без масштаба";
  $("undo").disabled=!past.length;
  $("redo").disabled=!future.length;
  $("less").disabled=zoom<=1;
  $("more").disabled=zoom>=5;
  for(const b of document.querySelectorAll("[data-tool]")){
    b.disabled=locks.has(toolLayer(b.dataset.tool));
    b.setAttribute("aria-pressed",String(b.dataset.tool===tool));
  }
}
function draw() {
  if(!plan || $("editor").hidden)return;
  render(scene,true);
  panel();
}
function snap(point) {
  let nearest=point, best=10*unit();
  for(const p of plan.walls.flat()) {
    const d=dist(point,p);
    if(d<best){nearest=p;best=d;}
  }
  return nearest.slice();
}
function edgeAt(point) {
  let best=Infinity,index=0;
  plan.outline.forEach((a,i,arr)=>{
    const b=arr[(i+1)%arr.length],dx=b[0]-a[0],dy=b[1]-a[1];
    const t=clamp(((point[0]-a[0])*dx+(point[1]-a[1])*dy)/(dx*dx+dy*dy||1),1);
    const d=dist(point,[a[0]+t*dx,a[1]+t*dy]);
    if(d<best){best=d;index=i;}
  });
  return index;
}
function addSegment(p,e) {
  if(tool==="wall")p=snap(p);
  if(!anchor){anchor=p;draw();return;}
  if(tool==="wall" && e.shiftKey){
    const same=Math.abs(anchor[0]-p[0])>Math.abs(anchor[1]-p[1])?1:0;
    p[same]=anchor[same];
  }
  const length=dist(anchor,p);
  if(length<3*unit())return;
  if(tool==="measure"){
    $("centimeters").value="";
    $("ruler").dataset.length=length;
    $("ruler").showModal();
    $("centimeters").focus();
  } else {
    const start=anchor;
    anchor=null;
    change(()=>plan.walls.push([start,p]));
  }
}
scene.addEventListener("pointerdown",e=>{
  if(e.button!==0 || !e.isPrimary || drag)return;
  const p=projectPoint(e);
  if(p[0]===0||p[1]===0||p[0]===plan.w||p[1]===plan.h)return;
  if(tool==="wall"||tool==="measure"){addSegment(p,e);return;}
  if(catalog[tool]){
    const [,width,depth]=catalog[tool];
    change(()=>plan.items.push({kind:tool,x:p[0],y:p[1],width,depth,angle:0}));
    tool="move"; selected={kind:"item",i:plan.items.length-1}; draw();return;
  }
  const target=e.target.closest("[data-kind]")?.dataset;
  if(tool==="outline" && e.target.dataset.edge){
    const i=edgeAt(p)+1;
    selected={kind:"vertex",i};
    change(()=>plan.outline.splice(i,0,p));
    return;
  }
  if(!target){selected=null;draw();return;}
  const {kind,index,end}=target, i=Number(index);
  selected={kind:kind==="endpoint"?"wall":kind,i};
  if(kind!=="wall") {
    drag={kind,i,end:Number(end),p,before:copy(plan),id:e.pointerId};
    scene.setPointerCapture(e.pointerId);
  }
  draw();
});
scene.addEventListener("pointermove",e=>{
  if(!drag||drag.id!==e.pointerId)return;
  const p=projectPoint(e),{kind,i,end,before}=drag;
  if(kind==="item"){
    const old=before.items[i], v=plan.items[i];
    v.x=clamp(old.x+p[0]-drag.p[0],plan.w);
    v.y=clamp(old.y+p[1]-drag.p[1],plan.h);
  }
  if(kind==="vertex")plan.outline[i]=p;
  if(kind==="endpoint"){
    const old=before.walls[i][end];
    before.walls.forEach((line,n)=>line.forEach((v,j)=>{
      if(dist(v,old)<.00001)plan.walls[n][j]=p.slice();
    }));
  }
  render(scene,true);
});
function endDrag(e) {
  if(!drag || drag.id!==e.pointerId)return;
  const {before}=drag;
  if(e.type==="pointercancel" || plan.walls.some(([p,q])=>dist(p,q)<.1))plan=before;
  else if(JSON.stringify(plan)!==JSON.stringify(before))record(before);
  drag=null;
  draw();
}
scene.onpointerup=scene.onpointercancel=scene.onlostpointercapture=endDrag;
$("tools").onclick=e=>{
  const b=e.target.closest("[data-tool]");
  if(b)mode(b.dataset.tool);
};
$("rulerForm").onsubmit=e=>{
  e.preventDefault();
  const scale=Number($("ruler").dataset.length)/Number($("centimeters").value);
  $("ruler").close();
  change(()=>plan.pxPerCm=scale);
  mode("move");
};
$("cancel").onclick=()=>$("ruler").close();
$("ruler").onclose=()=>mode("move");
$("rotate").onclick=()=>change(()=>{
  const item=plan.items[selected.i];
  item.angle=(item.angle+90)%360;
});
$("remove").onclick=()=>{
  if(!selected)return;
  change(()=>{
    const list={item:plan.items,vertex:plan.outline,wall:plan.walls}[selected.kind];
    list.splice(selected.i,1);
    selected=null;
  });
};
for (const key of ["width","depth"]) $(key).onchange=e=>{
  if(!e.target.checkValidity() || !e.target.value){panel();return;}
  change(()=>plan.items[selected.i][key]=Number(e.target.value));
};
$("undo").onclick=()=>historyStep(past,future);
$("redo").onclick=()=>historyStep(future,past);
document.addEventListener("keydown",e=>{
  if($("editor").hidden || $("ruler").open || $("layoutGuide").open || e.target.matches("input,select,textarea"))return;
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="z"){
    e.preventDefault();$(e.shiftKey?"redo":"undo").click();
  }
  if(e.key==="Escape")mode("move");
  if(selected && ["Delete","Backspace"].includes(e.key))$("remove").click();
});

function resize(factor) {
  const board=scene.parentElement;
  const x=(board.scrollLeft+board.clientWidth/2)/zoom,y=(board.scrollTop+board.clientHeight/2)/zoom;
  zoom=Math.min(5,Math.max(1,zoom*factor));
  scene.style.width=scene.style.height=(100*zoom)+"%";
  board.scrollLeft=x*zoom-board.clientWidth/2;
  board.scrollTop=y*zoom-board.clientHeight/2;
  draw();
}
$("more").onclick=()=>resize(1.5);
$("less").onclick=()=>resize(1/1.5);
$("resetZoom").onclick=()=>resize(1/zoom);
new ResizeObserver(draw).observe(scene.parentElement);
$("save").onclick=()=>{
  if(!$("showOutline").checked && !($("showWalls").checked&&plan.walls.length) &&
    !($("showItems").checked&&plan.items.length))return alert("Нет видимых объектов.");
  const output=document.createElementNS(NS,"svg");
  render(output,false);
  output.setAttribute("width",plan.w);output.setAttribute("height",plan.h);
  download(row.id+".svg",new XMLSerializer().serializeToString(output),"image/svg+xml");
};
$("project").onclick=()=>{
  download(row.id+".json",JSON.stringify({version:1,signature,plan}),"application/json");
  dirty=false;
};
function validProject(v) {
  const inside=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&p[0]>=0&&p[1]>=0&&p[0]<=plan.w&&p[1]<=plan.h;
  const size=n=>Number.isFinite(n)&&n>=1&&n<=2000;
  return v.w===plan.w && v.h===plan.h && (v.pxPerCm===null||Number.isFinite(v.pxPerCm)&&v.pxPerCm>0) &&
    Array.isArray(v.outline) && v.outline.length>=3 && v.outline.every(inside) &&
    Array.isArray(v.walls) && v.walls.every(line=>Array.isArray(line)&&line.length===2&&line.every(inside)) &&
    Array.isArray(v.items) && v.items.every(o=>Object.hasOwn(catalog,o.kind)&&inside([o.x,o.y])&&
      size(o.width)&&size(o.depth)&&[0,90,180,270].includes(o.angle));
}
$("import").onchange=async e=>{
  const file=e.target.files[0];e.target.value="";
  if(!file)return;
  try {
    const current=signature;
    if(file.size>2000000)throw Error();
    const saved=JSON.parse(await file.text());
    if(signature!==current||$("editor").hidden)return;
    if(saved.signature!==signature||saved.version!==1||!validProject(saved.plan))throw Error();
    record(copy(plan));
    plan=saved.plan;
    mode("move");
  } catch {alert("Откройте JSON проекта, сохранённый для этого снимка.");}
};

// Each drawing is a local copy. No calls to the annotation store.
const projects=new Map();
function stash(){
  if(signature && (dirty || past.length || future.length))
    projects.set(signature,{plan,dirty,past,future});
}
function show(on){
  if(!row || (on && row.boundary.length<3))return;
  stash();
  $("editor").hidden=!on;
  document.querySelector("main > section").hidden=on;
  document.querySelector("main > aside").hidden=on;
  $("layoutMode").setAttribute("aria-pressed",String(on));
  $("reviewMode").setAttribute("aria-pressed",String(!on));
  if(!on){signature=null;fit();return;}
  signature=row.sha256;
  original="/photo/"+row.id;
  const [w,h]=row.size;
  const cached=projects.get(signature);
  plan=cached?.plan ?? {w,h,outline:copy(row.boundary),pxPerCm:null,walls:[],items:[]};
  past=cached?.past??[];
  future=cached?.future??[];
  dirty=cached?.dirty??false;
  locks.clear();locks.add("Photo");
  $("opacity").value=85;
  $("percent").textContent="85%";
  for(const key of Object.keys(layerNames)){$("show"+key).checked=true;syncLayer(key);}
  zoom=1;
  scene.style.width=scene.style.height="100%";
  scene.parentElement.scrollTo(0,0);
  mode("move");
}
function onPlan(r){
  $("layoutMode").disabled=r.boundary.length<3;
  if(!$("editor").hidden)show(!$("layoutMode").disabled);
}
$("layoutMode").onclick=()=>{if($("editor").hidden)show(true);};
$("reviewMode").onclick=()=>{if(!$("editor").hidden)show(false);};
if(row)onPlan(row);
return {onPlan,unsaved:()=>{
  if(signature&&dirty)return true;
  return [...projects].some(([key,p])=>key!==signature&&p.dirty);
}};
})();
