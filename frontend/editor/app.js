"use strict";
const $ = id => document.getElementById(id);
const scene = $("scene");
const NS = "http://www.w3.org/2000/svg";
const catalog = {
  cabinet:["Шкаф",150,60,"M33 0V100M67 0V100M1 1L32 99M34 1L66 99M68 1L99 99"],
  window:["Окно",140,18,"M0 26H100M0 74H100M0 50H100M50 26V74"],
  door:["Дверь",84,84,"M100 100V0M0 0A100 100 0 0 0 100 100"],
  sink:["Раковина",70,50,"M13 38Q13 29 22 29H78Q87 29 87 38V77Q87 86 78 86H22Q13 86 13 77ZM50 12V42M46 54a4 4 0 1 0 8 0a4 4 0 1 0 -8 0"],
  stove:["Плита",60,60,"M12 31a17 17 0 1 0 34 0a17 17 0 1 0 -34 0M57 31a14 14 0 1 0 28 0a14 14 0 1 0 -28 0M12 72a14 14 0 1 0 28 0a14 14 0 1 0 -28 0M51 70a18 18 0 1 0 36 0a18 18 0 1 0 -36 0"],
  plant:["Растение",52,52,"M50 50Q19 4 48 3Q69 8 50 50Q77 1 92 20Q101 38 50 50Q109 43 95 68Q86 81 50 50Q92 86 66 97Q49 98 50 50Q47 109 24 90Q9 75 50 50Q7 82 3 55Q2 36 50 50Q-1 31 15 14Q36 5 50 50Z"],
  bed: ["Кровать", 160, 200, "M2 32H98M1 41H99M77 41L99 59M6 6H46V25H6ZM54 6H94V25H54Z"],
  sofa: ["Диван", 210, 90, "M10 95V19H90V95M37 19V97M63 19V97M1 19H99"],
  chair: ["Стул", 46, 50, "M3 22H97M8 3V18M92 3V18M15 35H85V86H15Z"],
  table: ["Стол", 120, 75, "M8 8H92V92H8Z"],
  wc: ["Унитаз", 40, 68, "M1 22H99M50 29C-3 29 5 93 50 93S103 29 50 29ZM44 10H56"],
  tub: ["Ванна", 75, 170, "M12 22Q12 6 50 6T88 22V78Q88 94 50 94T12 78ZM45 16H55"]
};
const blue = "#397dff", ink = "#353538";
// A local, editable drawing in centimetres. No image or inference request.
function apartment() {
  const items=[];
  function add(kind,x,y,width,depth,angle=0) {
    items.push({kind,x,y,width,depth,angle});
  }
  add("window",277,90,172,26);
  add("window",689,90,219,26);
  add("window",1050,321,150,26,90);
  add("window",110,560,78,26,90);
  add("door",414,362,82,82,90);
  add("door",400,500,76,76,90);
  add("door",689,667,86,86,180);
  add("bed",220,261,176,202,270);
  add("table",148,145,48,48);
  add("table",148,378,48,48);
  add("cabinet",363,123,146,44);
  add("plant",411,218,52,52);
  add("tub",162,554,74,163);
  add("wc",254,607,43,65,180);
  add("sink",335,615,72,46);
  add("sofa",686,186,222,92);
  add("table",688,299,121,62);
  add("chair",840,255,69,76,90);
  add("plant",503,139,61,61);
  add("cabinet",595,485,181,32);
  add("cabinet",1008,182,162,59,90);
  add("stove",1008,177,58,61);
  add("cabinet",1008,549,290,59,90);
  add("sink",1008,531,76,59,90);
  add("table",842,531,84,146);
  for(const y of [491,571]){
    add("chair",772,y,44,44,270);
    add("chair",912,y,44,44,90);
  }
  add("cabinet",530,671,153,54);
  add("plant",933,652,57,57);
  return {w:1160,h:800,pxPerCm:1,items,
    outline:[[110,90],[1050,90],[1050,710],[438,710],[438,650],[110,650]],
    walls:[[[455,90],[455,321]],[[455,403],[455,456]],[[110,456],[455,456]],
      [[455,456],[455,505]],[[455,505],[719,505]],[[438,456],[438,462]],
      [[438,538],[438,650]]]};
}

function dimensions(root,outline,scale) {
  const xs=outline.map(p=>p[0]),ys=outline.map(p=>p[1]);
  const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y;
  function dimension(transform,length) {
    const g=svg("g",{transform,"pointer-events":"none"},root);
    svg("path",{d:`M0 -20V-56M${length} -20V-56M0 -42H${length/2-42}M${length/2+42} -42H${length}M-5 -37l10 -10M${length-5} -37l10 -10`,fill:"none",stroke:"#898c94","stroke-width":1.2},g);
    const label=svg("text",{x:length/2,y:-36,fill:"#535358","text-anchor":"middle","font-size":18},g);
    label.textContent=(length/scale/100).toFixed(2).replace(".",",")+" м";
  }
  dimension(`translate(${x} ${y})`,w);
  dimension(`translate(${x+w} ${y}) rotate(90)`,h);
}
let original, overlay, signature, plan, selected, anchor, drag;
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

  button.setAttribute("aria-label",label);
  const el=svg("svg",{viewBox:"0 0 24 24",width:20,height:20,fill:"none",
    stroke:"currentColor","stroke-linecap":"round","stroke-linejoin":"round","stroke-width":1.7},button);
  svg("path",{d:icons[key]||extraIcons[key]},el);
}
for(const button of document.querySelectorAll("[data-tool]"))
  icon(button,button.dataset.tool,button.textContent);
const extraIcons={
  upload:"M12 16V3M6 9l6-6 6 6M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5",
  download:"M12 3v13M6 10l6 6 6-6M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4",
  back:"M20 12H4m7-7-7 7 7 7",
  layers:"M2 8l10-5 10 5-10 5ZM2 12l10 5 10-5M2 16l10 5 10-5",
  sofa:"M5 12V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v4M6 15v-3a2 2 0 0 0-4 0v5a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v3ZM5 19v2m14-2v2"
};
for(const [id,key,label] of [
  ["upload","upload","Выбрать план"],["export","download","Экспорт"],
  ["reportButton","download"],["layerButton","layers"],["items","sofa"],["review","back"],
  ["undo","undo"],["redo","redo"],["remove","remove"],["rotate","rotate"]
]) {
  const button=$(id);
  icon(button,key,label||button.getAttribute("aria-label"));
  if(label) {
    const span=document.createElement("span");
    span.textContent=label;
    button.append(span);
  }
}
const narrow=matchMedia("(max-width:640px)");
function showLayers(visible){
  $("layerPanel").hidden=!visible;
  $("layerButton").setAttribute("aria-expanded",String(visible));
  draw();
}
$("layerButton").onclick=()=>showLayers($("layerPanel").hidden);
narrow.onchange=()=>showLayers(!narrow.matches);
showLayers(!narrow.matches);
const menus=document.querySelectorAll(".menu > [aria-controls]");
function closeMenus(except) {
  for(const b of menus) if(b!==except) {
    b.setAttribute("aria-expanded","false");
    $(b.getAttribute("aria-controls")).hidden=true;
  }
}
for(const b of menus) b.onclick=()=>{
  const panel=$(b.getAttribute("aria-controls"));
  closeMenus(b);
  panel.hidden=!panel.hidden;
  b.setAttribute("aria-expanded",String(!panel.hidden));
};
document.addEventListener("pointerdown",e=>{
  if(!e.target.closest(".menu"))closeMenus();
  if(narrow.matches&&!$("layerPanel").hidden&&!e.target.closest("#layerButton,#layerPanel")){
    showLayers(false);
  }
});
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeMenus();});
$("formats").onclick=()=>closeMenus();
$("downloads").onclick=()=>closeMenus();
$("restore").onclick=()=>$("import").click();
$("upload").onclick=()=>$("file").click();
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
  const preview=document.createElement("div");
  preview.className="layer-preview";
  preview.setAttribute("aria-hidden","true");
  if(key==="Photo"){
    const img=document.createElement("img");
    img.alt="";img.id="photoThumb";
    preview.append(img);
  }else{
    const thumb=svg("svg",{viewBox:"0 0 1 1",id:"thumb"+key},preview);
    svg("use",{href:"#"+({Items:"furniture",Walls:"partitions",Outline:"boundary"})[key]},thumb);
  }
  const label=document.createElement("span");
  label.textContent=name;
  row.className="layer";
  eye.id="show"+key;eye.checked=true;
  lock.id="lock"+key;
  lock.disabled=key==="Photo";
  row.id="layer"+key;
  row.append(eye,preview,label,lock);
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
function itemGlyph(parent,kind,color,dark) {
  const attrs={stroke:color,"stroke-width":dark?1.4:1,"vector-effect":"non-scaling-stroke","stroke-linejoin":"round"};
  const paper=dark?"#292b30":"#fcfbf7";
  if(kind==="door") {
    svg("path",{d:"M0 0H100",stroke:paper,"stroke-width":28},parent);
  } else if(kind!=="plant") {
    svg("rect",{x:1,y:1,width:98,height:98,rx:kind==="wc"?22:kind==="window"?0:6,
      fill:dark?"#36383e":kind==="window"?"#f5fcfc":"#fff",...attrs},parent);
  }
  if(kind==="door") {
    svg("path",{d:"M100 100V0H96V100Z",fill:"white",...attrs},parent);
    svg("path",{d:"M0 0A100 100 0 0 0 100 100",fill:"none",...attrs,"stroke-dasharray":"3 3"},parent);
    return;
  }
  const plant=kind==="plant" && !dark && color===ink;
  const water=["wc","sink","tub"].includes(kind);
  svg("path",{d:catalog[kind][3],...attrs,stroke:plant?"#9eb59f":color,
    fill:plant?"#e4efe0":water&&!dark?"#e8f9fa":"none"},parent);
}
for (const [kind,[name]] of Object.entries(catalog)) {
  const b=document.createElement("button");
  b.dataset.tool=kind;
  itemGlyph(svg("svg",{viewBox:"-6 -6 112 112"},b),kind,"currentColor",true);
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
  const endpoint=attrs["data-kind"]==="endpoint";
  const small=endpoint||tool==="wall";
  const center={cx:point[0],cy:point[1]};
  if(endpoint)svg("circle",{...center,r:6*unit(),fill:"transparent",...attrs},scene);
  svg("circle",{...center,r:(small?2:5)*unit(),fill:"white",stroke:blue,
    "stroke-width":(small?1:1.6)*unit(),...attrs,...(small?{fill:"none","pointer-events":"none"}:{})},scene);
}
function render(root,interactive) {
  const {w,h,outline,walls,items,pxPerCm}=plan;
  root.replaceChildren();
  const photo=interactive && $("showPhoto").checked;
  const demo=signature==="example-v1";
  const pad=interactive ? Math.max(w,h)*(demo ? .03 : .055) : 0;
  root.setAttribute("viewBox", [-pad,-pad,w+pad*2,h+pad*2].join(" "));
  if(interactive)scene.toggleAttribute("data-drawing",tool!=="move");
  svg("rect",{width:w,height:h,fill:demo?"#fcfbf7":"#fff","pointer-events":"none"},root);
  if(photo){
    svg("image",{href:original,width:w,height:h,opacity:Number($("opacity").value)/100,"pointer-events":"none"},root);
  }
  const stroke=Math.max(w,h)/420;
  if($("showOutline").checked) {
    const boundary=svg("g",{id:"boundary","pointer-events":tool==="outline"?"auto":"none"},root);
    svg("polygon",{points:outline.map(p=>p.join(",")).join(" "),fill:"none",
      stroke:photo?"#236dd6":"#515153",
      "stroke-width":demo?26:photo?stroke:stroke*2,"stroke-linejoin":demo?"miter":"round",
      "data-edge":"outline","pointer-events":tool==="outline"?"stroke":"none"},boundary);
    if(demo&&interactive&&pxPerCm)dimensions(root,outline,pxPerCm);
  }
  if($("showWalls").checked) {
    const segments=svg("g",{id:"partitions","pointer-events":tool==="move"&&!locks.has("Walls")?"auto":"none"},root);
    walls.forEach(([a,b],i)=>{
      const active=interactive && selected?.kind==="wall" && selected.i===i;
      svg("line",{x1:a[0],y1:a[1],x2:b[0],y2:b[1],stroke:active?blue:"#515153",
        "stroke-width":pxPerCm?10*pxPerCm:stroke*2.7,"stroke-linecap":demo?"square":"round",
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
      itemGlyph(g,v.kind,active?blue:ink,false);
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
  const activeLayer=({item:"Items",wall:"Walls",vertex:"Outline"})[selected?.kind]||toolLayer(tool);
  for(const key of Object.keys(layerNames)){
    $("layer"+key).classList.toggle("current",key===activeLayer);
    if(key!=="Photo")$("thumb"+key).setAttribute("viewBox",[0,0,plan.w,plan.h].join(" "));
  }
  $("selection").hidden=!selected;
  $("dimensions").hidden=$("rotate").hidden=!item;
  $("remove").disabled=selected?.kind==="vertex" && plan.outline.length<=3;
  if(item) {
    $("objectName").textContent=catalog[item.kind][0]+" · см";
    $("width").value=item.width;
    $("depth").value=item.depth;
  } else $("objectName").textContent=selected?.kind==="wall"?"Перегородка":"Вершина";
  $("fit").textContent=Math.round(zoom*100)+"%";
  $("sourceSize").textContent=plan.w+" × "+plan.h+" px";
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
const magnet=$("magnet");
try { magnet.checked=localStorage.getItem("pt-magnet")!=="off"; } catch {}
magnet.onchange=()=>{try {localStorage.setItem("pt-magnet",magnet.checked?"on":"off");}catch{}};
function alignFurniture(v,bypass=false){
  if(!magnet.checked||bypass||["door","window"].includes(v.kind))return;
  const span=Math.max(plan.w,plan.h), scale=plan.pxPerCm||span/1200;
  const half=[v.width*scale/2,v.depth*scale/2];
  const stroke=span/420;
  const tolerance=10*unit();
  let best=Infinity, match=null;
  function consider(a,b,thickness) {
    const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);
    if(length<3*unit())return;
    const tx=dx/length,ty=dy/length;
    const along=(v.x-a[0])*tx+(v.y-a[1])*ty;
    if(along<0||along>length)return;
    const direction=Math.atan2(dy,dx)*180/Math.PI;
    const quarter=Math.round((v.angle-direction)/90);
    const angle=(direction+90*quarter+360)%360;
    const radius=half[Math.abs(quarter)%2===0?1:0];
    const distance=(v.y-a[1])*tx-(v.x-a[0])*ty;
    const delta=Math.sign(distance)*(radius+thickness/2)-distance;
    if(!distance||Math.abs(delta)>tolerance||Math.abs(delta)>=best)return;
    const x=v.x-ty*delta,y=v.y+tx*delta;
    if(x<0||x>plan.w||y<0||y>plan.h)return;
    match={x,y,angle};best=Math.abs(delta);
  }
  if($("showWalls").checked)for(const [a,b] of plan.walls)
    consider(a,b,plan.pxPerCm?10*scale:stroke*2.7);
  if($("showOutline").checked)plan.outline.forEach((a,i,arr)=>
    consider(a,arr[(i+1)%arr.length],signature==="example-v1"?26:original?stroke:stroke*2));
  if(match)Object.assign(v,match);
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
  if(tool==="wall"||tool==="measure"){addSegment(p,e);return;}
  if(catalog[tool]){
    const [,width,depth]=catalog[tool];
    const item={kind:tool,x:p[0],y:p[1],width,depth,angle:0};
    alignFurniture(item,e.altKey);
    change(()=>plan.items.push(item));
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
    v.angle=old.angle;
    alignFurniture(v,e.altKey);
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
  if(e.type!=="pointerup" || plan.walls.some(([p,q])=>dist(p,q)<.1))plan=before;
  else if(JSON.stringify(plan)!==JSON.stringify(before))record(before);
  drag=null;
  draw();
}
scene.onpointerup=scene.onpointercancel=scene.onlostpointercapture=endDrag;
$("tools").onclick=e=>{
  const b=e.target.closest("button");
  if(b?.dataset.tool){closeMenus();mode(b.dataset.tool);}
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
  if($("editor").hidden || $("ruler").open || $("file").disabled || e.target.tagName==="INPUT")return;
  if(drag){
    if(e.key==="Escape"){
      const {id,before}=drag;
      drag=null;
      plan=before;
      if(scene.hasPointerCapture(id))scene.releasePointerCapture(id);
      draw();
    }
    if(e.metaKey||e.ctrlKey)e.preventDefault();
    return;
  }
  if((e.metaKey||e.ctrlKey)&&e.code==="KeyS"){
    e.preventDefault();$("project").click();return;
  }
  if((e.metaKey||e.ctrlKey)&&e.code==="KeyZ"){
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
$("fit").onclick=()=>resize(1/zoom);
$("more").onclick=()=>resize(1.5);
$("less").onclick=()=>resize(1/1.5);
window.addEventListener("resize",draw);
$("save").onclick=()=>{
  if(!$("showOutline").checked && !($("showWalls").checked&&plan.walls.length) &&
    !($("showItems").checked&&plan.items.length))return alert("Нет видимых объектов.");
  const output=document.createElementNS(NS,"svg");
  render(output,false);
  output.setAttribute("width",plan.w);output.setAttribute("height",plan.h);
  download("drawing.svg",new XMLSerializer().serializeToString(output),"image/svg+xml");
};
$("project").onclick=()=>{
  download("plantrace.json",JSON.stringify({version:1,signature,plan}),"application/json");
  dirty=false;
};
function validProject(v) {
  const inside=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&p[0]>=0&&p[1]>=0&&p[0]<=plan.w&&p[1]<=plan.h;
  const size=n=>Number.isFinite(n)&&n>=1&&n<=2000;
  return v.w===plan.w && v.h===plan.h && (v.pxPerCm===null||Number.isFinite(v.pxPerCm)&&v.pxPerCm>0) &&
    Array.isArray(v.outline) && v.outline.length>=3 && v.outline.every(inside) &&
    Array.isArray(v.walls) && v.walls.every(line=>Array.isArray(line)&&line.length===2&&line.every(inside)) &&
    Array.isArray(v.items) && v.items.every(o=>Object.hasOwn(catalog,o.kind)&&inside([o.x,o.y])&&
      size(o.width)&&size(o.depth)&&Number.isFinite(o.angle)&&o.angle>=0&&o.angle<360);
}
$("import").onchange=async e=>{
  const file=e.target.files[0];e.target.value="";
  if(file)await restore(file);
};
async function restore(file){
  if(!plan||$("editor").hidden)return;
  try {
    if(file.size>2000000)throw Error();
    const saved=JSON.parse(await file.text());
    if(saved.signature!==signature||saved.version!==1||!validProject(saved.plan))throw Error();
    record(copy(plan));
    plan=saved.plan;
    mode("move");
  } catch {alert("Откройте JSON проекта, сохранённый для этого снимка.");}
};
function section(id) {
  $("start").hidden=id!=="toStart";
  $("filename").hidden=id==="toStart"&&!original;
  $("toResult").disabled=!original;
  $("toEditor").disabled=!plan;
  for(const name of ["toStart","toResult","toEditor"]){
    if(name===id)$(name).setAttribute("aria-current","page");
    else $(name).removeAttribute("aria-current");
  }
  $("upload").hidden=id==="toStart";
  $("tryExample").textContent=plan&&(original||dirty)?"Продолжить в редакторе":"Открыть пример в редакторе";
}
function startPage(){
  section("toStart");
  for(const id of ["editor","result","layerButton","history","files","review"])$(id).hidden=true;
  $("status").textContent="";
}
$("toStart").onclick=startPage;
$("toResult").onclick=()=>editing(false);
$("toEditor").onclick=()=>editing(true);
$("pick").onclick=()=>$("file").click();
$("tryExample").onclick=()=>plan?editing(true):example();
const localDocker=["8874","8878"].includes(location.port)&&location.hostname==="127.0.0.1";
const hybrid=location.port==="8878";
$("engineName").textContent=hybrid?"CubiCasa + Trace":"Trace";
$("startModel").textContent=$("engineName").textContent+" · локальная обработка";
$("alternative").hidden=!localDocker;
$("alternative").href=hybrid?"http://127.0.0.1:8874/":"http://127.0.0.1:8878/";
$("alternative").textContent=hybrid?"Открыть Trace ↗":"Открыть CubiCasa + Trace ↗";
function editing(on) {
  section(on?"toEditor":"toResult");
  closeMenus();
  $("layerButton").hidden=$("editor").hidden=$("history").hidden=$("files").hidden=!on;
  $("review").hidden=!on||!original;
  $("result").hidden=on;
  $("openEditor").hidden=on||!plan;
  $("reports").hidden=!plan;
  $("status").textContent=on?"":reviewStatus;
  if(on)draw();
}
$("openEditor").onclick=()=>editing(true);
$("review").onclick=()=>editing(false);
$("toggle").onclick=()=>{
  const show=$("image").src===overlay;
  $("image").src=show?original:overlay;
  $("toggle").textContent=show?"Наложение":"Оригинал";
};
function resetDocument(next,name,key,photo) {
  if(original)URL.revokeObjectURL(original);
  original=photo;
  signature=key;
  plan=next;
  $("filename").textContent=name;
  dirty=false; past=[]; future=[]; zoom=1;
  locks.clear();locks.add("Photo");
  $("opacity").value=68;
  $("percent").textContent="68%";
  $("properties").open=false;
  if(photo)$("photoThumb").src=photo;
  else $("photoThumb").removeAttribute("src");
  $("fade").hidden=$("layerPhoto").hidden=!photo;
  for(const key of Object.keys(layerNames)){
    $("show"+key).checked=key!=="Photo"||!!photo;
    syncLayer(key);
  }
  scene.style.width=scene.style.height="100%";
  scene.parentElement.scrollTo(0,0);
  $("downloads").replaceChildren();
  $("image").removeAttribute("src");
  mode("move");
}
function replaceAllowed(){
  return !dirty||confirm("Закрыть проект без сохранения?");
}
let reviewStatus="";
function example() {
  if($("file").disabled||!replaceAllowed())return;
  resetDocument(apartment(),"Пример","example-v1",null);
  editing(true);
}
$("home").onclick=startPage;
$("home").title="К загрузке";$("home").setAttribute("aria-label","К загрузке");
async function load(file) {
  if(!file||$("file").disabled)return;
  if(!replaceAllowed())return;
  $("upload").disabled=$("file").disabled=true;
  $("status").textContent="Обработка…";
  document.querySelector("main").inert=$("flow").inert=$("home").disabled=true;
  $("history").inert=$("files").inert=$("review").inert=true;
  try {
    if(file.size>8388608)throw Error("Файл больше 8 МиБ");
    const buffer=await file.arrayBuffer();
    const hash=await crypto.subtle.digest("SHA-256",buffer);
    const key=Array.from(new Uint8Array(hash)).join("-");
    const response=await fetch(document.body.dataset.api,{method:"POST",body:file});
    const data=await response.json();
    if(!response.ok)throw Error(data.error);
    const {report,files}=data;
    const [w,h]=report.source_px;
    const retake=report.status==="retake";
    resetDocument(retake?null:{w,h,outline:copy(report.contour),pxPerCm:null,walls:copy(report.draft_walls||[]),items:[]},
                  file.name,key,URL.createObjectURL(file));
    reviewStatus=({ok:"Контур устойчив",review:"Нужна проверка",retake:"Переснимите лист"})[report.status];
    $("run").textContent="Запуск "+data.id;
    $("reason").textContent=report.reasons.join(". ");
    overlay="data:image/png;base64,"+files["overlay.png"];
    $("image").src=overlay;
    $("toggle").textContent="Оригинал";
    editing(false);
    if(retake)return;
    function add(name,url){
      const a=document.createElement("a");
      a.textContent=name;a.download=name;a.href=url;
      $("downloads").append(a);
    }
    add("plan.svg","data:image/svg+xml;base64,"+files["plan.svg"]);
    add("plan.json","data:application/json;charset=utf-8,"+encodeURIComponent(JSON.stringify(report,null,2)));
    add("overlay.png",overlay);
  }catch(err){
    $("status").textContent=err.message;
  }finally{
    $("file").disabled=$("upload").disabled=false;
    document.querySelector("main").inert=$("flow").inert=$("home").disabled=false;
    $("history").inert=$("files").inert=$("review").inert=false;
  }
}
$("file").onchange=e=>{const file=e.target.files[0];e.target.value="";load(file);};
const drop=document.querySelector("main");
drop.ondragover=e=>{e.preventDefault();drop.classList.add("over");};
drop.ondragleave=()=>drop.classList.remove("over");
drop.ondrop=e=>{e.preventDefault();drop.classList.remove("over");load(e.dataTransfer.files[0]);};
window.onbeforeunload=e=>{if(dirty){e.preventDefault();e.returnValue=true;}};
example();
if(localDocker)startPage();
