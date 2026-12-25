const el=id=>document.getElementById(id)
let original, overlay
el('toggle').onclick=()=>{
 const showOriginal=el('image').src===overlay
 el('image').src=showOriginal?original:overlay
 el('toggle').textContent=showOriginal?'Показать наложение':'Показать оригинал'
}
el('file').onchange=async e=>{
 const input=e.target,file=input.files[0]
 if(!file)return
 input.disabled=true
 el('result').hidden=true
 el('downloads').replaceChildren()
 if(original)URL.revokeObjectURL(original)
 el('status').textContent='Ищем границы и перегородки…'
 try{
  if(file.size>8388608)throw Error('Файл больше 8 МиБ')
  const response=await fetch(document.body.dataset.api,{method:'POST',body:file})
  const data=await response.json()
  if(!response.ok)throw Error(data.error)
  const {report,files}=data
  el('status').textContent=({ok:'Контур устойчив',review:'Нужна проверка',retake:'Переснимите лист'})[report.status]+' · '+report.elapsed_ms+' мс'
  el('run').textContent='Запуск '+data.id
  el('reason').textContent=report.reasons.join('. ')
  original=URL.createObjectURL(file)
  overlay='data:image/png;base64,'+files['overlay.png']
  el('image').src=overlay
  el('toggle').textContent='Показать оригинал'
  el('result').hidden=false
  if(report.status==='retake')return
  const add=(name,url)=>{const a=document.createElement('a');a.textContent=name;a.download=name;a.href=url;el('downloads').append(a)}
  add('plan.svg','data:image/svg+xml;base64,'+files['plan.svg'])
  add('plan.json','data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(report,null,2)))
  add('overlay.png',overlay)
 }catch(err){el('status').textContent=err.message}
 finally{input.value='';input.disabled=false}
}
