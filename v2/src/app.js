'use strict'
const $=id=>document.getElementById(id), show=(el,b)=>{$(el).hidden=!b}
const {dist,rot,mul,mod,rad,add}=Geo
const icons={help:'M12 22a10 10 0 1 1 0-20 10 10 0 1 1 0 20 M9 9a3 3 0 1 1 4 3q-1 .5-1 2 M12 17v.2',folder:'M2 19V5h7l3 3h10v11H2ZM2 10h20',save:'M12 3v12m-5-5 5 5 5-5M4 15v6h16v-6',upload:'M12 16V3m-5 5 5-5 5 5M4 14v6h16v-6',pen:'M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4',lock:'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3',ruler:'M3 15 15 3l6 6L9 21zM7 12l3 3m0-6 2 2m1-5 3 3',print:'M6 8V3h12v5M6 17H3V8h18v9h-3M6 13h12v8H6z',undo:'M4 5v7h7M4 12c7-11 18-6 16 6',redo:'M20 5v7h-7M20 12C13 1 2 6 4 18',plus:'M4 12h16M12 4v16',minus:'M4 12h16',close:'M5 5l14 14M5 19 19 5',pause:'M8 5v14M16 5v14',play:'M7 4v16l13-8z',trash:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7'}
Object.assign(icons,{
  poly:'M5 5h4v4H5zm10 10h4v4h-4zM3 16h4v4H3zm12-12h5v5h-5zM9 7l6-1m3 3-1 6M7 18l8-1M5 16 7 9',
  rect:'M3 5h18v14H3z',circle:'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18Z',
  oval:'M12 6a10 6 0 1 1 0 12 10 6 0 0 1 0-12Z',
  layers:'M2 8l10-5 10 5-10 5ZM2 12l10 5 10-5M2 16l10 5 10-5',
  arrow:'M4 12h16m-6-6 6 6-6 6',chevron:'m9 6 6 6-6 6',
  tick:'M4 13l5 5L20 6',dots:'M4 12h1m6 0h1m6 0h1'
})
const ic=(name,w=19)=>`<svg aria-hidden="true" width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`
document.querySelectorAll('[data-i]').forEach(b=>b.insertAdjacentHTML('afterbegin',ic(b.dataset.i)))
$('help').setAttribute('aria-label','Как работает расчёт')
$('help').onclick=()=>$('info').showModal()
const names={lawn:'Газон',path:'Дорожка',dry:'Не поливать',drip:'Капля'}
const colors={lawn:'#006c49',path:'#915119',dry:'#ac392b',drip:'#844c9e'}
const fmt=(v,k=2)=>Number(v).toLocaleString('ru-RU',{maximumFractionDigits:k})
// Snap away integration noise only at the display boundary. For example,
// 11.75 m² and 11.749999999999984 m² are the same measured lawn.
const lawnArea=v=>fmt(Number(v.toFixed(8)),1)+' м²'
const percent=v=>v>=99.9999999?'100%':fmt(Math.floor(v*10)/10,1)+'%'
const numeric=v=>{
  const text=String(v).trim().replace(',','.')
  return /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)?Number(text):NaN
}
let timer
function message(s,ms=4800){
  clearTimeout(timer);$('toast').textContent=s;show('toast',!!s)
  if(s&&ms)timer=setTimeout(()=>show('toast',false),ms)
}
function issue(s=''){
  $('length').removeAttribute('aria-invalid')
  $('problem').textContent=s;show('problem',!!s)
}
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
const heroSvg=drawing.slice(0,-6)+exampleLawns.map((p,i)=>{
  const group=previewHeads[i]
  return `<g id="stage${i}">${polyline(p,'#007656',3,'#3dbd8040','', 'pathLength="1" stroke-dasharray="1"')}<g>${group.map(h=>sprayPath(h,20,1.35,false)).join('')}${group.map(h=>circle(mul(h.p,20),7,'#006eac','white',2)).join('')}</g></g>`
}).join('')+'<circle id="pen" r="6" fill="white" stroke="#006449" stroke-width="4"/></svg>'
$('heroPlan').innerHTML=heroSvg
let running=false,epoch=performance.now(),raf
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
  $('pause').setAttribute('aria-label',running?'Показать результат':'Показать расстановку по шагам')
  hero(performance.now())
}
$('pause').onclick=()=>{running=!running;epoch=performance.now();play()}
$('limitsHelp').onclick=()=>{$('info').showModal();$('limits').focus()}
const sketches=[
  ['M5 7H23V21H37V10H50V35H5Z',[[5,7],[23,7],[23,21],[37,21],[37,10],[50,10],[50,35],[27,35],[5,35]]],
  ['M5 7L50 13V27L5 35Z',[[5,7],[27,10],[50,13],[50,27],[27,31],[5,35]]],
  ['M4 7H31V34H4ZM37 11H51V31H37Z',[[4,7],[31,7],[31,34],[4,34],[37,11],[51,11],[51,31],[37,31]]],
  ['M6 17A16 11 35 1 1 31 32A16 11 35 1 1 6 17ZM35 10A9 7 -30 1 1 48 20A9 7 -30 1 1 35 10Z',[[6,17],[16,10],[31,32],[17,35],[19,24],[34,11],[47,7],[48,20],[39,22]]],
  ['M27 4A17 17 0 1 1 27 38A17 17 0 0 1 27 4Z',[[27,4],[42,12],[42,30],[27,38],[12,30],[12,12],[27,21]]],
  ['M10 4H44V38H10Z',[[10,4],[27,4],[44,4],[44,21],[44,38],[27,38],[10,38],[10,21],[27,21]]]
]
const previewIndex={mixedDemo:0,taperDemo:1,smallDemo:2,ovalDemo:3,circleDemo:4,rotorDemo:5}
document.querySelectorAll('.examples button').forEach(el=>{
  const k=previewIndex[el.id]
  const [d,points]=sketches[k]
  const rings=points.map(([x,y])=>'<circle cx="'+x+'" cy="'+y+'" r="'+(k===5?17:k===1&&x<20?18:11)+'"/>').join('')
  el.insertAdjacentHTML('afterbegin','<svg aria-hidden="true" viewBox="0 0 55 42"><defs><clipPath id="s'+k+'"><path d="'+d+'"/></clipPath></defs><path d="'+d+'" stroke="#2b8462" stroke-width="1.5" fill="#d0edcd"/><g stroke="#409eab" stroke-width=".8" clip-path="url(#s'+k+')" fill="#4aacc2" fill-opacity=".09">'+rings+'</g>'+points.map(p=>circle(p,2.1,'#0873a4','white',.9)).join('')+'</svg>')
})
function showPlan(active){
  $('heroPlan').classList.toggle('empty',!active)
  $('emptyPlan').setAttribute('aria-pressed',String(!active))
  $('layoutPlan').setAttribute('aria-pressed',String(active))
  $('pause').disabled=!active
  $('exampleCount').hidden=!active
  running=false;play()
}
$('emptyPlan').onclick=()=>showPlan(false)
$('layoutPlan').onclick=()=>showPlan(true)
play()
let pairTarget=0
let tool='poly',vertex=-1,keyboardPoint=null,heat=false,probeDot=null
// A4 has 186 × 273 mm inside the page margins. Keep room for the legend,
// operating limits and the numerical result, including on portrait plans.
const printRatio=plan=>Math.min(1,.71*plan.w/plan.h)
let printState,source=null,docState=null,prev=[],future=[],mode='',draft=[],editing=-1,moving=null,chosen=-1,focusHead=0,zone=-1,zoom=1,cal=[],view=null,modified=false,loading=null
function setMode(next=''){
  tool='poly';vertex=-1;keyboardPoint=probeDot=null;pairTarget=0
  mode=next;model='';draft=[];moving=null;editing=-1;cal=[];focusHead=0;zone=-1;issue()
}
function cleanProject(d,planImage=source){
  if(!d||!Array.isArray(d.shapes)||d.shapes.length>70||d.scale!==null&&(!Number.isFinite(d.scale)||d.scale<.00001||d.scale>50))throw Error('Проверьте масштаб и число контуров.')
  if(d.shapes.length&&!d.scale)throw Error('Не задан масштаб.')
  for(const [i,s] of d.shapes.entries()){
    if(typeof s?.type!=='string'||!Object.hasOwn(names,s.type)||!Array.isArray(s.points)||s.points.length>160||s.points.some(q=>!Array.isArray(q)||q.length!==2||q.some(x=>!Number.isFinite(x))||q[0]<0||q[0]>planImage.w||q[1]<0||q[1]>planImage.h))throw Error('Проверьте точки контура.')
    const p=s.points.map(q=>mul(q,d.scale)),error=Geo.validate(p)
    if(error)throw Error(error)
    if(s.type==='lawn'&&d.shapes.slice(0,i).some(s2=>s2.type==='lawn'&&Geo.overlap(s2.points,s.points)))throw Error('Газоны пересекаются. Обведите их отдельно или объедините в один контур.')
  }
  if([d.lessSpill,d.budget].some(v=>v!=null&&typeof v!=='boolean'))throw Error('Неверные настройки проекта.')
  return d
}
async function compute(d){
  const list=PlanRunner.jobs(d),lawns=[],heads=[]
  await PlanRunner.prepare(list)
  for(const {i,pair} of list){
    const result=d.budget?pair.budget:pair.regular
    const off=heads.length
    lawns.push({...result,off,i,regularCount:pair.regular.heads.length,budgetCount:pair.budget.heads.length})
    heads.push(...result.heads.map((h,j)=>({...h,i,off,n:off+j+1})))
  }
  const compare=key=>{
    const all=list.map(job=>job.pair[key])
    const peak=Math.max(0,...all.map(x=>x.marginReport.peak))
    const available=all.some(x=>x.heads.length)
    const valid=all.every(x=>x.within&&!x.bad&&x.area>.05)
    const review=!valid||all.some(x=>x.largeGaps||x.heads.some(h=>!h.incoming.length)||x.warnings.some(w=>!w.startsWith('Сложный контур')))
    const area=all.reduce((n,x)=>n+x.area,0)
    const outside=area?100*all.reduce((n,x)=>n+x.spill,0)/area:0
    const edge=!available?'Нет расстановки':peak<1e-6?'В границах':peak<.01?'За край < 1 см':
      'За край ≈ '+(peak<1?fmt(peak*100,0)+' см':fmt(peak,2)+' м')
    return {edge,valid,review,outside,area}
  }
  return {lawns,heads,normal:compare('regular'),economy:compare('budget')}
}
function refresh(){controls();render();inspect();paint()}
async function commit(change,select=-1,after=''){
  if(PlanRunner.busy)return false
  try{
    const d=cleanProject({...docState,...change}),v=await compute(d)
    prev.push(docState);if(prev.length>25)prev.shift();future=[]
    docState=d;view=v;chosen=select;setMode(after);modified=true;refresh()
    return true
  }catch(e){controls();if(e.name==='AbortError')message(e.message);else issue(e.message);return false}
}
function showPlanName(){
  const title=source.name
  const page=title.match(/ · лист [0-9]{1,9} из [0-9]{1,9}$/)?.[0]||''
  $('fileName').textContent=title.slice(0,title.length-page.length)
  $('filePage').textContent=page
  $('file').title=title
  $('file').setAttribute('aria-label','Сведения о плане. '+title)
}
$('file').onclick=()=>{
  if(!source)return
  $('planName').textContent=source.name
  $('planResolution').textContent=source.w+' × '+source.h+' пикселей'
  $('planScale').textContent=$('scale').textContent
  $('planInfo').showModal()
}
async function loadWorkspace(image,title,d,selected=-1){
  if(PlanRunner.busy)return
  if(!image.src||!image.naturalWidth||!image.naturalHeight)throw Error('Не удалось открыть изображение.')
  // A resize can arrive during the first worker job. Publish the new image,
  // scale and layout together only after a successful calculation.
  const nextImage={src:image.src,name:String(title).slice(0,512),w:image.naturalWidth,h:image.naturalHeight}
  const data=d||{shapes:[],scale:null,paths:false,flow:''}
  PlanRunner.clear()
  let nextView
  try{cleanProject(data,nextImage);nextView=await compute(data)}catch(e){
    if(e.name==='AbortError'){message(e.message);return}
    throw e
  }
  source=nextImage;view=nextView;docState=data;prev=[];future=[];chosen=selected;modified=false;zoom=1;heat=false
  setMode(!data.scale?'measure':data.shapes.length?'':'lawn')
  $('base').src=source.src;showPlanName()
  $('drawing').setAttribute('viewBox','0 0 '+source.w+' '+source.h)
  $('sheet').style.aspectRatio=source.w+' / '+source.h
  $('sheet').style.width='100%';$('sheet').style.setProperty('--printWidth',(100*printRatio(source))+'%')
  $('scroll').scrollTo(0,0);$('numbers').checked=$('spray').checked=true
  show('intro',false);show('studio',true);cancelAnimationFrame(raf)
  message('');window.scrollTo(0,0);fitSheet();refresh()
  $('drawing').focus({preventScroll:true})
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
// The only entry point that can replace a workspace. A cancelled reader
// may still finish decoding, but it can never promote its old result.
async function openSource(name,read,title='Открываем план'){
  if(loading||PlanRunner.busy||!canLeave())return
  const request=new AbortController(),signal=request.signal,modal=$('opening')
  loading=request
  message('')
  const cancel=e=>{
    e.preventDefault()
    if(loading!==request)return
    request.abort()
    loading=null
    modal.close()
    message('Открытие отменено. Изменения не применены.')
  }
  modal.oncancel=$('stopOpen').onclick=cancel
  $('openingTitle').textContent=title
  $('importFile').textContent=name
  show('pages',false);show('pdfUse',false);show('openSpinner',true)
  modal.showModal()
  try{
    const args=await read(signal)
    signal.throwIfAborted()
    modal.close()
    await loadWorkspace(...args)
  }catch(e){
    if(signal.aborted)return
    const note=title==='Готовим пример'?'Не удалось рассчитать пример. Откройте его ещё раз.':e instanceof SyntaxError?'Не удалось открыть проект. Проверьте файл JSON.':
      e.name==='AbortError'?e.message:
      e instanceof Error&&/[а-яё]/i.test(e.message)?e.message:'Не удалось открыть план. Проверьте файл и повторите попытку.'
    message(note,8500)
  }finally{
    if(loading===request){
      loading=null
      if(modal.open)modal.close()
    }
  }
}
async function openFile(f,project=false){
  if(!f)return
  return openSource(f.name,async signal=>{
    const limit=project?60:30
    if(f.size>limit*1024**2)throw Error('Слишком большой файл. Выберите файл до '+limit+' МБ.')
    let url,meta=null,title=f.name,selected=-1
    if(project){
      const data=JSON.parse(await f.text())
      signal.throwIfAborted()
      if(data?.version!==2||typeof data.image!=='string'||!/^data:image\/(png|jpeg|webp);base64,/.test(data.image)||typeof data.name!=='string')throw Error('Выберите проект Deltser версии 2 в формате JSON.')
      url=data.image;title=data.name
      // Only restore geometry and settings. The current catalogue always
      // determines the sprinklers, including on old or edited project files.
      const {shapes,scale,paths,flow,lessSpill,budget}=data.plan||{}
      if(!Array.isArray(shapes)||shapes.length>70||typeof flow!=='string'||typeof paths!=='boolean')throw Error('Неверный формат проекта. Выберите файл JSON, сохранённый в Deltser.')
      meta={shapes:shapes.map(s=>({type:s?.type,points:s?.points})),scale,paths,flow,lessSpill,budget}
      if(shapes.length===1&&shapes[0]?.type==='lawn')selected=0
    }else if(/\.pdf$/i.test(f.name)||f.type==='application/pdf'){
      const buffer=await f.arrayBuffer()
      signal.throwIfAborted()
      const {canvas,number,count}=await readPdf(buffer,signal)
      signal.throwIfAborted()
      if(count>1)title=f.name.slice(0,480)+' · лист '+number+' из '+count
      url=canvas.toDataURL('image/png')
    }else{
      const ext=f.name.split('.').pop().toLowerCase()
      const mime=f.type||({jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',png:'image/png'})[ext]
      if(!/^image\/(jpeg|webp|png)$/.test(mime))throw Error('Поддерживаются JPEG, PNG, WebP и PDF. Для JSON выберите «Открыть проект».')
      url=await asData(f.type?f:f.slice(0,f.size,mime))
    }
    signal.throwIfAborted()
    let img=await decode(url)
    signal.throwIfAborted()
    if(!project&&Math.max(img.naturalWidth,img.naturalHeight)>3600){
      const c=document.createElement('canvas'),k=3600/Math.max(img.naturalWidth,img.naturalHeight)
      c.width=Math.max(1,Math.round(img.naturalWidth*k));c.height=Math.max(1,Math.round(img.naturalHeight*k))
      c.getContext('2d').drawImage(img,0,0,c.width,c.height);img=await decode(c.toDataURL('image/webp',.95))
    }
    return [img,title,meta,selected]
  },project?'Открываем проект':'Открываем план')
}
function download(name,content,type){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([content],{type}));a.download=name;a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),15000)
}
const sampleSources={}
sampleSources.demo=async()=>{
  const im=await decode('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(drawing))
  const canvas=document.createElement('canvas')
  canvas.width=1520;canvas.height=1148
  canvas.getContext('2d').drawImage(im,0,0)
  const image=await decode(canvas.toDataURL())
  return [image,'Учебный участок 34 × 24 м',{shapes:[],scale:1/40,paths:false,flow:''}]
}
// Example geometry only. The demo follows the same calculation path as a saved lawn.
sampleSources.mixedDemo=async()=>{
  const im=await decode('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(drawing))
  const canvas=document.createElement('canvas')
  const x=430,y=37,w=290,h=172,s=6
  canvas.width=w*s;canvas.height=h*s
  canvas.getContext('2d').drawImage(im,2*x,2*y,w*2,h*2,0,0,canvas.width,canvas.height)
  const image=await decode(canvas.toDataURL())
  const outline=[[0.642,0.295],[5.277,0.482],[5.325,4.692],[9.004,4.917],[9.372,0.352],[11.451,0.509],[11.483,5.558],[0.843,5.421]]
  const points=outline.map(([u,v])=>[(455-x+20*u)*s,(62-y+20*v)*s])
  return [image,'Учебный газон • Узкий переход',{shapes:[{type:'lawn',points}],scale:1/(20*s),paths:false,flow:''},0]
}
// These examples supply only the image, scale and vertices.
async function trial(canvas,title,points,scale){
  const image=await decode(canvas.toDataURL())
  return [image,title,{shapes:[{type:'lawn',points}],scale,paths:false,flow:''},0]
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
  return [image,circle?'Учебный газон • Круг':'Учебные газоны • Два овала',{shapes,scale:1/s,paths:false,flow:''},circle?0:-1]
}
sampleSources.ovalDemo=()=>curvedExample(false)
sampleSources.circleDemo=()=>curvedExample(true)
sampleSources.taperDemo=async()=>{
  const im=await decode('data:image/svg+xml;charset=utf-8,'+encodeURIComponent(drawing))
  const canvas=document.createElement('canvas'),s=4
  canvas.width=424*s;canvas.height=238*s
  canvas.getContext('2d').drawImage(im,18,24,848,476,0,0,canvas.width,canvas.height)
  const outline=[[0,0],[15.75,-.062],[15.656,7.673],[.062,2.889]]
  return trial(canvas,'Учебный газон • Трапеция',outline.map(([x,y])=>[(50+20*x)*s,(53+20*y)*s]),1/(20*s))
}
// Three editable outlines, no stored models or precomputed positions.
sampleSources.smallDemo=async()=>{
  const c=document.createElement('canvas'),s=100
  c.width=1950;c.height=900
  const ctx=c.getContext('2d')
  ctx.fillStyle='#f6f7f0';ctx.fillRect(0,0,c.width,c.height)
  ctx.strokeStyle='#e3e9df';ctx.lineWidth=2
  ctx.beginPath()
  for(let x=50;x<c.width;x+=s){ctx.moveTo(x,0);ctx.lineTo(x,c.height)}
  for(let y=50;y<c.height;y+=s){ctx.moveTo(0,y);ctx.lineTo(c.width,y)}
  ctx.stroke()
  function plot(x,y,outline){
    const points=outline.map(([u,v])=>[(u+x)*s,(v+y)*s])
    ctx.beginPath();points.forEach(([a,b])=>ctx.lineTo(a,b));ctx.closePath()
    ctx.fillStyle='#d2eab6';ctx.fill();ctx.lineWidth=6;ctx.strokeStyle='#75995a';ctx.stroke()
    return {type:'lawn',points}
  }
  const shapes=[
    plot(1,2,[[0,0],[6,0],[10,1.7],[10,3.3],[6,5],[0,5]]),
    plot(12.2,1.5,[[0,0],[3,0],[2.5,2],[0,1.5]]),
    plot(12.2,5.3,[[0,0],[6.5,0],[6.5,1.5],[2,1.5],[2,2.5],[0,2.5]])
  ]
  ctx.fillStyle='#46675c';ctx.font='32px Segoe UI,Arial'
  ctx.fillText('1 клетка = 1 м',100,818)
  const image=await decode(c.toDataURL())
  return [image,'Учебный участок • MP и статика',{shapes,scale:1/s,paths:false,flow:'80'},-1]
}
sampleSources.rotorDemo=async()=>{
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
  return trial(c,'Учебный газон • Роторы 20 × 20 м',[[120,120],[1320,120],[1320,1320],[120,1320]],1/60)
}
for(const [id,read] of Object.entries(sampleSources)){
  const sample=$(id)
  sample.onclick=()=>openSource(id==='demo'?'Учебный участок':sample.textContent.trim(),read,'Готовим пример')
}
$('save').onclick=()=>{
  if(mode&&draft.length||cal.length)return issue('Сначала завершите или отмените текущее действие.')
  download('Deltser-plan.json',JSON.stringify({version:2,calculation:$('version').textContent,name:source.name,image:source.src,plan:docState}),'application/json')
  modified=false;message('Проект выгружен в JSON. Вернуться к нему можно через «Открыть проект».')
}
$('home').onclick=()=>{if(source&&canLeave()){setMode();source=null;view=null;modified=false;PlanRunner.clear();show('stageNav',false);document.body.classList.remove('editing');show('intro',true);show('studio',false);show('save',false);show('restore',true);window.scrollTo(0,0);play()}}
$('pick').onclick=$('new').onclick=()=>$('upload').click()
$('restore').onclick=()=>$('json').click()
for(const id of ['upload','json'])$(id).onchange=e=>{openFile(e.target.files[0],id==='json');e.target.value=''}
for(const k of ['dragover','drop','dragleave'])$('drop').addEventListener(k,e=>{
  e.preventDefault();$('drop').classList.toggle('over',k==='dragover')
  if(k==='drop'){
    const file=e.dataTransfer.files[0]
    openFile(file,/\.json$/i.test(file?.name))
  }
})
window.onbeforeunload=e=>{if(source&&(modified||draft.length||cal.length)){e.preventDefault();e.returnValue=true}}
async function history(undo){
  if(PlanRunner.busy)return
  if(editing>=0||!undo&&(draft.length||cal.length))return
  if(mode==='measure'&&cal.length&&undo){cal.pop();issue();controls();paint();return}
  if(mode&&editing<0&&draft.length&&undo){draft.pop();controls();paint();return}
  const from=undo?prev:future
  if(!from.length)return
  try{view=await compute(from.at(-1))}catch(e){message(e.message);return}
  ;(undo?future:prev).push(docState);docState=from.pop();modified=true
  setMode(docState.scale?'':'measure');chosen=-1;refresh()
}
async function changeHistory(back){
  const current=back?$('undo'):$('redo'),next=back?$('redo'):$('undo')
  const focused=document.activeElement===current
  await history(back)
  if(focused&&current.disabled){
    if(!next.disabled)next.focus({preventScroll:true})
    else showPlanFocus()
  }
}
$('undo').onclick=()=>changeHistory(true);$('redo').onclick=()=>changeHistory(false)
$('measure').onclick=()=>{if(draft.length)return issue('Сначала завершите контур.');setMode('measure');refresh();showPlanFocus()}
function measuredLength(){
  const n=numeric($('length').value)
  return n>0&&n<=2000?n:0
}
$('length').oninput=()=>{
  if($('length').hasAttribute('aria-invalid')&&measuredLength())issue()
}
$('lengthForm').onsubmit=async e=>{
  e.preventDefault()
  const n=measuredLength()
  if(!n||cal.length!==2){
    issue('Введите длину больше 0 и до 2000 метров.')
    $('length').setAttribute('aria-invalid','true')
    $('length').focus()
    return
  }
  const scale=n/dist(...cal)
  if(await commit({scale},-1,docState.shapes.length?'':'lawn'))$('drawing').focus({preventScroll:true})
}
$('paths').onchange=()=>commit({paths:$('paths').checked},chosen)
for(const [id,budget] of [['economy',true],['careful',false]]){
  $(id).onclick=()=>{if(!!docState.budget!==budget)commit({budget},chosen)}
}
$('types').onclick=e=>{
  const name=e.target.closest('button')?.dataset.type
  if(!name||name===mode&&draft.length)return
  if(editing>=0||draft.length)return issue('Завершите контур или нажмите «Отмена».')
  setMode(name);chosen=-1;refresh();$('drawing').focus({preventScroll:true})
}
$('cancel').onclick=()=>{if(mode){setMode(docState.scale?'':'measure');refresh();showPlanFocus()}}
async function finish(points=draft){
  const shapes=docState.shapes.slice(),i=editing>=0?editing:shapes.length
  if(points.length<3)return issue('Добавьте ещё точки.')
  shapes[i]={type:mode,points:points.slice()}
  const done=await commit({shapes},i)
  if(done)showPlanFocus()
  return done
}
$('done').onclick=()=>finish()
function fitSheet(){
  if(!source||$('studio').hidden||printState)return
  const sc=$('scroll'),max=parseFloat(getComputedStyle(sc).maxHeight)
  const base=Math.min(sc.getBoundingClientRect().width,Number.isFinite(max)?max*source.w/source.h:Infinity)
  $('sheet').style.width=(Math.floor(base*zoom*10)/10)+'px'
}
function scaleView(k){
  const s=$('scroll'),r=$('sheet').getBoundingClientRect()
  const x=Math.max(.0,Math.min(1,(s.scrollLeft+Math.min(s.clientWidth,r.width)/2)/r.width))
  const y=Math.max(.0,Math.min(1,(s.scrollTop+Math.min(s.clientHeight,r.height)/2)/r.height))
  zoom=Math.max(1,Math.min(8,k));fitSheet()
  const now=$('sheet').getBoundingClientRect()
  s.scrollTo(x*now.width-s.clientWidth/2,y*now.height-s.clientHeight/2)
  controls();paint()
}
window.addEventListener('resize',()=>{if(source){fitSheet();paint()}})
$('minus').onclick=()=>scaleView(zoom/1.5);$('plus').onclick=()=>scaleView(zoom*1.5);$('fit').onclick=()=>scaleView(1)
function controls(){
  const scale=docState.scale
  issue()
  show('restore',false);show('save',true)
  show('types',!!scale&&mode!=='measure')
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
  for(const [id,info] of [['careful',view.normal],['economy',view.economy]]){
    const el=$(id+'Edge')
    el.textContent=info.edge
    $(id+'Area').textContent=info.area?'Площадь за краем '+fmt(info.outside,2)+'%':''
    show(id+'Flag',info.review)
    $(id).title=info.edge+(info.review?'. Проверьте замечания к схеме.':'')
  }
  const regular=view.lawns.reduce((n,d)=>n+d.regularCount,0)
  const savings=regular-view.lawns.reduce((n,d)=>n+d.budgetCount,0)
  const comparison=savings>0?'В экономном варианте на '+savings+' шт. меньше.':
    savings<0?'В экономном варианте на '+(-savings)+' шт. больше.':
    regular?'Число одинаковое — по '+regular+' шт. Сравните выход и долив.':'Проверьте границы и масштаб.'
  const goal=docState.budget?
    'Цель — до 2 м за край. Дальше 50 см могут поливать не более трёх дождевателей на газон.':
    'Цель — до 5% площади за краем, на овалах до 12%.'
  $('planHint').textContent=comparison+' '+goal
  $('print').disabled=!view.heads.length||!!draft.length||mode==='measure'
  $('scale').textContent=scale?'100 пикселей плана ≈ '+fmt(scale*100)+' м':'Масштаб не задан'
  $('fit').textContent=Math.round(zoom*100)+'%';$('plus').disabled=zoom>=8;$('minus').disabled=zoom<=1
  $('types').querySelectorAll('button').forEach(b=>{b.classList.toggle('active',b.dataset.type===mode);b.disabled=!!draft.length&&mode!==b.dataset.type})
  $('prompt').textContent=mode==='measure'?['Отметьте начало отрезка известной длины.','Теперь отметьте второй конец отрезка.','Укажите длину отрезка в метрах.'][cal.length]:
    editing>=0?'Перетащите точки на плане и примените правки.':
    mode?(draft.length>=3?'Нажмите на первую точку, чтобы замкнуть контур.':!draft.length&&source.name.startsWith('Учебный')&&mode==='lawn'?'Масштаб задан. Обведите зелёный газон по углам.':'Отметьте точки по краю области «'+names[mode]+'».'):
    'Выберите дождеватель или добавьте ещё один контур.'
  const measuring=mode==='measure',drawing=!!mode&&!measuring&&editing<0
  const calculated=!!view.lawns.length
  document.body.classList.add('editing')
  show('stageNav',true)
  const step=measuring?1:!calculated||drawing&&draft.length?2:3
  Array.from($('stageNav').children).forEach((el,i)=>{
    el.classList.toggle('past',i<step)
    if(i===step)el.setAttribute('aria-current','step')
    else el.removeAttribute('aria-current')
  })
  show('plans',calculated&&!measuring)
  show('pathOption',docState.shapes.some(s=>s.type==='path'))
  show('layers',calculated&&!measuring)
  show('drawingTools',drawing)
  show('done',!!mode&&!measuring&&tool==='poly')
  show('dropPoint',editing>=0)
  $('dropPoint').disabled=vertex<0||draft.length<4
  $('csv').disabled=!!draft.length||mode==='measure'
  $('tools').querySelectorAll('button').forEach(el=>{
    el.setAttribute('aria-pressed',String(tool===el.dataset.tool))
    el.disabled=!!draft.length&&tool!==el.dataset.tool
  })
  $('types').querySelectorAll('button').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.type===mode)))
  $('drawing').classList.toggle('marking',!!mode)
  $('drawing').classList.toggle('moving',editing>=0)
  const active=heat&&calculated&&!mode&&!printState
  $('mapToggle').setAttribute('aria-pressed',String(active))
  $('mapToggle').disabled=!!mode
  $('spray').disabled=active
  show('mapKey',active)
  if(!active||!probeDot)show('nextDry',false)
  if(!probeDot)$('probe').textContent='Нажмите на газон, чтобы узнать, сколько дождевателей поливают эту точку.'
  if(drawing&&tool!=='poly')$('prompt').textContent=DrawTools.steps[tool][draft.length]||'Проверьте границы.'
  if(editing>=0)$('prompt').textContent='Перетащите вершину или нажмите на плюс, чтобы добавить точку.'
  $('prompt').parentElement.classList.toggle('idle',!mode)
  $('toolbar').classList.toggle('measuring',measuring)
}
$('tools').onclick=e=>{
  const id=e.target.closest('button')?.dataset.tool
  if(!id||draft.length||editing>=0)return
  tool=id;keyboardPoint=null;controls();paint()
  $('drawing').focus({preventScroll:true})
}
$('dropPoint').onclick=()=>{
  if(editing<0||vertex<0||draft.length<4)return
  draft.splice(vertex,1);vertex=-1;controls();paint();showPlanFocus()
}
$('mapToggle').onclick=()=>{
  if(mode)return
  heat=!heat;probeDot=null;model='';zone=-1;focusHead=0;refresh()
}
function placeQuick(q){
  if(draft.length&&dist(draft.at(-1),q)<unit()*2.5)return issue('Выберите другую точку.')
  const points=draft.concat([q])
  if(points.length<DrawTools.required[tool]){
    draft.push(q);controls();paint()
    return
  }
  const problem=DrawTools.validate(tool,points,source.w,source.h)
  if(problem)return issue(problem)
  const polygon=DrawTools.shape(tool,points).map(([x,y])=>[Math.max(0,Math.min(x,source.w)),Math.max(0,Math.min(y,source.h))])
  finish(polygon)
}
function preview(q){
  const g=$('preview')
  if(!g||moving)return
  const u=unit(),line=mode==='measure'?cal:draft
  if(!q||editing>=0||!mode||!line.length||mode==='measure'&&cal.length>1){g.innerHTML='';return}
  const items=line.concat([q]),manual=mode==='measure'||tool==='poly'
  const quick=!manual&&items.length===DrawTools.required[tool]
  const vertices=quick?DrawTools.shape(tool,items):[line.at(-1),q]
  const col=mode==='measure'?'#7949a5':quick&&DrawTools.validate(tool,items,source.w,source.h)?'#b03928':colors[mode]
  const length=mode==='measure'?'':DrawTools.hints(tool,items,docState.scale,fmt)
  let svg=polyline(vertices,col,2*u,quick?col+'20':'none',quick?'polygon':'polyline','stroke-dasharray="'+5*u+' '+3*u+'"')
  if(manual&&line.length>=2)svg+=polyline([line[0],q],col,1.3*u,'none','polyline','stroke-dasharray="'+4*u+' '+5*u+'"')
  if(length){
    const w=(length.length*7+18)*u,x=Math.max(0,Math.min(q[0]+12*u,source.w-w-3*u)),y=q[1]<40*u?q[1]+13*u:q[1]-34*u
    svg+='<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+24*u+'" rx="'+5*u+'" fill="#0b3933"/><text x="'+(x+w/2)+'" y="'+(y+16*u)+'" fill="white" text-anchor="middle" font-size="'+12*u+'">'+length+'</text>'
  }
  g.innerHTML=svg
}
function probeAt(q,fixed=false){
  if(!heat||mode)return
  $('probe').textContent=CoverageLayer.probe(q,docState,view)
  if(fixed){probeDot=q;show('nextDry',false);focusHead=0;paint();inspect()}
}
function point(e){
  const r=$('drawing').getBoundingClientRect()
  return [Math.min(source.w,Math.max(0,(e.clientX-r.left)*source.w/r.width)),Math.min(source.h,Math.max(0,(e.clientY-r.top)*source.h/r.height))]
}
function unit(){
  // beforeprint may run before print CSS applies. Keep numbers legible on
  // A4 even when the editor has zoomed into a small part of the plan.
  if(printState)return source.w/(186*96/25.4*printRatio(source))
  return source.w/Math.max(1,$('drawing').getBoundingClientRect().width)
}
// Keep the action and its result in the same viewport, including when the
// controls sit below the diagram on a phone. Do not reset a manual zoom
// unless the user requests a selection that spans the whole plan.
function showPlanFocus(full=false){
  if(!source||printState)return
  if(full&&zoom>1)scaleView(1)
  const sheet=$('scroll')
  $('drawing').focus({preventScroll:true})
  const from=(mode?$('prompt').parentElement:sheet).getBoundingClientRect().top
  const end=(model||zone>=0?$('filterBar'):focusHead?$('peek'):sheet).getBoundingClientRect().bottom
  if(from<4||end>innerHeight-4){
    const space=Math.max(6,Math.min(88,(innerHeight-end+from)/2))
    window.scrollBy({top:from-space,behavior:'instant'})
  }
}
function panTo(pt){
  const sc=$('scroll'),[x,y]=mul(pt,1/unit())
  sc.scrollTo(x-sc.clientWidth/2,y-sc.clientHeight/2)
}
function showFilter(){
  const label=model?'Модель '+model:zone>=0?'Очередь '+(zone+1):''
  const count=model?view.heads.filter(h=>groupName(h)===model&&(chosen<0||h.i===chosen)).length:view.zones?.items[zone]?.ids.length
  $('filterLabel').textContent=label?label+' · '+count+' шт.':''
  show('filterBar',!!label&&!mode)
}
$('clearFilter').onclick=()=>{model='';zone=-1;refresh();showPlanFocus()}
function focus(n){
  if(mode==='measure'||mode&&draft.length)return
  const h=view.heads[n-1];if(!h)return
  const was=focusHead;setMode();chosen=h.i;focusHead=was===n?0:n;refresh()
}
function place(e,at){
  if(!source||moving||PlanRunner.busy)return
  const q=at||point(e)
  if(mode==='measure'){
    if(cal.length>=2)return
    if(cal.length&&dist(cal[0],q)<Math.min(12*unit(),source.w/20))return issue('Отметьте более длинный отрезок для точности.')
    cal.push(q);issue();controls();paint()
    if(cal.length===2){$('length').value='';$('length').focus()}
  }else if(mode&&editing<0){
    if(tool!=='poly')return placeQuick(q)
    if(draft.length>=3&&dist(draft[0],q)<=unit()*14)return finish()
    if(draft.length>=160)return issue('Замкните контур или уменьшите число точек.')
    if(draft.length&&dist(draft.at(-1),q)<unit()*2.5)return
    draft.push(q);controls();paint()
  }else if(editing<0){
    let n=Number(e.target.closest('[data-head]')?.dataset.head)
    if(n)return focus(n)
    if(heat)return probeAt(q,true)
    const b=e.target.closest('[data-shape]')
    model='';chosen=b?Number(b.dataset.shape):-1;focusHead=0;zone=-1;refresh()
  }
}
$('drawing').onclick=e=>{if(!e.detail&&e.target.dataset.head)return;keyboardPoint=null;place(e)}
function insertVertex(i){
  if(draft.length>=160){issue('В этом контуре уже 160 точек.');return false}
  vertex=i+1;draft.splice(vertex,0,Geo.lerp(draft[i],Geo.next(draft,i),.5))
  return true
}
$('drawing').onkeydown=e=>{
  if(PlanRunner.busy||moving)return
  if(editing>=0&&e.target.dataset.insert!=null&&(e.key==='Enter'||e.key===' ')){
    e.preventDefault()
    if(insertVertex(+e.target.dataset.insert)){
      controls();paint();$('drawing').querySelector('[data-v="'+vertex+'"]').focus({preventScroll:true})
    }
    return
  }
  const id=e.target.dataset.head
  if(id&&(e.key==='Enter'||e.key===' ')){
    e.preventDefault();focus(+id)
    $('drawing').querySelector('[data-head="'+id+'"]')?.focus({preventScroll:true})
    return
  }
  if(e.target.dataset.v!=null)vertex=+e.target.dataset.v
  if(e.key==='Delete'||e.key==='Backspace'){
    if(editing>=0){e.preventDefault();controls();$('dropPoint').click();$('drawing').focus({preventScroll:true})}
    return
  }
  if(e.key==='Enter'||e.key===' '){
    e.preventDefault()
    if(editing>=0){if(e.key==='Enter')finish();return}
    if(keyboardPoint||mode)place(e,keyboardPoint||[source.w/2,source.h/2])
    return
  }
  const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
  if(!delta)return
  e.preventDefault()
  const u=unit()
  if(editing>=0&&vertex<0)vertex=0
  const at=editing>=0?draft[vertex]:keyboardPoint||[source.w*.5,source.h*.5]
  const [x,y]=add(at,mul(delta,u*(e.shiftKey?15:e.altKey?1:4)))
  const pt=[Math.max(0,Math.min(x,source.w)),Math.max(0,Math.min(y,source.h))]
  if(editing>=0)draft[vertex]=pt
  else keyboardPoint=pt
  controls();paint();preview(pt)
  if(heat&&!mode)probeAt(pt,true)
  const selected=editing>=0?$('drawing').querySelector('[data-v="'+vertex+'"]'):null
  ;(selected||$('drawing')).focus({preventScroll:true})
  if(zoom>1){
    const sc=$('scroll'),[a,b]=mul(pt,1/u)
    if(a<sc.scrollLeft+12||b<sc.scrollTop+12||a>sc.scrollLeft+sc.clientWidth-12||b>sc.scrollTop+sc.clientHeight-12)panTo(pt)
  }
}
$('drawing').onpointerdown=e=>{
  if(editing<0||e.button!==0)return
  const plus=e.target.dataset.insert
  if(plus==null&&e.target.dataset.v==null)return
  const was=draft.slice()
  if(plus!=null){
    if(!insertVertex(+plus))return
  }else vertex=+e.target.dataset.v
  moving={idx:vertex,pid:e.pointerId,was,origin:point(e),newPoint:plus!=null}
  $('drawing').setPointerCapture(e.pointerId)
  controls();paint()
}
$('drawing').onpointermove=e=>{
  if(moving?.pid===e.pointerId){
    const q=point(e)
    if(dist(q,moving.origin)>2*unit())moving.drag=true
    if(moving.drag){draft[moving.idx]=q;paint()}
  }else if(!moving&&e.pointerType!=='touch'){
    if(heat&&!mode&&!probeDot)probeAt(point(e))
    else preview(point(e))
  }
}
$('drawing').onpointerleave=()=>preview(null)
$('drawing').onpointerup=e=>{
  if(moving?.pid!==e.pointerId)return
  if(moving.drag)draft[moving.idx]=point(e)
  moving=null;paint()
  $('drawing').querySelector('[data-v="'+vertex+'"]')?.focus({preventScroll:true})
}
$('drawing').onpointercancel=()=>{
  if(moving){draft=moving.was;moving=null;vertex=-1;controls();paint()}
}
window.addEventListener('keydown',e=>{
  if(!source||loading||$('info').open||$('planInfo').open||$('working').open)return
  if(e.target.tagName==='INPUT'&&!(e.key==='Escape'&&e.target===$('length')))return
  if(e.key==='Escape'){
    if(mode)$('cancel').click()
    else if(probeDot||focusHead||model||zone>=0){probeDot=null;setMode();refresh()}
    else if(heat)$('mapToggle').click()
  }
  if((e.ctrlKey||e.metaKey)&&(e.code==='KeyZ'||e.key.toLowerCase()==='z')){e.preventDefault();history(!e.shiftKey)}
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
  const mapActive=heat&&!mode&&!printState
  docState.shapes.forEach((sh,i)=>{
    if(i===editing)return
    let col=colors[sh.type],attrs='data-shape="'+i+'" fill-opacity=".12" '+(sh.type==='drip'?'stroke-dasharray="'+(7*u)+' '+(4*u)+'"':'')
    out+=polyline(sh.points,col,u*(i===chosen?2.7:1.7),col,'',attrs)
  })
  const active=model?view.heads.flatMap((h,i)=>groupName(h)===model&&(chosen<0||h.i===chosen)?[i]:[]):view.zones?.items[zone]?.ids
  let points=''
  for(const d of view.lawns){
    if(d.i===editing)continue
    if(mapActive)out+=CoverageLayer.layer(d,docState)
    for(let j=0;j<d.heads.length;j++){
      const h=d.heads[j],idx=d.off+j,sel=focusHead===idx+1,dim=active&&!active.includes(idx)||focusHead>0&&!sel
      if(!mapActive&&$('spray').checked||sel)out+=sprayPath(h,s,u,sel,dim||draft.length)
      if(!draft.length)points+=`<g opacity="${active&&!active.includes(idx)?.25:1}">${marker(h,s,u,idx+1,sel,$('numbers').checked)}</g>`
    }
    if(!draft.length&&(mapActive||$('spray').checked||focusHead>0)){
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
      if(pair.includes(focusHead-1-d.off)&&(!pairTarget||pair.includes(pairTarget-1-d.off)))out+=polyline(pair.map(j=>mul(d.heads[j].p,s)),broken?'#c54a0b':'#005072',2*u,'none','polyline',`stroke-dasharray="${4*u} ${3*u}" pointer-events="none"`)
    }
    if(!mapActive&&d.dots.length)out+='<g opacity=".7" pointer-events="none">'+d.dots.map(q=>circle(mul(q,s),Math.max(.65*u,d.step*s*.61),'#d44325','none',0)).join('')+'</g>'
  }
  if(!mode&&pairTarget&&focusHead){
    const h=view.heads[focusHead-1],target=view.heads[pairTarget-1]
    const near=Geo.reachGap(h,target.p)
    const mark=mul(near.point,s),end=mul(target.p,s)
    const line=[mark,end]
    out+='<g pointer-events="none" data-gap="'+pairTarget+'">'+polyline(line,'white',5*u,'none','polyline')+
      polyline(line,'#af330e',2.6*u,'none','polyline')+circle(mark,3.7*u,'#af330e','white',1.4*u)+
      circle(end,14*u,'none','#af330e',2*u)+'</g>'
  }
  if(mapActive&&probeDot){
    out+=circle(probeDot,10*u,'none','white',5*u,'pointer-events="none"')
    out+=circle(probeDot,10*u,'none','#102b30',2.2*u,'pointer-events="none" data-probe=""')
  }
  if(!mode)out+=points
  else if(!draft.length&&mode!=='measure')out+='<g pointer-events="none" opacity=".5">'+points+'</g>'
  const line=mode==='measure'?cal:draft
  if(line.length){
    let col=mode==='measure'?'#7e32af':colors[mode]
    out+=polyline(line,col,2.5*u,editing>=0?col+'30':'none',editing>=0?'polygon':'polyline')
    if(editing>=0)line.forEach((a,i)=>{
      const b=Geo.next(line,i)
      if(dist(a,b)<46*u)return
      const q=Geo.lerp(a,b,.5)
      out+=circle(q,7.8*u,'white',col,1.3*u)
      out+=polyline([add(q,[-3.4*u,0]),add(q,[3.4*u,0])],col,1.7*u,'none','polyline')
      out+=polyline([add(q,[0,-3.4*u]),add(q,[0,3.4*u])],col,1.7*u,'none','polyline')
      out+=circle(q,12*u,'transparent','none',0,'data-insert="'+i+'" role="button" tabindex="0" aria-label="Добавить точку после вершины '+(i+1)+'"')
    })
    line.forEach((q,i)=>{
      if(i===vertex&&editing>=0)out+=circle(q,11*u,'#53bda473',col,1.4*u)

      out+=circle(q,(i===0?7:5.5)*u,i===0?col:'#fff',i===0?'#fff':col,2*u)
      if(editing>=0)out+=circle(q,12*u,'transparent','none',0,'data-v="'+i+'" tabindex="0" aria-label="Вершина '+(i+1)+'"')
    })
    for(let j=1;j<line.length&&mode!=='measure';j++){
      const a=line[j-1],b=line[j]
      if(dist(a,b)<66*u)continue
      const [x,y]=Geo.lerp(a,b,.5)
      out+=`<text x="${x}" y="${y-6*u}" stroke="#fff" paint-order="stroke" stroke-width="${4*u}" fill="#15372c" font-size="${13*u}" font-weight="bold" text-anchor="middle">${fmt(dist(a,b)*docState.scale)} м</text>`
    }
  }
  if(keyboardPoint){
    out+=circle(keyboardPoint,8*u,'#eef8fb55','#1a333d',1.8*u,'pointer-events="none"')
    out+=circle(keyboardPoint,2*u,'#1a333d','white',u,'pointer-events="none"')
  }
  $('drawing').innerHTML=out+'<g id="preview" pointer-events="none"></g>'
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
function showDry(next=false){
  if(mode||!source||!view)return
  if(!heat)$('mapToggle').click()
  const lawn=view.lawns.find(d=>d.i===chosen)
  const spots=CoverageLayer.dry(lawn?[lawn]:view.lawns,docState,view)
  const sc=$('scroll')
  sc.scrollIntoView({block:'center'})
  if(!spots.length){
    probeDot=null;show('nextDry',false);paint()
    $('probe').textContent='Карта не показывает отдельного сухого пятна. Расчёт площади учитывает и участки меньше ячейки карты.'
    return
  }
  const i=next&&probeDot?(spots.findIndex(s=>dist(s.point,probeDot)<1e-5)+1)%spots.length:0
  setMode()
  if(zoom<2.25)scaleView(2.25)
  const q=spots[i].point
  probeDot=q
  refresh()
  const [x,y]=mul(q,1/unit())
  sc.scrollTo(x-sc.clientWidth/2,y-sc.clientHeight/2)
  show('nextDry',spots.length>1)
  requestAnimationFrame(()=>{if(heat&&probeDot===q)$('mapKey').scrollIntoView({block:'nearest'})})
  $('probe').textContent='Сухое место'+(spots.length>1?' '+(i+1)+' из '+spots.length:'')+'. Сюда не попадает вода.'
  if(!next)$('drawing').focus({preventScroll:true})
}
$('nextDry').onclick=()=>showDry(true)
$('summary').onclick=e=>{
  if(e.target.closest('[data-dry]')&&!mode){showDry();return}
  if(e.target.closest('[data-cover]')&&!mode){
    if(!heat)$('mapToggle').click()
    $('scroll').scrollIntoView({block:'center'})
    $('drawing').focus({preventScroll:true})
    return
  }
  if(e.target.closest('[data-overview]')&&!mode){
    chosen=-1;setMode();refresh();$('summary').focus({preventScroll:true});$('summary').scrollIntoView({block:'nearest'});return
  }
  const link=e.target.closest('[data-check]')
  if(link&&!mode){
    focusHead=0;focus(+link.dataset.check)
    pairTarget=+link.dataset.target||0
    if(pairTarget&&zoom>1)scaleView(1)
    inspect();paint()
    showPlanFocus()
    if(!pairTarget)panTo(mul(view.heads[focusHead-1].p,1/docState.scale))
    return
  }
  const b=e.target.closest('[data-model]')
  if(!b||mode)return
  model=model===b.dataset.model?'':b.dataset.model
  focusHead=0;zone=-1;probeDot=null;heat=false;refresh();showPlanFocus(true)
}
function describeGap(h,target){
  const info=Geo.reachGap(h,target.p)
  const type={radius:'Не хватает радиуса',angle:'Вне сектора',both:'Вне сектора и радиуса',strip:'Вне полосы',covered:'Есть долив'}[info.kind]
  const size=info.gap<.01?'менее 1 см':info.gap<1?fmt(info.gap*100,1)+' см':fmt(info.gap,2)+' м'
  return {...info,from:h.n,to:target.n,circle:h.arc===360,reason:type+' · '+size}
}
function missedPairs(scope){
  const heads=view.heads
  return scope.flatMap(d=>d.broken.map(([i,j])=>{
    const a=heads[d.off+i],b=heads[d.off+j],sides=[]
    if(!b.incoming.includes(i))sides.push(describeGap(a,b))
    if(!a.incoming.includes(j))sides.push(describeGap(b,a))
    return sides.sort((a,b)=>Number(b.circle)-Number(a.circle)||b.gap-a.gap)
  })).filter(sides=>sides.length).sort((a,b)=>Number(b[0].circle)-Number(a[0].circle)||b.length-a.length||b[0].gap-a[0].gap)
}
function pairExplanation(groups){
  const intro='Стрелка идёт от сопла к соседу, до которого оно не достаёт. Расстояние измерено от соседа до ближайшей точки полива.'
  const direction=x=>'<b>№ '+x.from+' → '+x.to+'</b><span>'+(x.circle?'360° · ':'')+x.reason+'</span>'
  if(printState){
    $('printPairs').innerHTML=groups.length?
      '<h3>Проверить пары · '+groups.length+'</h3><p>'+intro+' Для каждого направления указана своя причина.</p><div class="pairGrid">'+
      groups.map(g=>'<div>'+g.map(x=>'<p>'+direction(x)+'</p>').join('')+'</div>').join('')+'</div>':''
    return ''
  }
  return groups.length?'<details class="pairs"><summary>Проверить пары · '+groups.length+'</summary><p class="fine">'+intro+'</p>'+
    groups.map(g=>'<div class="pairGroup">'+g.map(x=>'<button data-check="'+x.from+'" data-target="'+x.to+'">'+direction(x)+ic('chevron',15)+'</button>').join('')+'</div>').join('')+'</details>':''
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
  const gaps=scope.reduce((n,d)=>n+(d.largeGaps||0),0)
  if(gaps)bad.unshift(scope.every(d=>d.round)?
    'У '+gaps+' пар из списка соседей есть недолёт больше 5% расстояния либо сосед вне сектора. Проверьте обратный полив и связи вдоль края.':
    'Проверьте пары с недолётом больше 5% или соседом вне сектора. Таких пар — '+gaps+'.')
  const off=total?sum('spill')/total*100:0
  const maxCount=Math.max(0,...scope.map(d=>d.peak))
  const farthest=scope.reduce((a,d)=>!a||a.marginReport.peak<d.marginReport.peak?d:a,null)
  const reach=farthest?.marginReport
  const distance=reach?.point?(reach.peak<.01?'меньше 1 см':'≈ '+fmt(reach.peak*100,1)+' см')+' у № '+(farthest.off+reach.point.id+1):'0 см'
  const excluded=scope.reduce((n,d)=>n+Math.abs(Geo.area(docState.shapes[d.i].points))*docState.scale**2,0)-total
  const areaText=v=>v>0&&v<.005?'&lt; 0,01':'≈ '+fmt(v)
  const oval=scope.some(d=>d.spillLimit===12),mixed=oval&&scope.some(d=>d.spillLimit===5)
  const limits=mixed?'За краем до 12% на овалах и до 5% на остальных газонах.':oval?'Для овала допускается до 12% за краем.':'За краем до 5%.'
  const curved=scope.filter(d=>d.round)
  const rimPairs=curved.flatMap(d=>d.links.filter(([i,j])=>d.heads[i].arc<360&&d.heads[j].arc<360)
    .map(([i,j])=>d.heads[i].incoming.includes(j)&&d.heads[j].incoming.includes(i)))
  const targets=curved.flatMap(d=>d.heads.filter(h=>h.arc<360).map(h=>h.incoming.some(i=>d.heads[i].arc===360)))
  const mutual=scope.reduce((n,d)=>n+d.links.length-d.broken.length,0)
  const pairs=scope.reduce((n,d)=>n+d.links.length,0)
  const oneWay=pairs-mutual-sum('neither')
  const singled=avg('single'),pref=avg('preferred'),many=avg('excess')
  const unattended=scope.flatMap(d=>d.heads.flatMap((h,j)=>h.incoming.length?[]:[d.off+j+1]))
  const bands=[['dry',Math.max(0,100-avg('coverage'))],['single',singled],['duo',pref],['many',many]]
  const mark=reach?.point?farthest.off+reach.point.id+1:null
  const pairsToCheck=missedPairs(scope)
  const more=pairExplanation(pairsToCheck)
  const sameAll=scope.every(d=>d.within&&!d.bad)&&total>.05
  const stateLabel=docState.budget?'Покрытие и выход за край в пределах экономного варианта':oval?'Оба допуска по площади выполнены':'Сухая площадь и выход за край в пределах 5%'
  const represented=v=>['До части полосовых сопел','Без входящего полива','В острый угол не попадает','Круговые дождеватели не достают'].some(x=>v.startsWith(x))
  const warning=bad.filter(v=>!represented(v)&&!v.startsWith('Сложный контур')&&!v.includes('5% расстояния')&&!v.startsWith('Проверьте пары с недолётом'))
  const missedCircles=pairsToCheck.flat().filter(x=>x.circle)
  const jump=x=>'<button class="link" data-check="'+x.from+'" data-target="'+x.to+'">№ '+x.from+' → '+x.to+'</button>'
  const issues=[
    unattended.length?'Никто не поливает позиции '+unattended.map(n=>'<button class="link" data-check="'+n+'">№ '+n+'</button>').join(', ')+'.':'',
    missedCircles.length?'Круговые сопла не достают до соседей. '+missedCircles.slice(0,3).map(jump).join(', ')+(missedCircles.length>3?' и ещё '+(missedCircles.length-3)+'.':'.'):'',
    ...warning
  ].filter(Boolean)
  if(gaps&&!unattended.length&&!missedCircles.length)issues.push('Есть пары без взаимного долива. '+(printState?'Номера и причины указаны после ведомости.':'Откройте «Проверить пары» ниже.'))
  const status=sameAll?(issues.length?'<p class="fine limitsOnly">'+stateLabel+'.</p>':'<div class="status-ok">'+ic('tick',16)+'<span>'+stateLabel+'</span></div>'):issues.length?'':'<div class="notice">'+(total>.05?'Проверьте расстановку.':'В контуре нет доступной площади.')+'</div>'
  $('summary').innerHTML=lawns.length?
    `<div class="resultTitle"><h2>${title}</h2>${!mode&&selected&&lawns.length>1?'<button class="text" data-overview>Весь участок</button>':''}</div>
    <div class="measureline">${metric(excluded>.005?'Площадь полива':'Площадь',lawnArea(total))}${metric('Дождевателей',scope.reduce((n,d)=>n+d.heads.length,0))}${metric('Покрытие',total?percent(avg('coverage')):'—')}${metric('За контуром',total?fmt(off,2)+'%':'—')}</div>
    ${excluded>.005?'<p class="fine netArea">Из площади газона исключено '+fmt(excluded)+' м².</p>':''}
    ${issues.length?'<div class="notice"><b>Проверьте расстановку</b><br>'+issues.join('<br>')+'</div>':''}
    ${status}
    ${!docState.budget&&(!sameAll||oval)?'<p class="fine">Цель — покрытие от 95%. '+limits+'</p>':''}
    <div class="extent">
      <p class="fine spill-key">За контуром ${areaText(sum('spill'))} м² · ${!mode&&sum('dry')>.005?'<button class="link" data-dry title="Найти сухое место на плане">Без полива '+areaText(sum('dry'))+' м²</button>':'Без полива '+areaText(sum('dry'))+' м²'}</p>
      <p class="fine">Максимальный выход за край ${mark?'<button class="link" data-check="'+mark+'">'+distance+'</button>':distance}</p>
      <p class="fine unitNote">% — площадь за краем относительно газона. Расстояние измерено от границы до самой дальней струи.</p>
    </div>
    ${docState.budget?'<div class="economyNote"><p class="fine">По границе — '+sum('regularCount')+' шт. '+(sum('saved')?'Удалось сократить на '+sum('saved')+' шт.':'Количество совпадает.')+'</p><p class="fine">'+scope.map(d=>'Газон '+(d.i+1)+' · дальше 50 см — '+d.beyond.length+' из 3'+(d.beyond.length?' (№ '+d.beyond.map(j=>j+d.off+1).join(', ')+')':'')+'.').join('<br>')+'</p></div>':''}
    ${total?`<div class="coverSummary">
      <div class="duoLine"><span>Полив от 2–3 дождевателей</span><strong>${fmt(pref,1)}%</strong></div>
      <div class="barChart" aria-hidden="true">${bands.map(([key,n])=>'<i class="'+key+'" style="width:'+n+'%"></i>').join('')}</div>
      <div class="fine mapLegend">${sum('dry')>0?'<span class="dry">Сухо · '+fmt(100-avg('coverage'),2)+'%</span>':''}<span class="single">Один · ${fmt(singled,1)}%</span><span class="many">4 и более · ${fmt(many,1)}%</span></div>
      ${!printState&&!mode&&!heat&&(sum('dry')>.005||singled>1)?'<button data-cover class="link showMap">'+ic('layers',15)+'Показать на карте покрытия</button>':''}
    </div>`:''}
    <p class="fine checkNote">Покрытие показывает, куда попадает вода. Равномерность осадков не рассчитана. До монтажа проверьте давление, расход и взаимный долив с инженером.</p>
    <p class="fine">Взаимный долив у ${mutual} из ${pairs} пар.${oneWay?' В одну сторону — '+oneWay+'.':''}${sum('neither')?' Без долива — '+sum('neither')+'.':''}</p>
    ${targets.length?'<p class="fine">Круговые дождеватели достают до '+targets.filter(Boolean).length+' из '+targets.length+' крайних позиций. Вдоль края взаимный долив у '+rimPairs.filter(Boolean).length+' из '+rimPairs.length+' пар.</p>':''}
    ${more}
    ${scope.some(d=>d.heads.some(h=>h.series==='Static'))?'<p class="supply">'+supplyNote+'</p>':''}
    ${modelLegend(scope)}
    <details class="extra"><summary>Подробности расчёта</summary>
      <p class="fine">${selected?selected.style+'. ':''}Перекрытие — ${percent(avg('overlap'))}. Только один круговой сектор — ${fmt(avg('singleFull'),2)}%. Максимум секторов в точке — ${maxCount}.</p>
      <p class="fine">Площади рассчитаны по границам секторов. Шаг карты до ${fmt(Math.ceil(Math.max(...scope.map(d=>d.step))*100))} см. Равномерность осадков не измерялась.</p>
      ${bad.filter(v=>!represented(v)&&!warning.includes(v)).map(v=>'<p class="fine">'+v+'</p>').join('')}
    </details>`:
    `<div class="coach"><span>${docState.scale&&mode!=='measure'?'Шаг 3 из 4':'Шаг 2 из 4'}</span>
    <h2>${docState.scale&&mode!=='measure'?'Обведите газон':'Задайте масштаб'}</h2>
    ${docState.scale&&mode!=='measure'?'<p>Отметьте углы по порядку и вернитесь к первой точке. Для простой формы выберите инструмент над планом.</p><div class="tip">Дом, дорожки и клумбы можно будет обвести отдельно.</div>':'<p>Найдите на плане отрезок известной длины. Например, сторону забора или размерную линию.</p><svg class="rulerHint" viewBox="0 0 270 82" aria-hidden="true"><rect width="270" height="82" rx="8" fill="#eff6f2"/><path d="M25 42H245M25 29V57M245 29V57" stroke="#718378" stroke-width="1.5"/><path d="M25 42H245" stroke="#863aa0" stroke-dasharray="6 3" stroke-width="2"/><g fill="#803b97" stroke="white" stroke-width="2"><circle cx="25" cy="42" r="7"/><circle cx="245" cy="42" r="7"/></g><text x="135" y="29" text-anchor="middle" fill="#43314e" font-size="16" font-weight="600">12 м</text></svg><p class="fine">Нажмите на оба конца отрезка и введите длину в метрах. Чем длиннее отрезок, тем точнее масштаб.</p><p class="keyHelp">На плане стрелки двигают указатель, <kbd>Enter</kbd> ставит точку.</p>'}
    </div>`
  show('shapeList',!!docState.shapes.length)
  $('shapeList').innerHTML='<h3>Контуры</h3>'+docState.shapes.map((s,i)=>`<div class="item"><button data-select="${i}" class="${chosen===i?'active':'outline'}" ${draft.length||mode==='measure'?'disabled':''}>${names[s.type]} ${i+1}<span>${lawnArea(Math.abs(Geo.area(s.points))*docState.scale**2)}</span></button><button class="icon" data-edit="${i}" title="Изменить" aria-label="Изменить контур ${i+1}" ${draft.length||mode==='measure'?'disabled':''}>${ic('pen',17)}</button><button class="icon" title="Удалить" aria-label="Удалить контур ${i+1}" data-delete="${i}" ${draft.length||mode==='measure'?'disabled':''}>${ic('trash',17)}</button></div>`).join('')+(!mode&&selected&&lawns.length>1?'<div class="infoRow"><button class="text" data-select="-1">Показать весь участок</button></div>':'')
  $('flow').value=docState.flow
  $('flow').disabled=!!draft.length||mode==='measure'
  show('water',!!heads.length);show('schedule',!!heads.length)
  if(mode)$('summary').querySelectorAll('[data-check]').forEach(b=>b.disabled=true)
  hydraulic()
}
function outgoing(h){
  const local=h.n-h.off-1
  return view.heads.filter(g=>g.i===h.i&&g.incoming.includes(local)).map(g=>g.n)
}
function inspect(){
  const h=view.heads[focusHead-1]
  show('detail',!!h)
  show('peek',!!h)
  if(!h)return
  $('peek').innerHTML='<b>№ '+h.n+' · '+h.sku+'</b><span>'+size(h)+(h.box?'':' · '+fmt(h.arc,1)+'°')+'</span><button aria-label="Снять выделение" class="icon">'+ic('close')+'</button>'
  $('peek').querySelector('button').onclick=()=>$('allHeads').click()
  if(pairTarget){
    const target=view.heads[pairTarget-1],why=describeGap(h,target)
    const reply=target.incoming.map(i=>i+1+target.off)
    const text=document.createElement('span');text.className='gapNote'
    text.textContent='№ '+h.n+' → '+target.n+' · '+why.reason+' до зоны полива. '+
      (reply.length?'До № '+target.n+(reply.length===1?' достаёт сопло № ':' достают сопла № ')+reply.join(', ')+'.':'До позиции № '+target.n+' не достаёт ни один сосед.')
    $('peek').append(text)
  }
  const reaches=h.incoming.map(i=>i+1+h.off)
  const links=h.neighbours.map(i=>i+1+h.off)
  const text=h.tip?'Узкий торец газона. Полоса направлена вдоль края. Небольшой недолёт до противоположного дождевателя возможен.':
    h.box?(h.bank?'Полосовые сопла направлены вдоль узкой части газона. На плане показана полная ширина полива.':'Прямоугольная полоса. Соседние позиции чередуются на противоположных сторонах.'):
    h.arc===270&&h.originalArc>270?'Угол контура '+fmt(h.originalArc,2)+'°. Сопло 210–270° выставлено на 270°. Проверьте узкую полоску у края сектора.':
    h.round?(h.arc===360?(h.neighbours.length&&h.neighbours.every(j=>outgoing(h).includes(j+h.off+1))?'Полный круг. До всех назначенных соседей вода доходит.':'Полный круг. Проверьте долив до назначенных соседей.'):'Сектор подобран по дуге газона. Сверьте долив от внутренних дождевателей и соседей по краю.'):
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
  $('allHeads').onclick=()=>{focusHead=pairTarget=0;if(view.lawns.length>1)chosen=-1;refresh();showPlanFocus()}
}
$('shapeList').onclick=e=>{
  const b=e.target.closest('button');if(!b||draft.length||mode==='measure')return
  const t=b.dataset
  if(t.select!=null){chosen=+t.select;setMode();refresh();showPlanFocus(true)}
  if(t.delete!=null)commit({shapes:docState.shapes.filter((_,i)=>i!==+t.delete)})
  if(t.edit!=null){
    const sh=docState.shapes[+t.edit];setMode(sh.type);chosen=editing=+t.edit;draft=sh.points.slice();refresh();showPlanFocus(true)
  }
}
const size=h=>h.box?fmt(h.width)+' × '+fmt(h.length)+' м':fmt(h.r)+' м'
// Keep missing, invalid and insufficient supply distinct even in a CSV
// opened on its own. Never put unvalidated input in a document or in HTML.
function supplyStatus(){
  const raw=docState.flow.trim(),n=numeric(raw)
  const flow=n>0&&n<=5000?n:0,invalid=!!raw&&!flow
  const title=flow?'Подача '+(flow<.001?'менее 0,001':fmt(flow,6))+' л/мин':invalid?'Проверьте подачу воды':'Подача не указана'
  const method=docState.budget?'Экономный':'По границе'
  return {flow,invalid,title,method}
}
function hydraulic(){
  const {flow,invalid,title,method}=supplyStatus()
  const total=view.heads.reduce((sum,h)=>sum+h.flow,0)
  $('flowTotal').textContent='Сумма по всему участку ≈ '+fmt(total)+' л/мин до настройки радиусов. Очереди работают по отдельности.'
  $('flow').setAttribute('aria-invalid',String(invalid))
  $('flowFeedback').textContent=invalid?'Введите больше 0 и не более 5000 л/мин или оставьте поле пустым.':''
  show('flowFeedback',invalid)
  const z=view.zones=Irrigation.zones(view.heads,flow)
  const status=invalid?'Очереди не рассчитаны. Исправьте подачу.':
    !flow?'Очереди не рассчитаны.':'Предварительные очереди.'+
      (z.unassigned.length?' Прочерк означает, что подачи для сопла недостаточно.':'')
  $('scheduleScope').textContent='Весь участок · '+method+'. '+title+'. '+status
  $('zones').innerHTML=!flow?(invalid?'':'<p class="fine">Можно заполнить позже. На расстановку дождевателей это не влияет.</p>'):
    (z.unassigned.length?'<p class="notice">Подача ниже расхода сопел № '+z.unassigned.map(i=>i+1).join(', ')+'. Они остались без очереди. Проверьте подачу и подбор сопел с инженером.</p>':'')+
    (z.items.length?'<div class="infoRow">'+z.items.map((item,i)=>`<button data-zone="${i}" aria-pressed="${zone===i}" ${mode?'disabled':''} class="${zone===i?'active':'outline'}"><span>${i+1} · ${familyName(view.heads[item.ids[0]])} · ${pressure(view.heads[item.ids[0]])} бар</span><b>${fmt(item.flow)} л/мин</b></button>`).join('')+'</div><p class="fine">Предварительные очереди без расчёта труб и насоса. Нажмите на очередь, чтобы выделить её на плане.</p>':'')
  showFilter()
  const g=[]
  z.items.forEach((item,i)=>item.ids.forEach(id=>g[id]=i+1))
  view.rows=view.heads.map((h,i)=>[i+1,h.role,h.sku,familyName(h),size(h),h.box?'—':fmt(h.arc,1)+'°',pressure(h),fmt(h.flow),g[i]||'—'])
  const labels=['№','Назначение','Модель','Тип','Радиус / полоса','Сектор','бар','л/мин','Очередь']
  $('rows').innerHTML=view.rows.map(row=>`<tr class="${focusHead===row[0]?'selected':''}"><td><button data-id="${row[0]}" ${mode?'disabled':''}>${row[0]}</button></td>${row.slice(1).map((x,i)=>'<td data-label="'+labels[i+1]+'">'+x+'</td>').join('')}</tr>`).join('')
}
$('zones').onclick=e=>{
  const button=e.target.closest('[data-zone]')
  if(!button||mode)return
  model='';zone=zone===+button.dataset.zone?-1:+button.dataset.zone;focusHead=0
  heat=false;probeDot=null;chosen=-1;refresh();showPlanFocus(true)
}
$('flow').oninput=e=>{zone=-1;modified=true;docState={...docState,flow:e.target.value};hydraulic();paint()}
$('rows').onclick=e=>{
  if(e.target.dataset.id){
    const n=+e.target.dataset.id
    focus(n)
    showPlanFocus()
    panTo(mul(view.heads[n-1].p,1/docState.scale))
  }
}
$('csv').onclick=()=>{
  const fields=['Номер','Позиция','Модель','Тип','Радиус или полоса','Сектор','Давление, бар','Расход до регулировки, л/мин','Очередь','От левого края, м','От верхнего края, м','Начало сектора по часовой от оси X, град','Назначенные соседи','Входящий полив от','Полный радиус, м','Минимум, м','Уменьшение радиуса, %','Источник расхода','Замечания','Достаёт до позиций','Угол контура до настройки, град']
  const {flow,title,method}=supplyStatus()
  const rows=view.rows.map((r,i)=>{
    const queueNote=!flow?title+'. Очереди не рассчитаны.':
      view.zones.unassigned.includes(i)?title+' недостаточна для этого сопла. Без очереди. Проверьте доступную подачу.':
        title+'. Очередь предварительная.'
    const h=view.heads[i],list=xs=>xs.map(k=>k+1+h.off).join(' / ')
    const misses=h.neighbours.map(j=>view.heads[h.off+j]).filter(t=>!t.incoming.includes(i-h.off))
      .map(t=>'До № '+t.n+' нет долива. '+describeGap(h,t).reason+'.')
    return [...r,fmt(h.p[0]),fmt(h.p[1]),fmt(h.start,1),list(h.neighbours),list(h.incoming),
      h.box?'':fmt(h.nominal),h.box?'':fmt(h.min,3),h.box?fmt(100*(1-h.factor),1):fmt(100*(1-h.r/h.nominal),1),
      h.flowArc?'Таблица Hunter, '+h.flowArc+'°':'Таблица Hunter',
      [method+'.',queueNote,...view.lawns.find(d=>d.i===h.i).warnings,...misses,h.series==='Static'?'Отдельная очередь для статики.':'',h.box&&h.factor<1?'Расчётный размер полосы.':''].filter(Boolean).join(' '),outgoing(h).join(' / '),
      h.box||h.role==='Внутри'||h.originalArc==null?'':fmt(h.originalArc,2)]
  })
  download('Deltser-poliv.csv','\uFEFF'+[fields,...rows].map(r=>r.map(s=>'"'+String(s).replaceAll('"','""')+'"').join(';')).join('\r\n'),'text/csv;charset=utf-8')
}
window.onbeforeprint=()=>{
  if(!source||printState)return
  const pending=!!(draft.length||cal.length)
  printState=[chosen,focusHead,zone,$('numbers').checked,$('spray').checked,model,mode,editing,vertex,draft,cal,keyboardPoint,probeDot]
  model=mode='';editing=vertex=-1;draft=[];cal=[];keyboardPoint=probeDot=null
  chosen=-1;focusHead=0;zone=-1;$('numbers').checked=$('spray').checked=true
  const missing=view.zones?.unassigned||[]
  const {flow,invalid}=supplyStatus()
  const note=invalid?' Проверьте подачу воды.':missing.length&&flow?' Подача недостаточна для позиций № '+missing.map(i=>i+1).join(', ')+'.':''
  $('printNote').textContent=(pending?'Последний расчёт без незавершённых правок. ':'')+source.name+' · '+(docState.budget?'Экономный':'По границе')+' · Предварительная схема всего участка. Масштаб печати свободный. Покрытие геометрическое. До монтажа проверьте давление на соплах, расход и взаимный долив.'+note
  refresh()
}
window.onafterprint=()=>{
  if(!printState)return
  $('printPairs').replaceChildren()
  ;[chosen,focusHead,zone,$('numbers').checked,$('spray').checked,model,mode,editing,vertex,draft,cal,keyboardPoint,probeDot]=printState;printState=null;refresh()
}
$('print').onclick=()=>window.print()
