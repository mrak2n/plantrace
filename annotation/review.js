'use strict';
const $ = id => document.getElementById(id);
const canvas = $('canvas'), ctx = canvas.getContext('2d');
const eye=$('eye');
const fields = ['expected','split','apartment','series','source','edge','note'];
let rows=[], queue=[], fixed={}, row, image, edits=[], start, drag, point, zoom=1, dirty=false, busy=false;
let original=false, holding=false, eyePress=null, filterValue=$('filter').value;
let viewWidth=0, viewHeight=0, drawing=false, pendingMove=null;
let zoneEditing=false, boxPress=null, selectedBox=-1;
let wallPress=null, hoverEnd=null, snapTarget=null, cutStart=null;
const visible={boundary:true,unknown:true,walls:true,negative:true,photo:true};
const layerNames={boundary:'контур',unknown:'спорные зоны',walls:'стены',negative:'помехи',photo:'фото'};
const copy = v => structuredClone(v);
const probeColors={door:'#ad39e0',window:'#0085af',solid:'#795438'};
let describeTool=false, firstMark=null;
const tips = {
  joinMarks:'Выбери две точки одной двери или одного окна. Вместо пары останется точка посередине.',
  cutDoor:'Отметь два края двери на одной сплошной стене. В центре появится точка.',
  door:'Поставь одну точку в центре проёма. Alt отключает привязку к стене.',
  window:'Поставь одну точку в центре окна.',
  solid:'Поставь точку на сплошной стене вдали от дверей и окон.',
  boundary:'Тяни вершину или нажми на контур, чтобы добавить новую.',
  unknown:'Тяни за угол для изменения формы или за середину для переноса.',
  delete:'Нажми на точку, отрезок или рамку, чтобы удалить.',
  walls:'Проведи линию по штриху стены. Тяни за конец для правки. Alt отключает привязку.',
  negative:'Обведи надпись рамкой. Тяни за край для изменения размера.'
};
function canClear(){
  const mode=$('tool').value;
  return image&&!original&&!holding&&['boundary','walls','negative'].includes(mode)
    &&visible[mode]&&row[mode].length>0;
}
function message(text,error=false){
  if(error)$('manual').open=true;
  $('message').textContent=text;
  $('message').classList.toggle('error',error);
}
function options(){
  const f=$('filter').value;
  if(f==='review')return queue.map(id=>rows.find(r=>r.id===id));
  if(f==='extra')return rows.filter(r=>r.split!=='train'&&!queue.includes(r.id));
  return rows.filter(r=>!f || r.split===f || (f==='pending'&&!r.approved) || (f==='done'&&r.approved));
}
function list(){
  const items=options(),done=items.filter(r=>r.approved).length;
  $('total').textContent=done+' из '+items.length;
  $('count').setAttribute('aria-label','Проверено в текущем списке · '+$('total').textContent);
  $('progress').max=items.length||1;
  $('progress').value=done;
  $('list').replaceChildren(...items.map(r=>{
    const b=document.createElement('button');
    b.textContent=r.id;
    b.setAttribute('aria-label',r.id+' · '+(r.split==='reserve'?'Резерв':r.split)+' · '+(r.approved?'Проверено':r.version?'Есть правки':'Черновик'));
    const thumb=new Image();
    thumb.alt='';thumb.loading='lazy';thumb.src='/photo/'+r.id;
    b.prepend(thumb);
    if(r.id===row?.id)b.setAttribute('aria-current','true');
    const mark=document.createElement('span');mark.className='file-mark';
    mark.classList.toggle('edited',r.version>0&&!r.approved);mark.classList.toggle('accepted',r.approved);b.append(mark);b.classList.toggle('active',r.id===row?.id);
    b.onclick=()=>load(r);return b;
  }));
  if(!items.length)$('list').textContent='Нет планов';
  const i=items.findIndex(v=>v.id===row?.id);
  $('list').querySelector('.active')?.scrollIntoView({block:'nearest',inline:'nearest'});
  $('prev').disabled=i<=0;$('next').disabled=i>=items.length-1;
}
function ready(){
  if(!row)return;
  const retake=row.expected==='retake', train=row.split==='train';
  const accepted=row.approved&&!dirty;
  const shapeReady=retake ? !row.boundary.length : row.boundary.length>=3;
  const outline=accepted||($('checked').checked&&shapeReady);
  const balcony=retake||!!row.balcony;
  const groups=accepted||$('groups').checked;
  $('outlineTitle').textContent=retake?'Качество снимка':train?'Стены и помехи':'Граница квартиры';
  $('checkLabel').textContent=retake?'Нужна пересъёмка':train?(row.probes.length?'Стены, помехи и метки проёмов проверены':'Стены и помехи проверены'):'Синий контур верный';
  $('checked').disabled=accepted||!shapeReady||!image;
  $('groups').disabled=accepted||!image;
  $('balconyLabel').hidden=retake;
  $('compareNumber').textContent=retake?'2':'3';
  for(const button of document.querySelectorAll('[data-balcony]')){
    button.setAttribute('aria-pressed',String(row.balcony===button.dataset.balcony));
  }
  const steps=[['outlineStep',outline],['balconyLabel',balcony],['duplicatesStep',groups]];
  let pending=true;
  for(const [id,done] of steps){
    $(id).classList.toggle('done',done);
    $(id).classList.toggle('active',pending&&!done);
    if(!done)pending=false;
  }
  $('draft').disabled=busy||!dirty||!image;
  eye.disabled=busy||!image;
  $('undo').disabled=!edits.length||original||holding;
  $('clear').disabled=!canClear();
  const need=!image?'Загружаю снимок…':
    !row.edge.trim()?'Укажи особенность в данных плана.':
    row.split==='reserve'?'Выбери dev или blind в данных плана.':
    !shapeReady?'Обведи всю квартиру по внешним стенам.':
    !outline?(retake?'Проверь, нужна ли пересъёмка.':train?'Сверь стены и помехи.':'Проверь контур.'):
    !balcony?'Укажи, где балкон, или выбери «Нет».':
    !groups?'Сравни планы и проверь повторы.':'';
  $('approve').disabled=busy||accepted||!!need;
  $('approve').setAttribute('aria-description',accepted?'Проверено':need);
  $('state').className=dirty?'edited':accepted?'accepted':'';
  $('state').textContent=dirty?'Есть правки':accepted?'Проверен':row.version?'Сохранён':'Черновик';
  message(busy?'Сохраняю…':accepted?'':
    row.approved&&dirty?'Сохранение черновика снимет подтверждение.':
    (!row.edge.trim()||row.split==='reserve')?need:'');
}
function changed(what='shape'){
  if(!dirty&&row.approved)$('checked').checked=$('groups').checked=false;
  dirty=true;
  if(what==='shape'||what==='expected')$('checked').checked=false;
  if(['apartment','series','source','split'].includes(what))$('groups').checked=false;
  ready();
}
function setView(showOriginal){
  original=showOriginal;
  const plain=original||holding;
  canvas.style.cursor='';
  eye.classList.toggle('plain',plain);
  eye.setAttribute('aria-label',plain?'Показать разметку':'Скрыть разметку');
  canvas.classList.toggle('viewing',plain);
  for(const b of document.querySelectorAll('[data-mode]'))b.disabled=plain||(b.dataset.mode==='unknown'&&!zoneEditing);
  $('undo').disabled=plain||!edits.length;
  $('clear').disabled=!canClear();
  draw();
}
function hasMarkPair(){
  return ['door','window'].some(kind=>row.probes.filter(m=>m[0]===kind).length>=2);
}
function legend(){
  const plain=original||holding;
  $('lineKey').hidden=row.expected==='retake';
  $('zoneKey').hidden=!row.unknown.length;
  $('wallKey').hidden=$('noiseKey').hidden=row.split!=='train';
  const mode=$('tool').value;
  const layer=mode==='cutDoor'?'walls':mode;
  const opening=mode==='cutDoor'||mode==='joinMarks'||Object.hasOwn(probeColors,mode);
  $('joinMarks').hidden=mode!=='joinMarks'&&!hasMarkPair();
  const hidden=visible[layer]===false;
  const hint=$(opening?'openingHint':'modeHint');
  $(opening?'modeHint':'openingHint').hidden=true;
  hint.hidden=plain||(!describeTool&&!hidden);
  const label=hidden?'Слой «'+layerNames[layer]+'» скрыт.':
    mode==='joinMarks'&&firstMark!==null?'Выбери второй край того же проёма. Esc отменяет выбор.':
    mode==='cutDoor'&&cutStart?'Укажи второй край двери на той же стене.':tips[mode];
  const selected=mode==='negative'&&selectedBox>=0;
  $('clear').setAttribute('aria-label',selected?'Удалить выбранную рамку':'Очистить слой');
  $('clear').title=$('clear').getAttribute('aria-label');
  if(hint.textContent!==label)hint.textContent=label;
  $('viewHint').textContent=plain?'Оригинал':'';
  for(const eyeButton of document.querySelectorAll('[data-eye]'))eyeButton.disabled=plain;
}
function layerControls(){
  for(const b of document.querySelectorAll('[data-eye]')){
    const key=b.dataset.eye;
    b.setAttribute('aria-pressed',String(visible[key]));
    b.setAttribute('aria-label',(visible[key]?'Скрыть ':'Показать ')+layerNames[key]);
  }
  const mode=$('tool').value;
  for(const b of document.querySelectorAll('[data-mode]')){
    b.setAttribute('aria-pressed',String(b.dataset.mode===mode&&visible[mode]!==false));
  }
  $('clear').disabled=!canClear();
}
// Both the catalog and /save may omit empty optional layers.
function editableRow(record){
  const next=copy(record);
  next.probes??=[];
  next.unknown??=[];
  return next;
}
function load(r){
  if(!r||busy||(dirty&&!confirm('Перейти без сохранения правок?')))return false;
  clearTimeout(previewTimer);previewBody=null;
  cancelGesture();row=editableRow(r);
  $('snapControl').hidden=$('openings').hidden=row.split!=='train';$('openings').open=false;
  zoom=1;edits=[];dirty=false;start=drag=point=null;image=null;
  for(const key in visible)visible[key]=true;
  if(row.split==='reserve'&&['review','extra'].includes($('filter').value))row.split='blind';
  $('metadata').open=$('extras').open=false;
  $('manual').parentElement.scrollTop=0;
  drawing=row.boundary.length<3;
  pendingMove=eyePress=null;holding=false;
  for(const name of ['walls','negative'])document.querySelector('[data-mode='+name+']').hidden=row.split!=='train';
  $('title').textContent=row.id;$('size').textContent=row.size.join(' × ')+' px';
  for(const name of fields)$(name).value=row[name];
  $('split').disabled=!!fixed[row.id];$('split').querySelector('[value=train]').disabled=!fixed[row.id];
  $('checked').checked=$('groups').checked=row.approved;
  setMode('boundary');setView(false);legend();
  message('');
  list();ready();$('list').querySelector('.active')?.scrollIntoView({block:'nearest',inline:'nearest'});
  canvas.width=1;canvas.height=1;canvas.style.width='1px';canvas.style.height='1px';
  const photo=new Image();
  const requested=row;
  photo.onload=()=>{if(row===requested){image=photo;fit();ready()}};
  photo.onerror=()=>{if(row===requested)message('Не удалось открыть оригинал',true)};
  photo.src='/photo/'+r.id;
  $('photoThumb').src=photo.src;
  return true;
}
function fit(){
  if(!image)return;
  const box=$('viewport'),[w,h]=row.size;
  const scale=Math.min((box.clientWidth-24)/w,(box.clientHeight-24)/h)*zoom;
  viewWidth=Math.max(1,Math.round(w*scale));viewHeight=Math.max(1,Math.round(h*scale));
  const ratio=Math.min(window.devicePixelRatio||1,2,Math.sqrt(12000000/(viewWidth*viewHeight)));
  canvas.width=Math.round(viewWidth*ratio);canvas.height=Math.round(viewHeight*ratio);
  canvas.style.width=viewWidth+'px';canvas.style.height=viewHeight+'px';
  ctx.setTransform(canvas.width/viewWidth,0,0,canvas.height/viewHeight,0,0);
  $('minus').disabled=zoom<=1;$('plus').disabled=zoom>=5;
  $('fit').setAttribute('aria-label','Вписать в окно · '+Math.round(100*zoom)+'%'); draw();
}
function previewLayers(){
  const [w,h]=row.size;
  const paths={
    boundary:[row.boundary],
    walls:row.walls,
    negative:row.negative.map(corners),
    unknown:row.unknown.map(corners)
  };
  for(const [key,lines] of Object.entries(paths)){
    const thumb=$('thumb-'+key);
    if(thumb.closest('.layer').hidden)continue;
    const d=lines.filter(line=>line.length).map(line=>
      'M'+line.map(p=>p.join(',')).join('L')+(key==='walls'?'':'Z')).join(' ');
    thumb.setAttribute('viewBox',[-w*.05,-h*.05,w*1.1,h*1.1].join(' '));
    let path=thumb.firstChild;
    if(!path){
      path=document.createElementNS('http://www.w3.org/2000/svg','path');
      path.setAttribute('vector-effect','non-scaling-stroke');
      thumb.append(path);
    }
    if(path.getAttribute('d')!==d)path.setAttribute('d',d);
  }
}
let previewBody=null, previewTimer;
function previewCounts(){
  const hint=$('strokeHint');
  const body=JSON.stringify({id:row.id,walls:row.walls,negative:row.negative});
  if(body===previewBody)return;
  previewBody=body;
  clearTimeout(previewTimer);
  hint.textContent='Проверяю примеры для Trace…';
  hint.classList.remove('error');
  previewTimer=setTimeout(async()=>{
    try{
      const response=await fetch('/preview',{method:'POST',headers:{'Content-Type':'application/json'},body});
      const result=await response.json();
      if(body!==previewBody)return;
      if(!response.ok)throw Error(result.error||'Проверка недоступна');

      hint.textContent=result.warning||'Примеры Trace · стены '+result.walls+' · помехи '+result.negative;
      hint.classList.toggle('error',!!result.warning);
    }catch(error){
      if(body!==previewBody)return;
      hint.textContent=error.message;
      hint.classList.add('error');
      previewBody=null;
    }
  },400);
}
function draw(){
  if(!image)return;
  const w=viewWidth,h=viewHeight,s=w/row.size[0],t=h/row.size[1];
  if(visible.photo||original||holding)ctx.drawImage(image,0,0,w,h);
  else ctx.clearRect(0,0,w,h);
  const hint=$('strokeHint');
  hint.hidden=row.split!=='train'||!['walls','negative'].includes($('tool').value);
  if(!hint.hidden&&!wallPress&&!boxPress&&!start)previewCounts();
  $('probesCount').textContent=row.probes.length;
  legend();
  previewLayers();
  if(original||holding)return;
  function line(points,color,closed=false,fine=false){
    ctx.beginPath();
    for(const [x,y] of points)ctx.lineTo(x*s,y*t);
    if(closed){ctx.closePath();ctx.fillStyle=color+'16';ctx.fill()}
    ctx.strokeStyle='#ffffffb0';ctx.lineWidth=fine?2.5:4;ctx.stroke();
    ctx.strokeStyle=color;ctx.lineWidth=fine?1.4:2;ctx.stroke();
  }
  function marker([x,y]){
    // A hollow mark only on the active endpoint. Capture radius is independent.
    ctx.beginPath();ctx.arc(x*s,y*t,2,0,Math.PI*2);
    ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.stroke();
    ctx.strokeStyle='#db5200';ctx.lineWidth=1;ctx.stroke();
  }
  function dot([x,y],color){
    ctx.beginPath();ctx.arc(x*s,y*t,4.2,0,Math.PI*2);
    ctx.fillStyle=color;ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=1.5;ctx.stroke();
  }
  function rect([x,y,u,v],c){line([[x,y],[u,y],[u,v],[x,v]],c,true)}
  const zones=$('tool').value==='unknown';
  if(visible.unknown){
    ctx.setLineDash([5,4]);
    for(const box of row.unknown)line(corners(box),'#ae8000',true);
    ctx.setLineDash([]);
  }
  if(row.split==='train'){
    if(visible.negative)for(const [i,box] of row.negative.entries()){
      const current=i===selectedBox&&$('tool').value==='negative';
      const bounds=current&&boxPress?.preview?boxPress.preview:box;
      rect(bounds,'#be2374');
      if(current){
        const [l,u,r,b]=bounds;
        for(const v of corners(bounds))dot(v,'#be2374');
        if((r-l)*s>36)for(const y of [u,b])dot([(l+r)/2,y],'#be2374');
        if((b-u)*t>36)for(const x of [l,r])dot([x,(u+b)/2],'#be2374');
      }
    }
    if(visible.walls)for(const [i,wall] of row.walls.entries()){
      const current=wallPress?.preview?.get(i);
      const active=!!current||(!wallPress&&!start&&hoverEnd?.i===i);
      line(current||wall,active?'#ba3700':'#e9610c',false,$('tool').value==='walls');
    }
  }
  if(visible.boundary){
    line(row.boundary,'#0060fa',true);
    if(['boundary','delete'].includes($('tool').value))for(const vertex of row.boundary)dot(vertex,'#0060fa');
  }
  if(zones&&visible.unknown)for(const box of row.unknown)for(const corner of corners(box))dot(corner,'#ae8000');
  for(const [kind,x,y] of row.probes)dot([x,y],probeColors[kind]);
  if(firstMark!==null){
    const [kind,x,y]=row.probes[firstMark];
    ctx.beginPath();ctx.arc(x*s,y*t,7,0,Math.PI*2);
    ctx.strokeStyle=probeColors[kind];ctx.lineWidth=1.5;ctx.stroke();
  }
  if(cutStart){
    if(point){ctx.setLineDash([3,3]);line([cutStart.p,point],'#ad39e0',false,true);ctx.setLineDash([])}
    marker(cutStart.p);
  }else if(start&&$('tool').value==='negative'){
    if(point)rect([...start,...point],'#be2374');
    dot(start,'#be2374');
  }else if(start){
    if(point)line([start,point],'#e9610c',false,true);
    marker(start);
  }else if(hoverEnd&&!wallPress&&visible.walls&&$('tool').value==='walls'){
    marker(row.walls[hoverEnd.i][hoverEnd.end]);
  }
  if(snapTarget&&visible.walls){
    const [x,y]=snapTarget;
    if($('tool').value==='door'){
      ctx.beginPath();ctx.arc(x*s,y*t,4,0,Math.PI*2);
      ctx.strokeStyle=probeColors.door;ctx.lineWidth=1.5;ctx.stroke();
    }else{
      ctx.strokeStyle='#005fcb';ctx.lineWidth=1;ctx.strokeRect(x*s-3,y*t-3,6,6);
    }
  }
}
function pos(e){
  const b=canvas.getBoundingClientRect();
  return row.size.map((v,k)=>Math.min(v-1,Math.max(0,Math.round(v*(k?e.clientY-b.top:e.clientX-b.left)/(k?b.height:b.width)))));
}
function distance([x,y],[a,b],[u,v]=[a,b]){
  const X=u-a,Y=v-b, q=Math.max(0,Math.min(1,((x-a)*X+(y-b)*Y)/(X*X+Y*Y||1)));
  return Math.hypot(x-a-X*q,y-b-Y*q)*viewWidth/row.size[0];
}
// Keep unedited rectangles in their original form. Only a drag creates a quadrilateral.
function corners(box){
  if(Array.isArray(box[0]))return box;
  const [x,y,u,v]=box;
  return [[x,y],[u,y],[u,v],[x,v]];
}
function side([x,y],[u,v],[a,b]){
  return (u-x)*(b-y)-(v-y)*(a-x);
}
function zoneAt(p){
  if(!visible.unknown||!zoneEditing)return null;
  for(const [index,box] of row.unknown.entries()){
    const points=corners(box);
    const corner=points.findIndex(v=>distance(p,v)<10);
    if(corner>=0||points.some((v,i)=>distance(p,v,points[(i+1)%4])<6)||
       points.every((v,i)=>side(v,points[(i+1)%4],p)>=0)){
      return {index,corner,points,origin:p};
    }
  }
  return null;
}
function movedZone({points,corner,origin},p){
  const delta=p.map((value,k)=>{
    const coords=(corner<0?points:[points[corner]]).map(v=>v[k]);
    return Math.max(-Math.min(...coords),Math.min(value-origin[k],row.size[k]-1-Math.max(...coords)));
  });
  const result=points.map((v,i)=>corner<0||i===corner?v.map((c,k)=>c+delta[k]):v);
  return result.every((v,i)=>side(v,result[(i+1)%4],result[(i+2)%4])>0)?result:null;
}
function before(what='shape'){
  edits.push(copy({boundary:row.boundary,unknown:row.unknown,walls:row.walls,negative:row.negative,probes:row.probes,expected:row.expected,drawing,what}));
  if(edits.length>80)edits.shift();changed(what);
}
// All hit distances are in screen pixels. Commit each drag as a single undo step.
function boxAt([x,y]){
  const sx=viewWidth/row.size[0],sy=viewHeight/row.size[1];
  for(let i=row.negative.length-1;i>=0;i--){
    const [l,t,r,b]=row.negative[i];
    const px=Math.min(7,(r-l)*sx/4),py=Math.min(7,(b-t)*sy/4);
    if((l-x)*sx>px||(x-r)*sx>px||(t-y)*sy>py||(y-b)*sy>py)continue;
    const h=Math.abs(l-x)*sx<=px?'w':Math.abs(r-x)*sx<=px?'e':'';
    const v=Math.abs(t-y)*sy<=py?'n':Math.abs(b-y)*sy<=py?'s':'';
    return {i,edge:v+h,box:row.negative[i]};
  }
  return null;
}
function adjustedBox({box,edge,origin},[x,y]){
  const [l,t,r,b]=box,[w,h]=row.size;
  const dx=x-origin[0],dy=y-origin[1];
  if(!edge){
    const u=Math.max(-l,Math.min(w-1-r,dx)),v=Math.max(-t,Math.min(h-1-b,dy));
    return [l+u,t+v,r+u,b+v];
  }
  return [edge.includes('w')?Math.max(0,Math.min(l+dx,r-1)):l,
          edge.includes('n')?Math.max(0,Math.min(t+dy,b-1)):t,
          edge.includes('e')?Math.min(w-1,Math.max(r+dx,l+1)):r,
          edge.includes('s')?Math.min(h-1,Math.max(b+dy,t+1)):b];
}
function removeBox(){
  if(selectedBox<0||boxPress||busy||original||holding)return;
  before();row.negative.splice(selectedBox,1);
  cancelGesture();draw();ready();
}
function cancelGesture(){
  wallPress=hoverEnd=snapTarget=cutStart=firstMark=null;
  selectedBox=-1;boxPress=null;
  start=point=null;
}
function finishBox(p){
  if(!start||start[0]===p[0]||start[1]===p[1])return;
  const [x,y]=start,[u,v]=p;
  before();
  row.negative.push([Math.min(x,u),Math.min(y,v),Math.max(x,u),Math.max(y,v)]);
  cancelGesture();selectedBox=row.negative.length-1;draw();ready();
}
function nearestEnd(p,radius){
  let hit=null,best=Infinity,length=Infinity;
  for(const [i,wall] of row.walls.entries()){
    for(const [end,v] of wall.entries()){
      const d=distance(p,v);
      if(d>=radius)continue;
      // At a junction favour the segment under the pointer. On an exact
      // tie the shorter segment has less room to grab away from the node.
      const cost=d+distance(p,...wall);
      const size=distance(...wall);
      if(cost<best||(cost===best&&size<length)){
        hit={i,end};best=cost;length=size;
      }
    }
  }
  return hit;
}
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1];
function projectToWall(p,[a,b]){
  const dx=b[0]-a[0],dy=b[1]-a[1];
  const t=Math.max(0,Math.min(1,((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));
  return {p:[Math.round(a[0]+t*dx),Math.round(a[1]+t*dy)],t};
}
function wallTarget(p,e,avoid=[],skip=new Set()){
  snapTarget=null;
  if(!$('snapWalls').checked||e.altKey||wallPress?.free)return p;
  let best=e.pointerType==='touch'?11:6;
  for(const [i,wall] of row.walls.entries()){
    if(skip.has(i))continue;
    const foot=projectToWall(p,wall).p;
    for(const q of [...wall,foot]){
      if(avoid.some(v=>same(v,q)))continue;
      // Do not pull a short return back onto the line it started from.
      if(avoid.some(v=>distance(v,...wall)<1)&&!same(q,p))continue;
      const d=distance(p,q);
      // Prefer the shared vertex over a projection a few pixels up the same wall.
      if(d<best){best=d;snapTarget=q}
      if(q!==foot&&d<4)break;
    }
  }
  return snapTarget||p;
}
// A door is one labelled sample. A gap is a virtual continuation only for
// positioning the sample — its wall segments must stay separate.
function doorTarget(p,e){
  if(e.altKey||!visible.walls||!$('snapWalls').checked)return null;
  const radius=e.pointerType==='touch'?14:9;
  let best=radius, target=null;
  const ends=[];
  const maxGap=Math.max(...row.size)*.18;
  for(const wall of row.walls){
    const foot=projectToWall(p,wall).p,d=distance(p,foot);
    if(d<best){best=d;target=foot}
    for(const k of [0,1]){
      const a=wall[k],b=wall[1-k];
      const dx=a[0]-b[0],dy=a[1]-b[1],len=Math.hypot(dx,dy);
      if(!len||Math.hypot(a[0]-p[0],a[1]-p[1])>maxGap)continue;
      const ux=dx/len,uy=dy/len;
      const offset=Math.abs((p[0]-a[0])*uy-(p[1]-a[1])*ux);
      if(offset*viewWidth/row.size[0]<radius+3)ends.push({a,ux,uy});
    }
  }
  let gap=null,cost=Infinity;
  for(const {a,ux,uy} of ends){
    for(const {a:b,ux:vx,uy:vy} of ends){
      const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy);
      if(length<2||length>maxGap||dx*ux+dy*uy<.96*length||dx*vx+dy*vy>-.96*length)continue;
      const foot=projectToWall(p,[a,b]).p;
      const d=distance(p,foot);
      if(d>=radius||d>best+1)continue;
      const center=[Math.round((a[0]+b[0])/2),Math.round((a[1]+b[1])/2)];
      const score=d+.05*distance(p,center);
      if(score>=cost||row.walls.some(line=>distance(center,...line)<1))continue;
      gap=center;cost=score;
    }
  }
  return gap||target;
}
function finishWall(raw,e){
  if(!start||same(start,raw))return;
  const p=wallTarget(raw,e,[start]);
  if(same(start,p))return;
  if(!row.walls.some(([a,b])=>(same(start,a)&&same(p,b))||(same(start,b)&&same(p,a)))){
    before();row.walls.push([start,p]);
  }
  cancelGesture();draw();ready();
}
function moveEnd({hit,origin},e){
  const p=pos(e),old=row.walls[hit.i][hit.end];
  const raw=old.map((v,k)=>Math.max(0,Math.min(row.size[k]-1,v+p[k]-origin[k])));
  const ends=new Map([[hit.i,hit.end]]);
  if($('snapWalls').checked&&!e.altKey){
    row.walls.forEach((wall,i)=>wall.forEach((v,k)=>{if(same(v,old))ends.set(i,k)}));
  }
  const fixed=Array.from(ends,([i,k])=>row.walls[i][1-k]);
  const next=wallTarget(raw,e,fixed,ends);
  const changes=new Map();
  if(same(old,next)||fixed.some(v=>same(v,next)))return changes;
  for(const [i,k] of ends){
    const line=row.walls[i].slice();
    line[k]=next;
    changes.set(i,line);
  }
  return changes;
}
function releaseWall(e){
  const down=wallPress;
  if(e.type!=='pointerup'){cancelGesture();draw();return}
  const moved=Math.hypot(e.clientX-down.x,e.clientY-down.y);
  if(down.hit){
    if(moved<2){start=row.walls[down.hit.i][down.hit.end];point=null}
    else{
      const changes=moveEnd(down,e);
      if(changes.size){
        before();
        for(const [i,line] of changes)row.walls[i]=line;
        ready();
      }
    }
  }else if(moved>=2)finishWall(pos(e),e);
  wallPress=hoverEnd=snapTarget=null;
  draw();
}
function joinMarks(p){
  let index=null,best=10;
  row.probes.forEach(([kind,x,y],i)=>{
    if(kind==='solid'||(firstMark!==null&&kind!==row.probes[firstMark][0]))return;
    const d=distance(p,[x,y]);
    if(d<best){best=d;index=i}
  });
  if(index===null)return;
  if(firstMark===null||index===firstMark){
    firstMark=index===firstMark?null:index;
    draw();return;
  }
  const [kind,x,y]=row.probes[firstMark];
  const [,u,v]=row.probes[index];
  const center=[Math.round((x+u)/2),Math.round((y+v)/2)];
  if(row.probes.some(([,a,b],i)=>i!==firstMark&&i!==index&&same(center,[a,b]))){
    message('В центре уже стоит точка.',true);return;
  }
  before();
  row.probes[firstMark]=[kind,...center];
  row.probes.splice(index,1);
  firstMark=null;
  if(!hasMarkPair())setMode(kind,true);
  draw();ready();
}
function cutDoor(p){
  let index=cutStart?.index;
  if(index==null){
    let best=10;
    row.walls.forEach((wall,i)=>{
      const d=distance(p,...wall);
      if(d<best){best=d;index=i}
    });
  }
  const wall=row.walls[index];
  if(!wall||distance(p,...wall)>10)return;
  const edge=projectToWall(p,wall);
  if(!cutStart){cutStart={...edge,index};point=null;draw();return}
  const [left,right]=cutStart.t<edge.t?[cutStart.p,edge.p]:[edge.p,cutStart.p];
  if(same(left,right))return;
  const center=left.map((n,k)=>Math.round((n+right[k])/2));
  if(same(center,left)||same(center,right)){
    message('Для точки двери нужен хотя бы один пиксель внутри проёма.',true);return;
  }
  const inside=row.probes.filter(([,x,y])=>distance([x,y],left,right)<2);
  if(inside.some(([kind])=>kind!=='door')){
    message('В проёме есть метка другого класса. Сначала проверь её.',true);return;
  }
  const parts=[[wall[0],left],[right,wall[1]]].filter(([a,b])=>!same(a,b));
  before();
  row.walls.splice(index,1,...parts);
  if(!inside.length)row.probes.push(['door',...center]);
  cancelGesture();draw();ready();
}
$('snapWalls').onchange=()=>{snapTarget=null;draw()};
canvas.onpointerdown=e=>{
  if(!image||busy||original||holding||drag!=null||e.button!==0||!e.isPrimary)return;
  const p=pos(e),tool=$('tool').value,poly=row.boundary;
  if(visible[tool]===false||wallPress||boxPress)return;
  if(tool==='joinMarks'&&row.split==='train'){joinMarks(p);return}
  if(tool==='cutDoor'){
    if(visible.walls&&row.split==='train')cutDoor(p);
    return;
  }
  if(tool==='walls'){
    if(row.split!=='train')return;
    if(start){finishWall(p,e);return}
    const hit=e.altKey?null:nearestEnd(p,e.pointerType==='touch'?12:6);
    wallPress={id:e.pointerId,x:e.clientX,y:e.clientY,origin:p,hit,free:e.altKey};
    if(!hit){start=wallTarget(p,e);point=null}
    canvas.setPointerCapture(e.pointerId);
    draw();return;
  }
  if(tool==='negative'){
    if(row.split!=='train')return;
    if(start){finishBox(p);return}
    const hit=boxAt(p);
    selectedBox=hit?.i??-1;
    if(!hit){start=p;point=null}
    boxPress={id:e.pointerId,x:e.clientX,y:e.clientY,origin:p,...hit};
    canvas.setPointerCapture(e.pointerId);
    draw();return;
  }
  const idx=visible.boundary?poly.findIndex(v=>distance(p,v)<10):-1;
  const nearLine=visible.boundary&&poly.some((v,i)=>distance(p,v,poly[(i+1)%poly.length])<8);
  if(tool==='unknown'||(tool==='boundary'&&!drawing&&idx<0&&!nearLine)){
    const hit=zoneAt(p);
    if(hit){
      setMode('unknown');drag=hit;pendingMove=p;canvas.setPointerCapture(e.pointerId);
      return;
    }
    if(tool==='unknown')return;
  }
  if(Object.hasOwn(probeColors,tool)&&row.split==='train'){
    const at=tool==='door'?(doorTarget(p,e)||p):p;
    snapTarget=null;
    if(row.probes.some(([,x,y])=>distance(at,[x,y])<5)){draw();return}
    before();row.probes.push([tool,...at]);draw();ready();return;
  }
  if(tool==='delete'){
    const hit=row.probes.findIndex(([,x,y])=>distance(p,[x,y])<9);
    if(hit>=0){before();row.probes.splice(hit,1);draw();ready();return}
    let wall=-1,nearest=8;
    row.walls.forEach((w,i)=>{
      const d=distance(p,...w);
      if(d<nearest){nearest=d;wall=i}
    });
    const box=row.negative.findIndex(([a,b,c,d])=>a<=p[0]&&p[0]<=c&&b<=p[1]&&p[1]<=d);
    if(idx>=0){before();poly.splice(idx,1);drawing=poly.length<3}
    else if(row.split==='train'&&visible.walls&&wall>=0){before();row.walls.splice(wall,1)}
    else if(row.split==='train'&&visible.negative&&box>=0){before();row.negative.splice(box,1)}
  }else if(tool==='boundary'){
    if(row.expected==='retake'){message('Для пересъёмки контур недоступен.',true);return}
    if(drawing&&idx===0&&poly.length>=3){drawing=false;draw();ready();return}
    if(idx>=0){drag=idx;pendingMove=p;canvas.setPointerCapture(e.pointerId)}
    else if(drawing){before();poly.push(p)}
    else{
      const k=poly.findIndex((v,i)=>distance(p,v,poly[(i+1)%poly.length])<8);
      if(k<0)return;
      before();poly.splice(k+1,0,p);
    }
  }
  draw();if(dirty)ready();
};
canvas.onpointermove=e=>{
  if(!e.isPrimary||!image||busy||original||holding)return;
  if(wallPress?.hit&&wallPress.id===e.pointerId){
    wallPress.preview=moveEnd(wallPress,e);draw();return;
  }
  if(boxPress?.box&&boxPress.id===e.pointerId){
    boxPress.preview=adjustedBox(boxPress,pos(e));draw();return;
  }
  if(drag!=null){
    const p=pos(e);
    if(pendingMove&&distance(p,pendingMove)<2)return;
    if(typeof drag==='object'){
      const zone=movedZone(drag,p);
      if(!zone)return;
      if(pendingMove){
        if(zone.every(([x,y],i)=>x===drag.points[i][0]&&y===drag.points[i][1]))return;
        before('unknown');pendingMove=null;
      }
      row.unknown[drag.index]=zone;
    }else{
      if(pendingMove){before();pendingMove=null}
      row.boundary[drag]=p;
    }
    draw();
  }else if(cutStart){
    point=projectToWall(pos(e),row.walls[cutStart.index]).p;draw();
  }else if(start){point=$('tool').value==='walls'?wallTarget(pos(e),e,[start]):pos(e);draw()}
  else{
    const tool=$('tool').value,p=pos(e);
    if(tool==='door'){
      const at=doorTarget(p,e);
      if((!at&&snapTarget)||(at&&(!snapTarget||!same(at,snapTarget)))){snapTarget=at;draw()}
      return;
    }
    if(tool==='walls'){
      const hit=visible.walls&&!e.altKey?nearestEnd(p,6):null;
      if(hit?.i!==hoverEnd?.i||hit?.end!==hoverEnd?.end){hoverEnd=hit;draw()}
      return;
    }
    if(tool==='negative'){
      const hit=visible.negative&&boxAt(p);
      canvas.style.cursor=hit?(hit.edge?hit.edge+'-resize':'move'):'crosshair';
      return;
    }
    const onBlue=tool==='boundary'&&visible.boundary&&row.boundary.some(v=>distance(p,v)<10);
    const hit=tool==='unknown'||(tool==='boundary'&&!drawing&&!onBlue)?zoneAt(p):null;
    canvas.style.cursor=onBlue||hit?.corner>=0?'grab':hit?'move':tool==='unknown'?'default':'';
  }
};
canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>{
  if(e.pointerId===wallPress?.id){releaseWall(e);return}
  drag=pendingMove=null;
  if(e.pointerId!==boxPress?.id)return;
  const down=boxPress;
  boxPress=null;
  if(e.type!=='pointerup'){cancelGesture();draw();return}
  const moved=Math.hypot(e.clientX-down.x,e.clientY-down.y);
  if(down.box){
    const next=adjustedBox(down,pos(e));
    if(moved>=2&&next.some((value,k)=>value!==down.box[k])){
      before();row.negative[down.i]=next;ready();
    }
    draw();return;
  }
  if(moved>=4)finishBox(pos(e));
};
$('undo').onclick=()=>{
  if(start||wallPress||boxPress||cutStart||firstMark!==null){cancelGesture();draw();return}
  if(edits.length&&drag==null){
    const {drawing:wasDrawing,what,...snapshot}=edits.pop();
    drawing=wasDrawing;Object.assign(row,snapshot);$('expected').value=row.expected;
    cancelGesture();changed(what);draw();
  }
};
$('clear').onclick=()=>{
  const tool=$('tool').value;
  if(!canClear()||wallPress||boxPress)return;
  if(tool==='negative'&&selectedBox>=0){removeBox();return}
  if(row[tool].length&&confirm('Очистить выбранный слой? Правку можно отменить.')){before();cancelGesture();row[tool]=[];if(tool==='boundary')drawing=true;start=null;draw();ready()}
};
function setMode(mode,explicit=false){
  if(mode==='unknown'&&!zoneEditing)return;
  describeTool=explicit;
  if(mode==='cutDoor')visible.walls=true;
  if(Object.hasOwn(visible,mode))visible[mode]=true;
  canvas.style.cursor='';
  cancelGesture();
  if(!$('message').classList.contains('error'))message('');
  $('tool').value=mode;$('tip').textContent=tips[mode];
  layerControls();draw();
}
for(const b of document.querySelectorAll('[data-mode]'))b.onclick=()=>setMode(b.dataset.mode,true);
for(const b of document.querySelectorAll('[data-eye]'))b.onclick=()=>{
  const layer=b.dataset.eye;
  visible[layer]=!visible[layer];
  snapTarget=null;
  if(visible[$('tool').value]===false||(!visible.walls&&cutStart))cancelGesture();
  layerControls();draw();
};
$('help').onclick=()=>$('guide').showModal();
$('dismiss').onclick=()=>$('guide').close();
$('compare').onclick=()=>{
  function preview(r,figure=document.createElement('figure')){
    const img=new Image(), caption=document.createElement('figcaption');
    img.alt=r.id;img.loading='lazy';img.src='/photo/'+r.id;
    caption.textContent=r.id+(r.split==='train'?' · обучение':'');
    figure.replaceChildren(img,caption);
    return figure;
  }
  preview(row,$('current'));
  const rest=rows.filter(r=>r.id!==row.id);
  rest.sort((a,b)=>Number(b.split==='train')-Number(a.split==='train'));
  $('others').replaceChildren(...rest.map(r=>{
    const button=document.createElement('button');
    const figure=preview(r);
    button.append(...figure.childNodes);
    button.setAttribute('aria-label','Сравнить с '+r.id);
    button.onclick=()=>{
      preview(r,$('candidate'));
      $('candidate').hidden=$('backGallery').hidden=false;
      $('others').hidden=true;
      $('current').parentElement.classList.add('paired');
      $('backGallery').focus();
    };
    return button;
  }));
  galleryGrid();
  $('gallery').showModal();$('others').scrollTop=0;
};
function galleryGrid(){
  $('current').parentElement.classList.remove('paired');
  $('candidate').hidden=$('backGallery').hidden=true;
  $('others').hidden=false;
}
$('backGallery').onclick=$('candidate').onclick=galleryGrid;
$('closeGallery').onclick=()=>$('gallery').close();
$('gallery').onclose=()=>{$('current').replaceChildren();$('others').replaceChildren()};
// Show the other view immediately. A tap keeps it, a hold only previews it.
eye.onpointerdown=e=>{
  if(eye.disabled||!e.isPrimary||e.button!==0||eyePress||holding||drag!=null)return;
  eye.setPointerCapture(e.pointerId);
  eyePress={id:e.pointerId,at:e.timeStamp,previous:original};
  setView(!original);
};
function cancelEye(){
  if(!eyePress)return;
  const {previous}=eyePress;
  eyePress=null;setView(previous);
}
eye.onpointerup=e=>{
  if(e.pointerId!==eyePress?.id)return;
  const b=eye.getBoundingClientRect();
  const inside=e.clientX>=b.left&&e.clientX<=b.right&&e.clientY>=b.top&&e.clientY<=b.bottom;
  if(!inside||e.timeStamp-eyePress.at>=280)cancelEye();
  else eyePress=null;
};
eye.onpointercancel=eye.onlostpointercapture=e=>{if(e.pointerId===eyePress?.id)cancelEye()};
eye.oncontextmenu=e=>e.preventDefault();
eye.onclick=e=>{
  // Mouse and touch already switched on pointerdown. Preserve keyboard and assistive clicks.
  if(e.detail===0&&!eyePress&&!holding&&drag==null)setView(!original);
};
canvas.addEventListener('pointermove',e=>{
  if(e.pointerType!=='mouse'||original||holding)return;
  const dx=4*(e.offsetX/viewWidth-.5),dy=2*(e.offsetY/viewHeight-.5);
  $('pupil').setAttribute('transform',`translate(${dx.toFixed(1)} ${dy.toFixed(1)})`);
});
canvas.onpointerleave=()=>{
  $('pupil').removeAttribute('transform');
  if(hoverEnd||snapTarget){hoverEnd=snapTarget=null;draw()}
};
const release=()=>{if(holding){holding=false;setView(original)}};
window.addEventListener('blur',()=>{cancelEye();release()});
document.addEventListener('keyup',e=>{if(e.code==='Space')release()});
document.addEventListener('keydown',e=>{
  if(eyePress){if(e.key==='Escape')cancelEye();return}
  if($('guide').open || $('gallery').open || e.target.matches('input,textarea,select') || busy)return;
  if(['Backspace','Delete'].includes(e.key)&&selectedBox>=0&&$('tool').value==='negative'){
    e.preventDefault();removeBox();return;
  }
  if(e.code==='Space'&&(e.target===eye||!e.target.matches('button,summary'))&&!original&&drag==null){
    e.preventDefault();if(!e.repeat){holding=true;setView(false)}return;
  }
  if(e.key==='Escape'&&drag==null){
    const mode=$('tool').value, partial=!!cutStart||firstMark!==null;
    cancelGesture();
    if((mode==='cutDoor'||mode==='joinMarks')&&!partial)setMode('walls');
    else if(mode==='unknown'||Object.hasOwn(probeColors,mode))setMode('boundary');
    else draw();
  }
  if(wallPress||boxPress)return;
  if(e.key==='ArrowRight'&&drag==null)$('next').click();
  if(e.key==='ArrowLeft'&&drag==null)$('prev').click();
  if((e.metaKey||e.ctrlKey)&&e.code==='KeyZ'){e.preventDefault();$('undo').click()}
});
function magnify(next,x,y){
  if(!image||wallPress||boxPress||drag!=null)return;
  const viewport=$('viewport'),box=viewport.getBoundingClientRect();
  x??=box.left+viewport.clientWidth/2;y??=box.top+viewport.clientHeight/2;
  const old=canvas.getBoundingClientRect();
  const u=(x-old.left)/old.width,v=(y-old.top)/old.height;
  zoom=Math.min(5,Math.max(1,next));fit();
  const current=canvas.getBoundingClientRect();
  viewport.scrollBy(current.left+u*current.width-x,current.top+v*current.height-y);
}
canvas.addEventListener('wheel',e=>{
  if(!e.altKey||!e.deltaY)return;
  e.preventDefault();
  magnify(zoom*Math.exp(-Math.sign(e.deltaY)*Math.min(.25,Math.abs(e.deltaY)*.005)),e.clientX,e.clientY);
},{passive:false});
$('plus').onclick=()=>magnify(zoom+.5);
$('minus').onclick=()=>magnify(zoom-.5);
$('fit').onclick=()=>magnify(1);
new ResizeObserver(fit).observe($('viewport'));
$('prev').onclick=()=>{const v=options();load(v[v.findIndex(r=>r.id===row.id)-1])};
$('next').onclick=()=>{const v=options();load(v[v.findIndex(r=>r.id===row.id)+1])};
$('filter').onchange=()=>{
  const v=options();
  if(!v.length){$('filter').value=filterValue;message('В этом списке пока нет планов.');return}
  if(!load(v.find(r=>r.id===row.id)||v[0])){$('filter').value=filterValue;return}
  filterValue=$('filter').value;
};
for(const b of document.querySelectorAll('[data-balcony]'))b.onclick=()=>{
  row.balcony=row.balcony===b.dataset.balcony?'':b.dataset.balcony;
  changed('balcony');
};
for(const name of fields)$(name).oninput=()=>{
  if(name==='expected'){
    if($('expected').value==='retake'&&row.boundary.length){
      if(!confirm('Для пересъёмки нужен пустой контур. Убрать его?')){$('expected').value=row.expected;return}
      before();row.boundary=[];draw();
    }else before();
  }
  row[name]=$(name).value;
  if(name==='expected'){drawing=row.boundary.length<3;setMode('boundary')}
  changed(name);
};
$('checked').onchange=$('groups').onchange=ready;
async function save(action){
  if(busy||!row||$(action).disabled)return;
  let next;
  cancelGesture();draw();busy=true;ready();
  document.querySelector('main').inert=true;
  try{
    const response=await fetch('/save',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({...row,action,checked:$('checked').checked,groups:$('groups').checked})});
    const result=await response.json();
    if(!response.ok)throw Error(result.error);
    const saved=editableRow(result);
    rows[rows.findIndex(r=>r.id===row.id)]=result;
    row=saved;dirty=false;edits=[];
    $('checked').checked=$('groups').checked=result.approved;list();
    message(result.approved?'Проверка записана.':'Черновик сохранён на Mac.');
    if(result.approved&&['review','extra'].includes($('filter').value)){
      const v=options(),i=v.findIndex(r=>r.id===row.id);
      next=v.slice(i+1).concat(v.slice(0,i)).find(r=>!r.approved);
      if($('filter').value==='review' && v.every(r=>r.approved)){
        next=null;message('30 пар набрано. Проверьте состав выборки.');
      }
    }
  }catch(e){message(e.message,true)}
  finally{
    const text=$('message').textContent,error=$('message').classList.contains('error');
    busy=false;document.querySelector('main').inert=false;ready();
    if(next)load(next);else message(text,error);
  }
}
$('approve').onclick=()=>save('approve');$('draft').onclick=()=>save('draft');
window.onbeforeunload=e=>{if(dirty){e.preventDefault();e.returnValue=''}};
fetch('/rows').then(v=>v.json()).then(data=>{
  zoneEditing=data.zoneEditing===true;
  if(data.rows.some(r=>r.split==='train'))filterValue=$('filter').value='train';
  rows=data.rows;fixed=data.fixed;queue=data.queue;load(options().find(r=>!r.approved)||options()[0]||rows[0]);
}).catch(e=>message('Ошибка загрузки. '+e.message,true));
