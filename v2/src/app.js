'use strict'
const $=id=>document.getElementById(id), show=(el,b)=>{$(el).hidden=!b}
const {dist,rot,mul,mod,rad,add}=Geo
const icons={help:'M12 22a10 10 0 1 1 0-20 10 10 0 1 1 0 20 M9 9a3 3 0 1 1 4 3q-1 .5-1 2 M12 17v.2',folder:'M2 19V5h7l3 3h10v11H2ZM2 10h20',save:'M12 3v12m-5-5 5 5 5-5M4 15v6h16v-6',upload:'M12 16V3m-5 5 5-5 5 5M4 14v6h16v-6',pen:'M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4',lock:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3',ruler:'M3 15 15 3l6 6L9 21zM7 12l3 3m0-6 2 2m1-5 3 3',print:'M6 8V3h12v5M6 17H3V8h18v9h-3M6 13h12v8H6z',undo:'M4 5v7h7M4 12c7-11 18-6 16 6',redo:'M20 5v7h-7M20 12C13 1 2 6 4 18',plus:'M4 12h16M12 4v16',minus:'M4 12h16',close:'M5 5l14 14M5 19 19 5',pause:'M8 5v14M16 5v14',play:'M7 4v16l13-8z',trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7'}
const ic=(name,w=19)=>`<svg aria-hidden="true" width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`
document.querySelectorAll('[data-i]').forEach(b=>b.insertAdjacentHTML('afterbegin',ic(b.dataset.i)))
$('help').setAttribute('aria-label','Как работает расчёт')
$('help').onclick=()=>$('info').showModal()
const names={lawn:'Газон',path:'Дорожка',dry:'Не поливать',drip:'Капля'}
const colors={lawn:'#006c49',path:'#915119',dry:'#ac392b',drip:'#844c9e'}
const fmt=(v,k=2)=>Number(v).toLocaleString('ru-RU',{maximumFractionDigits:k})
const percent=v=>v>=99.9999999?'100%':fmt(Math.floor(v*10)/10,1)+'%'
const numeric=v=>Number(String(v).trim().replace(',','.'))
let timer
function message(s,ms=4800){
  clearTimeout(timer);$('toast').textContent=s;show('toast',!!s)
  if(s&&ms)timer=setTimeout(()=>show('toast',false),ms)
}
function issue(s=''){$('problem').textContent=s;show('problem',!!s)}
function polyline(p,color,width,fill,mode='',attr=''){
  return `<${mode||'polygon'} points="${p.map(q=>q.join(',')).join(' ')}" fill="${fill}" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round" ${attr}/>`
}
function sectorPath(h,s){
  if(h.box)return 'M'+h.box.map(q=>mul(q,s).join(' ')).join(' L')+'Z'
  const p=mul(h.p,s),r=h.r*s
  if(h.arc>=359.999)return `M${p[0]-r} ${p[1]}a${r} ${r} 0 1 0 ${2*r} 0a${r} ${r} 0 1 0 ${-2*r} 0Z`
  const edge=a=>add(p,rot([r,0],a*rad)).join(' ')
  return `M${p.join(' ')} L${edge(h.start)} A${r} ${r} 0 ${h.arc>180?1:0} 1 ${edge(h.start+h.arc)}Z`
}
const circle=(q,r,fill,stroke,w,attrs='')=>`<circle cx="${q[0]}" cy="${q[1]}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${w}" ${attrs}/>`
const familyName=h=>({MP:'MP Rotator',Static:'Статика',Rotor:'Ротор'})[h.series]
const groupName=h=>h.box?(h.series==='MP'?'Полосовые MP':'Полосовая статика'):h.series==='Static'?'Статика · '+h.name:h.name
const supplyNote='Статика работает при 2,0 бар в отдельной очереди. Полосовые сопла включаются со своим семейством.'
const pressure=h=>h.bar.toLocaleString('ru-RU',{minimumFractionDigits:1})
const ink=h=>h.series==='Static'?'#00725d':h.box?'#ad530f':h.series==='Rotor'?'#70419d':'#006caf'
let model=''
function sprayPath(h,s,unit,selected,dim=false){
  return `<path d="${sectorPath(h,s)}" pointer-events="none" stroke="${selected?'#004c9b':ink(h)}" stroke-width="${unit*(selected?2.6:1.15)}" fill="${selected?'#145cd9':h.series==='Static'?'#0fb998':h.box?'#ff942a':h.series==='Rotor'?'#9466db':'#199cf0'}" fill-opacity="${selected?.32:.15}" opacity="${dim?.16:1}"/>`
}
function marker(h,s,unit,n,sel,number=true){
  const [x,y]=mul(h.p,s)
  const density=Math.min(1,Math.max(.77,h.closest*s/(23*unit)))
  const r=unit*(number?(n>99?13:10)*density:5.9)
  return `<g data-head="${n}" role="button" aria-label="Сопло ${n}" tabindex="0">${circle([x,y],r+unit,'#fff',sel?'#002156':ink(h),unit)}${circle([x,y],r-unit*.8,sel?'#073043':ink(h),'white',unit*.7)}${number?`<text x="${x}" y="${y+3.8*unit*density}" font-size="${11*unit*density}" fill="white" text-anchor="middle" font-family="Arial" font-weight="bold">${n}</text>`:''}</g>`
}
const drawing=garden()
const heroResults=exampleLawns.map(p=>Irrigation.design(p.map(q=>mul(q,1/20))))
const heroSvg=drawing.slice(0,-6)+exampleLawns.map((p,i)=>{
  const group=heroResults[i].heads
  return `<g id="stage${i}">${polyline(p,'#007656',3,'#3dbd8040','', 'pathLength="1" stroke-dasharray="1"')}<g>${group.map(h=>sprayPath(h,20,1.35,false)).join('')}${group.map(h=>circle(mul(h.p,20),7,'#006eac','white',2)).join('')}</g></g>`
}).join('')+'<circle id="pen" r="6" fill="white" stroke="#006449" stroke-width="4"/></svg>'
$('heroPlan').innerHTML=heroSvg
let running=!matchMedia('(prefers-reduced-motion: reduce)').matches,epoch=performance.now(),raf
function hero(time){
  const t=running?(time-epoch+12500)%12500:10000
  $('pen').style.display='none'
  exampleLawns.forEach((points,i)=>{
    const g=$('stage'+i),line=g.firstChild,phase=t-i*3200
    const f=Math.min(1,Math.max(0,phase/2450))
    line.style.strokeDashoffset=1-f;line.style.fillOpacity=f===1?1:0
    g.lastChild.style.opacity=Math.max(0,Math.min(1,(phase-2450)/400))
    if(f>0&&f<1){
      const q=line.getPointAtLength(line.getTotalLength()*f)
      $('pen').style.display='';$('pen').setAttribute('cx',q.x);$('pen').setAttribute('cy',q.y)
    }
  })
  if(running&&!$('intro').hidden)raf=requestAnimationFrame(hero)
}
function play(){
  cancelAnimationFrame(raf)
  $('pause').innerHTML=ic(running?'pause':'play')
  $('pause').setAttribute('aria-label',running?'Показать результат':'Повторить показ')
  hero(performance.now())
}
$('pause').onclick=()=>{running=!running;epoch=performance.now();play()}
epoch-=6700;play()
let printState,source=null,docState=null,prev=[],future=[],mode='',draft=[],editing=-1,moving=null,chosen=-1,focusHead=0,zone=-1,zoom=1,cal=[],view=null,modified=false,loading=false
function setMode(next=''){
  mode=next;model='';draft=[];moving=null;editing=-1;cal=[];focusHead=0;zone=-1;issue()
}
function cleanProject(d){
  if(!d||!Array.isArray(d.shapes)||d.shapes.length>70||d.scale!==null&&(!Number.isFinite(d.scale)||d.scale<.00001||d.scale>50))throw Error('Проверьте масштаб и число контуров.')
  if(d.shapes.length&&!d.scale)throw Error('Не задан масштаб.')
  for(const [i,s] of d.shapes.entries()){
    if(!Object.hasOwn(names,s.type)||!Array.isArray(s.points)||s.points.length>160||s.points.some(q=>!Array.isArray(q)||q.length!==2||q.some(x=>!Number.isFinite(x))||q[0]<0||q[0]>source.w||q[1]<0||q[1]>source.h))throw Error('Проверьте точки контура.')
    const p=s.points.map(q=>mul(q,d.scale)),error=Geo.validate(p)
    if(error)throw Error(error)
    if(s.type==='lawn'&&d.shapes.slice(0,i).some(s2=>s2.type==='lawn'&&Geo.overlap(s2.points,s.points)))throw Error('Газоны пересекаются. Обведите их отдельно или объедините в один контур.')
  }
  if([d.lessSpill,d.budget].some(v=>v!=null&&typeof v!=='boolean'))throw Error('Неверные настройки проекта.')
  return d
}
const cache=new Map()
function compute(d){
  const lawns=[],heads=[],extras=d.shapes.filter(s=>s.type!=='lawn').map(s=>({poly:s.points.map(q=>mul(q,d.scale)),type:s.type}))
  d.shapes.forEach(({type,points},i)=>{
    if(type!=='lawn')return
    const poly=points.map(q=>mul(q,d.scale))
    const key=JSON.stringify([poly,extras,d.paths,!!d.lessSpill])
    let pair=cache.get(key)
    if(!pair){
      pair=Irrigation.design(poly,extras,{allowPaths:d.paths,lessSpill:d.lessSpill,both:true})
      if(cache.size>=48)cache.delete(cache.keys().next().value)
      cache.set(key,pair)
    }
    const result=d.budget?pair.budget:pair.regular
    const off=heads.length
    lawns.push({...result,off,i,regularCount:pair.regular.heads.length,budgetCount:pair.budget.heads.length})
    heads.push(...result.heads.map((h,j)=>({...h,i,off,n:off+j+1})))
  })
  return {lawns,heads}
}
function refresh(){controls();render();inspect();paint()}
function commit(change,select=-1,after=''){
  try{
    const d=cleanProject({...docState,...change}),v=compute(d)
    prev.push(docState);if(prev.length>25)prev.shift();future=[]
    docState=d;view=v;chosen=select;setMode(after);modified=true;refresh()
    return true
  }catch(e){controls();issue(e.message);return false}
}
function loadWorkspace(image,title,d){
  if(!image.src||!image.naturalWidth||!image.naturalHeight)throw Error('Не удалось открыть изображение.')
  const old=source
  source={src:image.src,name:String(title).slice(0,150),w:image.naturalWidth,h:image.naturalHeight}
  let data=d||{shapes:[],scale:null,paths:false,flow:''}
  cache.clear()
  try{cleanProject(data);view=compute(data)}catch(e){source=old;throw e}
  docState=data;prev=[];future=[];chosen=-1;modified=false;zoom=1
  setMode(!data.scale?'measure':data.shapes.length?'':'lawn')
  $('base').src=source.src;$('file').textContent=source.name
  $('drawing').setAttribute('viewBox','0 0 '+source.w+' '+source.h)
  $('sheet').style.width='100%';$('sheet').style.setProperty('--printWidth',Math.min(100,88*source.w/source.h)+'%')
  $('scroll').scrollTo(0,0);$('numbers').checked=$('spray').checked=true
  show('intro',false);show('studio',true);cancelAnimationFrame(raf)
  window.scrollTo(0,0);refresh()
}
function canLeave(){return !(source&&(modified||draft.length||cal.length))||confirm('Несохранённые изменения будут потеряны. Продолжить?')}
function decode(src){
  return new Promise((resolve,reject)=>{
    const im=new Image()
    im.onload=()=>resolve(im);im.onerror=()=>reject(Error('Не удалось прочитать изображение. Проверьте файл.'));im.src=src
  })
}
function asData(file){
  return new Promise((resolve,reject)=>{let r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('Ошибка чтения файла.'));r.readAsDataURL(file)})
}
async function openFile(f,project=false){
  if(!f||loading||!canLeave())return
  loading=true;message('Открываю план…',0)
  try{
    if(f.size>(project?60:30)*1024**2)throw Error('Слишком большой файл. Уменьшите размер плана.')
    let url,meta=null,title=f.name
    if(project){
      const data=JSON.parse(await f.text())
      if(data.version!==2||!/^data:image\/(png|jpeg|webp);base64,/.test(data.image)||typeof data.name!=='string')throw Error('Выберите проект Deltser версии 2 в формате JSON.')
      url=data.image;title=data.name
      // Only restore geometry and settings. The current catalogue always
      // determines the sprinklers, including on old or edited project files.
      const {shapes,scale,paths,flow,lessSpill,budget}=data.plan||{}
      meta={shapes:Array.isArray(shapes)?shapes.map(s=>({type:s?.type,points:s?.points})):null,scale,paths,flow,lessSpill,budget}
      if(!meta||typeof meta.flow!=='string'||typeof meta.paths!=='boolean')throw Error('Неверный формат проекта.')
    }else if(/\.pdf$/i.test(f.name)||f.type==='application/pdf'){
      const canvas=await firstPage(await f.arrayBuffer())
      url=canvas.toDataURL('image/png')
    }else{
      if(!/image\/(jpeg|webp|png)$/.test(f.type))throw Error('Поддерживаются JPEG, PNG, WebP и PDF.')
      url=await asData(f)
    }
    let img=await decode(url)
    if(!project&&Math.max(img.naturalWidth,img.naturalHeight)>3600){
      const c=document.createElement('canvas'),k=3600/Math.max(img.naturalWidth,img.naturalHeight)
      c.width=Math.max(1,Math.round(img.naturalWidth*k));c.height=Math.max(1,Math.round(img.naturalHeight*k))
      c.getContext('2d').drawImage(img,0,0,c.width,c.height);img=await decode(c.toDataURL('image/webp',.95))
    }
    loadWorkspace(img,title,meta);message('')
  }catch(e){message(e instanceof SyntaxError?'Не удалось открыть проект. Проверьте файл.':e.message)}
  finally{loading=false}
}
function download(name,content,type){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([content],{type}));a.download=name;a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),15000)
}
$('demo').onclick=async()=>{
  const im=await decode('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(drawing))
  const canvas=document.createElement('canvas')
  canvas.width=1520;canvas.height=1148
  canvas.getContext('2d').drawImage(im,0,0)
  const image=await decode(canvas.toDataURL())
  loadWorkspace(image,'Учебный участок 34 × 24 м',{shapes:[],scale:1/40,paths:false,flow:''})
}
// Example geometry only. The demo follows the same calculation path as a saved lawn.
$('mixedDemo').onclick=async()=>{
  const im=await decode('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(drawing))
  const canvas=document.createElement('canvas')
  const x=430,y=37,w=290,h=172,s=6
  canvas.width=w*s;canvas.height=h*s
  canvas.getContext('2d').drawImage(im,2*x,2*y,w*2,h*2,0,0,canvas.width,canvas.height)
  const image=await decode(canvas.toDataURL())
  const outline=[[0.642,0.295],[5.277,0.482],[5.325,4.692],[9.004,4.917],[9.372,0.352],[11.451,0.509],[11.483,5.558],[0.843,5.421]]
  const points=outline.map(([u,v])=>[(455-x+20*u)*s,(62-y+20*v)*s])
  loadWorkspace(image,'Учебный газон разной ширины',{shapes:[{type:'lawn',points}],scale:1/(20*s),paths:false,flow:''})
  chosen=0;refresh()
}
// These examples supply only the image, scale and vertices.
async function trial(canvas,title,points,scale){
  const image=await decode(canvas.toDataURL())
  loadWorkspace(image,title,{shapes:[{type:'lawn',points}],scale,paths:false,flow:''})
  chosen=0;refresh()
}
// Editable geometry only. The examples are synthesized and contain no client data.
async function curvedExample(circle){
  const c=document.createElement('canvas'),s=80
  c.width=(circle?15:32)*s;c.height=(circle?15:16)*s
  const ctx=c.getContext('2d')
  ctx.fillStyle='#e8eee0';ctx.fillRect(0,0,c.width,c.height)
  ctx.strokeStyle='#cfdac8';ctx.lineWidth=1.5
  ctx.beginPath()
  for(let x=0;x<c.width;x+=s){ctx.moveTo(x,0);ctx.lineTo(x,c.height)}
  for(let y=0;y<c.height;y+=s){ctx.moveTo(0,y);ctx.lineTo(c.width,y)}
  ctx.stroke()
  function plot(x,y,a,b,turn,title,left){
    ctx.save();ctx.translate(x*s,y*s);ctx.rotate(turn)
    ctx.beginPath();ctx.ellipse(0,0,a*s,b*s,0,0,2*Math.PI)
    ctx.strokeStyle='#ced0c5';ctx.lineWidth=1.4*s;ctx.stroke()
    ctx.strokeStyle='#fbf9ee';ctx.lineWidth=1.3*s;ctx.stroke()
    ctx.fillStyle='#cee6ac';ctx.fill();ctx.strokeStyle='#699257';ctx.lineWidth=4;ctx.stroke()
    ctx.clip()
    ctx.fillStyle='#a6cc7944'
    for(let i=-a;i<a;i+=2)ctx.fillRect(i*s,-b*s,s,2*b*s)
    ctx.restore()
    ctx.font='600 '+(circle?32:44)+'px Segoe UI,Arial';ctx.fillStyle='#3c5944'
    ctx.fillText(title,left*s,84)
    const points=Array.from({length:24},(_,i)=>{
      const phi=Math.PI*i/12
      const [dx,dy]=Geo.rot([a*Math.cos(phi),b*Math.sin(phi)],turn)
      return [(x+dx)*s,(y+dy)*s]
    })
    return {type:'lawn',points}
  }
  const shapes=circle?[plot(7.5,7.5,5,5,0,'Круг   ·   Ø 10 м',.8)]:[
    plot(10.5,8.4,9,5.5,.26,'01    Овал   ·   18 × 11 м',1),
    plot(25.7,8.4,4.5,3,-.57,'02    Овал   ·   9 × 6 м',21)]
  const image=await decode(c.toDataURL())
  loadWorkspace(image,circle?'Учебный газон • Круг':'Учебные газоны • Овалы',{shapes,scale:1/s,paths:false,flow:''})
  chosen=circle?0:-1;refresh()
}
$('ovalDemo').onclick=()=>curvedExample(false)
$('circleDemo').onclick=()=>curvedExample(true)
$('taperDemo').onclick=async()=>{
  const im=await decode('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(drawing))
  const canvas=document.createElement('canvas'),s=4
  canvas.width=424*s;canvas.height=238*s
  canvas.getContext('2d').drawImage(im,18,24,848,476,0,0,canvas.width,canvas.height)
  const outline=[[0,0],[15.75,-.062],[15.656,7.673],[.062,2.889]]
  await trial(canvas,'Учебный газон • Трапеция',outline.map(([x,y])=>[(50+20*x)*s,(53+20*y)*s]),1/(20*s))
}
// Three editable outlines, no stored models or precomputed positions.
$('smallDemo').onclick=async()=>{
  const c=document.createElement('canvas'),s=100
  c.width=1950;c.height=900
  const ctx=c.getContext('2d')
  ctx.fillStyle='#f6f7f0';ctx.fillRect(0,0,c.width,c.height)
  ctx.strokeStyle='#e3e9df';ctx.lineWidth=2
  ctx.beginPath()
  for(let x=50;x<c.width;x+=s){ctx.moveTo(x,0);ctx.lineTo(x,c.height)}
  for(let y=50;y<c.height;y+=s){ctx.moveTo(0,y);ctx.lineTo(c.width,y)}
  ctx.stroke()
  function plot(x,y,outline,title){
    const points=outline.map(([u,v])=>[(u+x)*s,(v+y)*s])
    ctx.beginPath();points.forEach(([a,b])=>ctx.lineTo(a,b));ctx.closePath()
    ctx.fillStyle='#d2eab6';ctx.fill();ctx.lineWidth=6;ctx.strokeStyle='#75995a';ctx.stroke()
    ctx.font='600 34px Segoe UI,Arial';ctx.fillStyle='#23493c'
    ctx.fillText(title,x*s,y*s-58)
    return {type:'lawn',points}
  }
  const shapes=[
    plot(1,2,[[0,0],[6,0],[10,1.7],[10,3.3],[6,5],[0,5]],'01   Газон с узким торцом'),
    plot(12.2,1.5,[[0,0],[3,0],[2.5,2],[0,1.5]],'02   Трапеция'),
    plot(12.2,5.3,[[0,0],[6.5,0],[6.5,1.5],[2,1.5],[2,2.5],[0,2.5]],'03   Узкий участок')
  ]
  ctx.fillStyle='#46675c';ctx.font='32px Segoe UI,Arial'
  ctx.fillText('1 клетка = 1 м',100,818)
  const image=await decode(c.toDataURL())
  loadWorkspace(image,'Учебный участок • MP и статика',{shapes,scale:1/s,paths:false,flow:'80'})
  chosen=-1;refresh()
}
$('rotorDemo').onclick=async()=>{
  const c=document.createElement('canvas')
  c.width=c.height=1440
  const ctx=c.getContext('2d')
  ctx.fillStyle='#f7f8f2';ctx.fillRect(0,0,1440,1440)
  ctx.fillStyle='#dfe9db';ctx.fillRect(78,78,1284,1284)
  ctx.fillStyle='#d2eab6';ctx.fillRect(120,120,1200,1200)
  for(let i=0;i<=20;i++){
    const at=120+60*i
    ctx.strokeStyle=i%5?'#bfd9a9':'#a5c895';ctx.lineWidth=i%5?1:2
    ctx.beginPath();ctx.moveTo(at,120);ctx.lineTo(at,1320)
    ctx.moveTo(120,at);ctx.lineTo(1320,at);ctx.stroke()
  }
  function dimension(){
    ctx.lineWidth=2;ctx.strokeStyle='#46675c';ctx.fillStyle='#284e43'
    ctx.beginPath();ctx.moveTo(120,43);ctx.lineTo(622,43);ctx.moveTo(818,43);ctx.lineTo(1320,43)
    for(const x of [120,1320]){ctx.moveTo(x,23);ctx.lineTo(x,63)}
    ctx.stroke();ctx.font='500 44px Segoe UI, Arial';ctx.textAlign='center';ctx.fillText('20 м',720,58)
  }
  dimension();ctx.translate(1440,0);ctx.rotate(Math.PI/2);dimension()
  await trial(c,'Учебный газон • 20 × 20 м',[[120,120],[1320,120],[1320,1320],[120,1320]],1/60)
}
$('save').onclick=()=>{
  if(mode&&draft.length||cal.length)return issue('Сначала завершите или отмените текущее действие.')
  download('Deltser-plan.json',JSON.stringify({version:2,calculation:$('version').textContent,name:source.name,image:source.src,plan:docState}),'application/json')
  modified=false;message('Проект выгружен в JSON. Вернуться к нему можно через «Открыть проект».')
}
$('home').onclick=()=>{if(source&&canLeave()){source=null;view=null;modified=false;show('intro',true);show('studio',false);show('save',false);show('restore',true);play()}}
$('pick').onclick=$('new').onclick=()=>$('upload').click()
$('restore').onclick=()=>$('json').click()
for(const id of ['upload','json'])$(id).onchange=e=>{openFile(e.target.files[0],id==='json');e.target.value=''}
for(const k of ['dragover','drop','dragleave'])$('drop').addEventListener(k,e=>{
  e.preventDefault();$('drop').classList.toggle('over',k==='dragover')
  if(k==='drop')openFile(e.dataTransfer.files[0])
})
window.onbeforeunload=e=>{if(source&&(modified||draft.length||cal.length)){e.preventDefault();e.returnValue=true}}
function history(undo){
  if(editing>=0||!undo&&(draft.length||cal.length))return
  if(mode==='measure'&&cal.length&&undo){cal.pop();controls();paint();return}
  if(mode&&editing<0&&draft.length&&undo){draft.pop();controls();paint();return}
  const from=undo?prev:future
  if(!from.length)return
  ;(undo?future:prev).push(docState);docState=from.pop();view=compute(docState);modified=true
  setMode(docState.scale?'':'measure');chosen=-1;refresh()
}
$('undo').onclick=()=>history(true);$('redo').onclick=()=>history(false)
$('measure').onclick=()=>{if(draft.length)return issue('Сначала завершите контур.');setMode('measure');refresh()}
$('lengthForm').onsubmit=e=>{
  e.preventDefault()
  let n=numeric($('length').value)
  if(!(n>0&&n<=2000)||cal.length!==2)return issue('Введите длину больше 0 и до 2000 метров.')
  const scale=n/dist(...cal)
  if(commit({scale},-1,docState.shapes.length?'':'lawn'))message('Масштаб применён')
}
$('paths').onchange=()=>commit({paths:$('paths').checked},chosen)
for(const [id,budget] of [['economy',true],['careful',false]]){
  $(id).onclick=()=>{if(!!docState.budget!==budget)commit({budget},chosen)}
}
$('types').onclick=e=>{
  const name=e.target.closest('button')?.dataset.type
  if(!name)return
  if(editing>=0||draft.length)return issue('Завершите контур или нажмите «Отмена».')
  setMode(name);chosen=-1;refresh()
}
$('cancel').onclick=()=>{setMode(docState.scale?'':'measure');refresh()}
function finish(){
  const shapes=docState.shapes.slice(),i=editing>=0?editing:shapes.length
  if(draft.length<3)return issue('Добавьте ещё точки.')
  shapes[i]={type:mode,points:draft.slice()}
  commit({shapes},i)
}
$('done').onclick=finish
function scaleView(k){
  const s=$('scroll'),x=(s.scrollLeft+s.clientWidth/2)/zoom,y=(s.scrollTop+s.clientHeight/2)/zoom
  zoom=Math.max(1,Math.min(8,k));$('sheet').style.width=(zoom*100)+'%'
  s.scrollTo({left:x*zoom-s.clientWidth/2,top:y*zoom-s.clientHeight/2})
  controls();paint()
}
$('minus').onclick=()=>scaleView(zoom/1.5);$('plus').onclick=()=>scaleView(zoom*1.5);$('fit').onclick=()=>scaleView(1)
function controls(){
  const scale=docState.scale
  issue()
  show('restore',false);show('save',true)
  show('types',!!scale&&mode!=='measure');show('done',!!mode&&mode!=='measure')
  show('lengthForm',mode==='measure'&&cal.length===2)
  show('cancel',!!mode&&(!!scale||cal.length>0))
  $('done').disabled=draft.length<3;$('done').textContent=editing>=0?'Применить правки':'Замкнуть контур'
  $('undo').disabled=!(prev.length||draft.length||cal.length)||editing>=0
  $('redo').disabled=!future.length||!!draft.length||!!cal.length
  $('measure').disabled=!scale||!!draft.length;$('paths').checked=docState.paths
  $('paths').disabled=!!draft.length||mode==='measure'
  $('economy').setAttribute('aria-pressed',String(!!docState.budget))
  $('careful').setAttribute('aria-pressed',String(!docState.budget))
  $('economy').disabled=$('careful').disabled=$('paths').disabled
  const count=key=>view.lawns.length?view.lawns.reduce((n,d)=>n+d[key],0)+' шт.':''
  $('economyCount').textContent=count('budgetCount')
  $('carefulCount').textContent=count('regularCount')
  $('planHint').textContent=docState.budget?
    'Меньше оборудования. На каждом газоне до трёх дождевателей могут поливать дальше 50 см за край, максимум на 2 м.':
    'Стараемся свести выход за край к минимуму. Небольшой перелив возможен. Число дождевателей на кнопках указано для всего участка.'
  $('print').disabled=!docState.shapes.length||!!draft.length||mode==='measure'
  $('scale').textContent=scale?'100 пикселей плана ≈ '+fmt(scale*100)+' м':'Масштаб не задан'
  $('fit').textContent=Math.round(zoom*100)+'%';$('plus').disabled=zoom>=8;$('minus').disabled=zoom<=1
  $('types').querySelectorAll('button').forEach(b=>{b.classList.toggle('active',b.dataset.type===mode);b.disabled=!!draft.length&&mode!==b.dataset.type})
  $('prompt').textContent=mode==='measure'?['Отметьте начало отрезка известной длины.','Теперь отметьте второй конец отрезка.','Укажите длину отрезка в метрах.'][cal.length]:
    editing>=0?'Перетащите точки на плане и примените правки.':
    mode?(draft.length>=3?'Нажмите на первую точку, чтобы замкнуть контур.':!draft.length&&source.name.startsWith('Учебный')&&mode==='lawn'?'Масштаб задан. Обведите зелёный газон по углам.':'Отметьте точки по краю области «'+names[mode]+'».'):
    'Выберите номер сопла или добавьте ещё один контур.'
}
function point(e){
  const r=$('drawing').getBoundingClientRect()
  return [Math.min(source.w,Math.max(0,(e.clientX-r.left)*source.w/r.width)),Math.min(source.h,Math.max(0,(e.clientY-r.top)*source.h/r.height))]
}
function unit(){
  // beforeprint may run before print CSS applies. Keep numbers legible on
  // A4 even when the editor has zoomed into a small part of the plan.
  if(printState)return source.w/(186*96/25.4*Math.min(1,.88*source.w/source.h))
  return source.w/Math.max(1,$('drawing').getBoundingClientRect().width)
}
function focus(n){
  if(mode==='measure'||mode&&draft.length)return
  const h=view.heads[n-1];if(!h)return
  const was=focusHead;setMode();chosen=h.i;focusHead=was===n?0:n;refresh()
}
function place(e){
  if(!source||moving)return
  const q=point(e)
  if(mode==='measure'){
    if(cal.length>=2)return
    if(cal.length&&dist(cal[0],q)<Math.min(12*unit(),source.w/20))return issue('Отметьте более длинный отрезок для точности.')
    cal.push(q);controls();paint()
    if(cal.length===2){$('length').value='';$('length').focus()}
  }else if(mode&&editing<0){
    if(draft.length>=3&&dist(draft[0],q)<=unit()*14)return finish()
    if(draft.length>=160)return issue('Замкните контур или уменьшите число точек.')
    if(draft.length&&dist(draft.at(-1),q)<unit()*2.5)return
    draft.push(q);controls();paint()
  }else if(editing<0){
    let n=Number(e.target.closest('[data-head]')?.dataset.head)
    if(n)return focus(n)
    const b=e.target.closest('[data-shape]')
    model='';chosen=b?Number(b.dataset.shape):-1;focusHead=0;zone=-1;refresh()
  }
}
$('drawing').onclick=place
$('drawing').onkeydown=e=>{if(e.key==='Enter'&&e.target.dataset.head)focus(+e.target.dataset.head)}
$('drawing').onpointerdown=e=>{
  if(editing<0||e.target.dataset.v==null)return
  moving={idx:+e.target.dataset.v,pid:e.pointerId,was:draft.slice()}
  $('drawing').setPointerCapture(e.pointerId)
}
$('drawing').onpointermove=e=>{
  if(moving?.pid===e.pointerId){draft[moving.idx]=point(e);paint()}
}
$('drawing').onpointerup=e=>{if(moving?.pid===e.pointerId){draft[moving.idx]=point(e);moving=null;paint()}}
$('drawing').onpointercancel=()=>{if(moving){draft=moving.was;moving=null;paint()}}
window.addEventListener('keydown',e=>{
  if(!source||$('info').open||e.target.tagName==='INPUT')return
  if(e.key==='Escape')$('cancel').click()
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();history(!e.shiftKey)}
})
// Tint the real footprints outside this lawn. Separate white holes
// prevent intersecting exclusions from cancelling each other out.
function excess(d,heads,s,u){
  if(!heads.length||!d.spill)return ''
  const id='outside-'+d.i,shape=docState.shapes[d.i]
  const cut=(p,color)=>polyline(p,'none',0,color)
  const holes=docState.shapes.filter(sh=>sh.type!=='lawn').map(sh=>cut(sh.points,'white')).join('')
  const mask='<mask id="'+id+'" maskUnits="userSpaceOnUse" x="0" y="0" width="'+source.w+'" height="'+source.h+'"><rect width="'+source.w+'" height="'+source.h+'" fill="white"/>'+cut(shape.points,'black')+holes+'</mask>'
  return '<defs>'+mask+'</defs><g pointer-events="none" mask="url(#'+id+')" fill="#ffae58" fill-opacity=".75" stroke="#c2540d" stroke-width="'+u+'">'+heads.map(h=>'<path d="'+sectorPath(h,s)+'"/>').join('')+'</g>'
}
function paint(){
  if(!source)return
  let u=unit(),s=1/docState.scale,out=''
  docState.shapes.forEach((sh,i)=>{
    if(i===editing)return
    let col=colors[sh.type],attrs='data-shape="'+i+'" fill-opacity=".12" '+(sh.type==='drip'?'stroke-dasharray="'+(7*u)+' '+(4*u)+'"':'')
    out+=polyline(sh.points,col,u*(i===chosen?2.7:1.7),col,'',attrs)
  })
  const active=model?view.heads.flatMap((h,i)=>groupName(h)===model&&(chosen<0||h.i===chosen)?[i]:[]):view.zones?.items[zone]?.ids
  let points=''
  for(const d of view.lawns){
    if(d.i===editing)continue
    for(let j=0;j<d.heads.length;j++){
      const h=d.heads[j],idx=d.off+j,sel=focusHead===idx+1,dim=active&&!active.includes(idx)||focusHead>0&&!sel
      if($('spray').checked||sel)out+=sprayPath(h,s,u,sel,dim||draft.length)
      if(!draft.length)points+=`<g opacity="${active&&!active.includes(idx)?.25:1}">${marker(h,s,u,idx+1,sel,$('numbers').checked)}</g>`
    }
    if(!draft.length&&($('spray').checked||focusHead>0)){
      const shown=d.heads.filter((h,j)=>focusHead>0?focusHead===d.off+j+1:!active||active.includes(d.off+j))
      out+=excess(d,shown,s,u)
      const far=d.marginReport.point
      if(far&&d.marginReport.peak>=.01&&shown.includes(d.heads[far.id])){
        const a=mul(far.edge,s),b=mul(far.p,s)
        out+='<g pointer-events="none">'+polyline([a,b],'white',5*u,'none','polyline')+
          polyline([a,b],'#a83614',2.5*u,'none','polyline')+circle(b,3.5*u,'#a83614','white',u)+'</g>'
      }
    }
    for(let pair of d.links){
      let broken=d.broken.some(v=>v[0]===pair[0]&&v[1]===pair[1])
      if(pair.includes(focusHead-1-d.off))out+=polyline(pair.map(j=>mul(d.heads[j].p,s)),broken?'#c54a0b':'#005072',2*u,'none','polyline',`stroke-dasharray="${4*u} ${3*u}" pointer-events="none"`)
    }
    if(d.dots.length)out+='<g opacity=".7" pointer-events="none">'+d.dots.map(q=>circle(mul(q,s),Math.max(.65*u,d.step*s*.61),'#d44325','none',0)).join('')+'</g>'
  }
  if(!mode)out+=points
  else if(!draft.length&&mode!=='measure')out+='<g pointer-events="none" opacity=".5">'+points+'</g>'
  const line=mode==='measure'?cal:draft
  if(line.length){
    let col=mode==='measure'?'#7e32af':colors[mode]
    out+=polyline(line,col,2.5*u,editing>=0?col+'30':'none',editing>=0?'polygon':'polyline')
    line.forEach((q,i)=>{
      out+=circle(q,(i===0?7:5.5)*u,i===0?col:'#fff',i===0?'#fff':col,2*u)
      if(editing>=0)out+=circle(q,13*u,'transparent','none',0,'data-v="'+i+'"')
    })
    for(let j=1;j<line.length&&mode!=='measure';j++){
      const a=line[j-1],b=line[j]
      if(dist(a,b)<66*u)continue
      const [x,y]=Geo.lerp(a,b,.5)
      out+=`<text x="${x}" y="${y-6*u}" stroke="#fff" paint-order="stroke" stroke-width="${4*u}" fill="#15372c" font-size="${13*u}" font-weight="bold" text-anchor="middle">${fmt(dist(a,b)*docState.scale)} м</text>`
    }
  }
  $('drawing').innerHTML=out
}
$('numbers').onchange=$('spray').onchange=paint
new ResizeObserver(()=>{if(source)paint()}).observe($('sheet'))
function modelLegend(scope){
  const groups=new Map()
  for(const d of scope)for(const h of d.heads){
    const id=groupName(h)
    if(!groups.has(id))groups.set(id,[])
    groups.get(id).push(h)
  }
  if(!groups.size)return ''
  const lines=Array.from(groups.entries()).sort((a,b)=>Number(!!a[1][0].box)-Number(!!b[1][0].box)||b[1][0].r-a[1][0].r)
  const row=([name,heads])=>{
    const h=heads[0],rs=heads.map(g=>g.r)
    const min=fmt(Math.min(...rs)),max=fmt(Math.max(...rs))
    const desc=h.box?[...new Set(heads.map(size))].join(' / '):'Радиус '+min+(min===max?'':'–'+max)+' м'
    return '<button type="button" style="--inkColor:'+ink(h)+'" data-model="'+name+'" aria-pressed="'+(model===name)+'" '+(mode?'disabled':'')+'><i></i><span>'+name+'<small>'+desc+' · '+[...new Set(heads.map(g=>pressure(g)))].join(' / ')+' бар</small></span><b>'+heads.length+' шт.</b></button>'
  }
  return '<div class="mix"><h3>Подбор сопел</h3>'+lines.map(row).join('')+'<p class="fine">'+(model?'Повторное нажатие покажет все сопла.':'Нажмите на модель, чтобы выделить её на плане.')+'</p></div>'
}
$('summary').onclick=e=>{
  const b=e.target.closest('[data-model]')
  if(!b||mode)return
  model=model===b.dataset.model?'':b.dataset.model
  focusHead=0;zone=-1;refresh()
}
function render(){
  const {lawns,heads}=view
  const selected=lawns.find(d=>d.i===chosen)
  const scope=selected?[selected]:lawns
  const sum=k=>scope.reduce((a,d)=>a+d[k],0),total=sum('area')
  const avg=k=>total?scope.reduce((a,d)=>a+d.area*d[k],0)/total:0
  let title=selected?'Газон '+(selected.i+1):'Весь участок'
  const metric=(title,v)=>`<span><strong>${v}</strong>${title}</span>`
  const bad=[...new Set(scope.flatMap(d=>d.warnings.filter(v=>!v.startsWith('Проверьте пары с недолётом'))))]
  const uncaught=scope.flatMap(d=>d.heads.flatMap((h,j)=>h.box&&!h.incoming.length?[d.off+j+1]:[]))
  if(uncaught.length){
    const i=bad.findIndex(x=>x.startsWith('До части полосовых сопел'))
    if(i!==-1)bad[i]='Полосовые сопла без входящего полива — № '+uncaught.join(', ')+'.'
  }
  const gaps=scope.reduce((n,d)=>n+(d.largeGaps||0),0)
  if(gaps)bad.unshift(scope.every(d=>d.round)?
    'У '+gaps+' пар из списка соседей есть недолёт больше 5% расстояния либо сосед вне сектора. Проверьте обратный полив и связи вдоль края.':
    'Проверьте пары с недолётом больше 5% или соседом вне сектора. Таких пар — '+gaps+'.')
  const off=total?sum('spill')/total*100:0
  const maxCount=Math.max(0,...scope.map(d=>d.peak))
  const farthest=scope.reduce((a,d)=>!a||a.marginReport.peak<d.marginReport.peak?d:a,null)
  const reach=farthest?.marginReport
  const distance=reach?.point?'≈ '+fmt(reach.peak*100,1)+' см у № '+(farthest.off+reach.point.id+1):'0 см'
  const same=scope.every(d=>d.within)
  const oval=scope.some(d=>d.spillLimit===12),mixed=oval&&scope.some(d=>d.spillLimit===5)
  const limits=mixed?'За краем до 12% на овалах и до 5% на остальных газонах.':oval?'Для овала допускается до 12% за краем.':'За краем до 5%.'
  const curved=scope.filter(d=>d.round)
  const rimPairs=curved.flatMap(d=>d.links.filter(([i,j])=>d.heads[i].arc<360&&d.heads[j].arc<360)
    .map(([i,j])=>d.heads[i].incoming.includes(j)&&d.heads[j].incoming.includes(i)))
  const targets=curved.flatMap(d=>d.heads.filter(h=>h.arc<360).map(h=>h.incoming.some(i=>d.heads[i].arc===360)))
  const mutual=scope.reduce((n,d)=>n+d.links.length-d.broken.length,0)
  const pairs=scope.reduce((n,d)=>n+d.links.length,0)
  const oneWay=pairs-mutual-sum('neither')
  $('summary').innerHTML=lawns.length?
    `<h2>${title}</h2><div class="measureline">${metric('Площадь',fmt(total,1)+' м²')}${metric('Дождевателей',scope.reduce((n,d)=>n+d.heads.length,0))}${metric('Покрытие',percent(avg('coverage')))}${metric('За контуром',total?fmt(off,2)+'%':'—')}</div>
    ${same?'<p class="status-ok">'+(docState.budget?'Покрытие и выход за край в пределах экономного варианта':oval?'Оба допуска по площади выполнены':'Сухая площадь и выход за край в пределах 5%')+'</p>':''}
    ${!docState.budget&&(!same||oval)?'<p class="fine">Покрытие от 95%. '+limits+'</p>':''}
    <p class="fine spill-key">За контуром ≈ ${fmt(sum('spill'))} м² · Без полива ≈ ${fmt(sum('dry'))} м²</p>
    <p class="fine"><b>Максимальный выход за край</b> ${distance}.${reach?.peak>.5?' Проверьте этот участок на плане.':''}</p>
    <p class="fine">Два–три сектора — <b>${fmt(avg('preferred'),2)}%</b> газона. Один — ${fmt(avg('single'),2)}%, в том числе только круговой — ${fmt(avg('singleFull'),2)}%. Четыре и более — ${fmt(avg('excess'),2)}%.</p>
    ${docState.budget?'<p class="fine">Без переливов — '+sum('regularCount')+' шт. '+(sum('saved')?'Удалось сократить на '+sum('saved')+' шт.':'Количество совпадает.')+'</p><p class="fine">'+scope.map(d=>'Газон '+(d.i+1)+' · дальше 50 см — '+d.beyond.length+' из 3'+(d.beyond.length?' (№ '+d.beyond.map(j=>j+d.off+1).join(', ')+')':'')+'.').join('<br>')+'</p>':''}
    <p class="fine">Взаимный долив у ${mutual} из ${pairs} пар.${oneWay?' В одну сторону — '+oneWay+'.':''}${sum('neither')?' Без долива — '+sum('neither')+'.':''} ${selected?selected.style+'.':''}</p>
    ${targets.length?'<p class="fine">На округлых газонах круговые дождеватели достают до '+targets.filter(Boolean).length+' из '+targets.length+' крайних позиций. Вдоль края взаимный долив у '+rimPairs.filter(Boolean).length+' из '+rimPairs.length+' пар.</p>':''}
    ${scope.some(d=>d.heads.some(h=>h.series==='Static'))?'<p class="supply">'+supplyNote+'</p>':''}
    ${modelLegend(scope)}
        ${bad.length?'<div class="notice">'+bad.join('<br>')+'</div>':''}
    <p class="fine">Перекрытие — ${percent(avg('overlap'))}. Максимум секторов в точке — ${maxCount}. Шаг сетки до ${fmt(Math.ceil(Math.max(...scope.map(d=>d.step))*100))} см. Равномерность осадков не измерялась.</p>`:
    '<h2>'+(docState.scale?'Обведите газон':'Задайте масштаб')+'</h2><p class="fine">'+(docState.scale?'По углам и сторонам газона появятся дождеватели. Для дорожек и клумб добавьте отдельные контуры.':'Для точности используйте длинную сторону забора или размерную линию чертежа. Затем отметьте границы газона.')+'</p>'
  show('shapeList',!!docState.shapes.length)
  $('shapeList').innerHTML='<h3>Контуры</h3>'+docState.shapes.map((s,i)=>`<div class="item"><button data-select="${i}" class="${chosen===i?'active':'outline'}" ${draft.length||mode==='measure'?'disabled':''}>${names[s.type]} ${i+1}<span>${fmt(Math.abs(Geo.area(s.points))*docState.scale**2,1)} м²</span></button><button class="icon" data-edit="${i}" title="Изменить" aria-label="Изменить контур ${i+1}" ${draft.length||mode==='measure'?'disabled':''}>${ic('pen',17)}</button><button class="icon" title="Удалить" aria-label="Удалить контур ${i+1}" data-delete="${i}" ${draft.length||mode==='measure'?'disabled':''}>${ic('trash',17)}</button></div>`).join('')+(selected?'<div class="infoRow"><button class="text" data-select="-1">Показать весь участок</button></div>':'')
  $('flow').value=docState.flow
  show('water',!!heads.length);show('schedule',!!heads.length)
  hydraulic()
}
function outgoing(h){
  const local=h.n-h.off-1
  return view.heads.filter(g=>g.i===h.i&&g.incoming.includes(local)).map(g=>g.n)
}
function inspect(){
  const h=view.heads[focusHead-1]
  show('detail',!!h)
  if(!h)return
  const reaches=h.incoming.map(i=>i+1+h.off)
  const links=h.neighbours.map(i=>i+1+h.off)
  const text=h.tip?'Узкий торец газона. Полоса направлена вдоль края. Небольшой недолёт до противоположного дождевателя возможен.':
    h.box?(h.bank?'Полосовые сопла направлены вдоль узкой части газона. На плане показана полная ширина полива.':'Прямоугольная полоса. Соседние позиции чередуются на противоположных сторонах.'):
    h.arc===270&&h.originalArc>270?'Угол контура '+fmt(h.originalArc,2)+'°. Сопло 210–270° выставлено на 270°. Проверьте узкую полоску у края сектора.':
    h.round?(h.arc===360?'Полный круг. До всех назначенных соседей вода доходит.':'Сектор подобран по дуге газона. Сверьте долив от внутренних дождевателей и соседей по краю.'):
    h.bend?'Дождеватель стоит на изломе границы. Сектор направлен вдоль её сторон.':
    h.role==='Угол'?'Сектор направлен внутрь между сторонами газона.':h.role==='Край'?'Радиус выбран с учётом соседей и ширины газона.':h.role==='Выемка'?'Обход внутреннего угла газона.':'Внутренняя позиция связывает соседние ряды.'
  const adjust=h.box?(h.factor<1?'<p>Уменьшить дальность примерно на '+fmt(100*(1-h.factor),1)+'%. Размер полосы оценочный.</p>':''):
    '<p>Полный радиус '+fmt(h.nominal)+' м. '+(h.r<h.nominal-.005?'Уменьшить примерно на '+fmt(100*(1-h.r/h.nominal),1)+'%.':'Без уменьшения.')+' Нижняя граница ≈ '+fmt(h.min,3)+' м.</p>'
  const separation=h.series==='Static'?'<p class="supply">Отдельная очередь для статики. С MP не включать.</p>':''
  $('detail').innerHTML=`<h3>№ ${h.n} · ${h.role}</h3><b>${h.sku}</b><p>${familyName(h)} · ${pressure(h)} бар</p><p>${text}</p>
  <p>${h.box?size(h):'Сектор '+fmt(h.arc,1)+'°, радиус '+size(h)+'. До дальнего из назначенных соседей '+fmt(h.need)+' м.'}</p>
  <p>${h.overrun>.001?'Самая дальняя точка за краем ≈ '+fmt(h.overrun*100,1)+' см от границы.':'Полив в пределах внешней границы.'}</p>
  ${adjust}<p>Достаёт до позиций — ${outgoing(h).join(', ')||'нет'}.<br>Поливают эту точку — ${reaches.join(', ')||'нет'}.<br>Назначенные соседи — ${links.join(', ')||'нет'}.</p>
  <p>${fmt(h.flow)} л/мин до настройки</p>${separation}<button class="text" id="allHeads">Все дождеватели</button>`
  $('allHeads').onclick=()=>{focusHead=0;if(view.lawns.length>1)chosen=-1;refresh()}
}
$('shapeList').onclick=e=>{
  const b=e.target.closest('button');if(!b||draft.length||mode==='measure')return
  const t=b.dataset
  if(t.select!=null){chosen=+t.select;setMode();refresh()}
  if(t.delete!=null)commit({shapes:docState.shapes.filter((_,i)=>i!==+t.delete)})
  if(t.edit!=null){
    const sh=docState.shapes[+t.edit];setMode(sh.type);chosen=editing=+t.edit;draft=sh.points.slice();refresh()
  }
}
const size=h=>h.box?fmt(h.width)+' × '+fmt(h.length)+' м':fmt(h.r)+' м'
function hydraulic(){
  let flow=numeric(docState.flow)
  if(!Number.isFinite(flow)||flow>5000||flow<=0)flow=0
  const total=view.heads.reduce((sum,h)=>sum+h.flow,0)
  $('flowTotal').textContent='Сумма по всему участку ≈ '+fmt(total)+' л/мин до настройки радиусов. Очереди работают по отдельности.'
  const z=view.zones=Irrigation.zones(view.heads,flow)
  $('zones').innerHTML=!flow?'<p class="fine">'+(docState.flow?'Укажите подачу от 0 до 5000 л/мин.':'Можно заполнить позже. На расстановку дождевателей это не влияет.')+'</p>':
    (z.unassigned.length?'<p class="notice">Подача ниже расхода сопел № '+z.unassigned.map(i=>i+1).join(', ')+'. Они остались без очереди.</p>':'')+
    '<div class="infoRow">'+z.items.map((item,i)=>`<button data-zone="${i}" class="${zone===i?'active':'outline'}"><span>${i+1} · ${familyName(view.heads[item.ids[0]])} · ${pressure(view.heads[item.ids[0]])} бар</span><b>${fmt(item.flow)} л/мин</b></button>`).join('')+'</div><p class="fine">Предварительные очереди без расчёта труб и насоса. Нажмите на очередь, чтобы выделить её на плане.</p>'
  const g=[]
  z.items.forEach((item,i)=>item.ids.forEach(id=>g[id]=i+1))
  view.rows=view.heads.map((h,i)=>[i+1,h.role,h.sku,familyName(h),size(h),h.box?'—':fmt(h.arc,1)+'°',pressure(h),fmt(h.flow),g[i]||'—'])
  $('rows').innerHTML=view.rows.map(row=>`<tr class="${focusHead===row[0]?'selected':''}"><td><button data-id="${row[0]}">${row[0]}</button></td>${row.slice(1).map(x=>'<td>'+x+'</td>').join('')}</tr>`).join('')
}
$('zones').onclick=e=>{
  const button=e.target.closest('[data-zone]')
  if(!button)return
  model='';zone=zone===+button.dataset.zone?-1:+button.dataset.zone;focusHead=0;refresh()
}
$('flow').oninput=e=>{zone=-1;modified=true;docState={...docState,flow:e.target.value};hydraulic();paint()}
$('rows').onclick=e=>{
  if(e.target.dataset.id){
    const n=+e.target.dataset.id
    focus(n)
    const [x,y]=mul(view.heads[n-1].p,1/docState.scale/unit())
    const s=$('scroll')
    s.scrollTo(x-s.clientWidth/2,y-s.clientHeight/2);$('studio').scrollIntoView()
  }
}
$('csv').onclick=()=>{
  const fields=['Номер','Позиция','Модель','Тип','Радиус или полоса','Сектор','Давление, бар','Расход до регулировки, л/мин','Очередь','От левого края, м','От верхнего края, м','Начало сектора по часовой от оси X, град','Назначенные соседи','Входящий полив от','Полный радиус, м','Минимум, м','Уменьшение радиуса, %','Источник расхода','Замечания','Достаёт до позиций','Угол контура до настройки, град']
  const rows=view.rows.map((r,i)=>{
    const h=view.heads[i],list=xs=>xs.map(k=>k+1+h.off).join(' / ')
    return [...r,fmt(h.p[0]),fmt(h.p[1]),fmt(h.start,1),list(h.neighbours),list(h.incoming),
      h.box?'':fmt(h.nominal),h.box?'':fmt(h.min,3),h.box?fmt(100*(1-h.factor),1):fmt(100*(1-h.r/h.nominal),1),
      h.flowArc?'Таблица Hunter, '+h.flowArc+'°':'Таблица Hunter',
      [...view.lawns.find(d=>d.i===h.i).warnings,h.series==='Static'?'Отдельная очередь для статики.':'',h.box&&h.factor<1?'Расчётный размер полосы.':''].filter(Boolean).join(' '),outgoing(h).join(' / '),
      h.box||h.role==='Внутри'||h.originalArc==null?'':fmt(h.originalArc,2)]
  })
  download('Deltser-poliv.csv','\uFEFF'+[fields,...rows].map(r=>r.map(s=>'"'+String(s).replaceAll('"','""')+'"').join(';')).join('\r\n'),'text/csv;charset=utf-8')
}
window.onbeforeprint=()=>{
  if(!source)return
  printState=[chosen,focusHead,zone,$('numbers').checked,$('spray').checked,model]
  model=''
  chosen=-1;focusHead=0;zone=-1;$('numbers').checked=$('spray').checked=true
  $('printNote').textContent=source.name+' · '+(docState.budget?'С переливами (эконом)':'Без переливов (подороже)')+' · Предварительный эскиз. Давление указано на сопле. Масштаб печати свободный.'
  refresh()
}
window.onafterprint=()=>{
  if(!printState)return
  ;[chosen,focusHead,zone,$('numbers').checked,$('spray').checked,model]=printState;printState=null;refresh()
}
$('print').onclick=()=>window.print()
