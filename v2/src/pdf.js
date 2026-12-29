// PDF.js is loaded only on demand, from this release. Keep the original file
// in memory only until a single selected page has been rasterised.
let renderer,readerAttempts=0
async function pdfReader(signal){
  if(renderer)return renderer
  const suffix=readerAttempts?'?retry='+readerAttempts:''
  const path=key=>{const src=moduleUrl(key);return src.startsWith('blob:')?src:src+suffix}
  let api
  try{api=await import(path('pdf'))}catch{
    readerAttempts++
    throw Error('Не удалось загрузить модуль PDF. Повторите попытку или загрузите план в JPG или PNG.')
  }
  signal.throwIfAborted()
  api.GlobalWorkerOptions.workerSrc=path('pdf.worker')
  renderer=api
  return renderer
}
async function pageCanvas(page,edge,signal){
  signal.throwIfAborted()
  const size=page.getViewport({scale:1})
  const viewport=page.getViewport({scale:edge/Math.max(size.width,size.height)})
  const canvas=document.createElement('canvas')
  canvas.width=Math.ceil(viewport.width);canvas.height=Math.ceil(viewport.height)
  const task=page.render({canvasContext:canvas.getContext('2d'),viewport})
  const stop=()=>task.cancel()
  signal.addEventListener('abort',stop,{once:true})
  try{
    await task.promise
    return canvas
  }finally{
    signal.removeEventListener('abort',stop)
    page.cleanup()
  }
}
function selectPdfPage(pdf,signal){
  signal.throwIfAborted()
  const el=id=>document.getElementById(id)
  const form=el('pages'),field=el('pageNumber'),use=el('pdfUse'),prev=el('pdfPrev'),next=el('pdfNext')
  const thumb=el('pdfPreview'),status=el('pageProgress'),count=pdf.numPages
  el('openSpinner').hidden=true
  el('openingTitle').textContent='Выберите страницу с планом'
  el('pdfCount').textContent='из '+count
  form.hidden=use.hidden=false
  return new Promise((resolve,reject)=>{
    let ready=0,index=1,sequence=0,timer,preview
    const cancel=()=>finish(null,signal.reason)
    function clearPreview(){
      sequence++
      clearTimeout(timer)
      preview?.abort()
      ready=0;use.disabled=true
      thumb.hidden=true;thumb.width=thumb.height=1
    }
    function finish(chosen,error){
      clearPreview()
      field.oninput=field.onkeydown=form.onsubmit=prev.onclick=next.onclick=null
      signal.removeEventListener('abort',cancel)
      form.hidden=use.hidden=true
      el('openSpinner').hidden=false
      if(error){reject(error);return}
      el('openingTitle').textContent='Открываем лист '+chosen
      resolve(chosen)
    }
    async function draw(n,rev){
      preview=new AbortController()
      const job=preview.signal
      try{
        const page=await pdf.getPage(n)
        if(rev!==sequence)return
        const canvas=await pageCanvas(page,960,job)
        if(rev!==sequence)return
        thumb.width=canvas.width;thumb.height=canvas.height
        thumb.getContext('2d').drawImage(canvas,0,0)
        thumb.hidden=false;ready=n;use.disabled=false
        thumb.setAttribute('aria-label','Предпросмотр страницы '+n+' из '+count)
        status.textContent='В проект войдёт только лист '+n+'.'
      }catch{
        if(rev===sequence&&!job.aborted)status.textContent='Не удалось показать лист. Выберите другой или отмените загрузку.'
      }
    }
    function go(n,typed=false){
      clearPreview()
      if(!typed)field.value=String(n)
      const ok=Number.isInteger(n)&&n>0&&n<=count
      field.setAttribute('aria-invalid',String(!ok))
      prev.disabled=ok&&n===1;next.disabled=ok&&n===count
      if(!ok){status.textContent='Укажите номер от 1 до '+count+'.';return}
      index=n
      status.textContent='Загружаем лист '+n+'…'
      const rev=sequence
      if(typed)timer=setTimeout(()=>draw(n,rev),160)
      else draw(n,rev)
    }
    field.oninput=()=>go(/^\d+$/.test(field.value)?Number(field.value):NaN,true)
    field.onkeydown=e=>{
      if(['ArrowDown','ArrowUp'].includes(e.key)){
        e.preventDefault()
        go(Math.min(count,Math.max(1,index+(e.key==='ArrowUp'?1:-1))))
      }
    }
    const touchscreen=matchMedia('(pointer: coarse)').matches
    prev.onclick=()=>{go(Math.max(1,index-1));if(prev.disabled)(touchscreen?next:field).focus({preventScroll:true})}
    next.onclick=()=>{go(Math.min(count,index+1));if(next.disabled)(touchscreen?prev:field).focus({preventScroll:true})}
    form.onsubmit=e=>{e.preventDefault();if(ready&&ready===index)finish(ready)}
    signal.addEventListener('abort',cancel,{once:true})
    go(1)
    if(touchscreen)el('openingTitle').focus({preventScroll:true})
    else{field.focus({preventScroll:true});field.select()}
  })
}
async function readPdf(buffer,signal){
  const api=await pdfReader(signal)
  signal.throwIfAborted()
  let job,destroying
  const stop=()=>{if(job&&!destroying)destroying=job.destroy().catch(()=>{})}
  try{
    job=api.getDocument({data:new Uint8Array(buffer),isEvalSupported:false,useSystemFonts:true,enableXfa:false,stopAtErrors:false})
    signal.addEventListener('abort',stop,{once:true})
    const pdf=await job.promise
    signal.throwIfAborted()
    const number=pdf.numPages>1?await selectPdfPage(pdf,signal):1
    signal.throwIfAborted()
    const canvas=await pageCanvas(await pdf.getPage(number),3000,signal)
    return {canvas,number,count:pdf.numPages}
  }catch(e){
    signal.throwIfAborted()
    if(e.name==='PasswordException')throw Error('PDF защищён паролем. Загрузите незашифрованную копию.')
    if(/worker|module|dynamically imported/i.test(e.message)){
      renderer=null;readerAttempts++
      throw Error('Не удалось запустить модуль PDF. Повторите попытку или загрузите изображение плана.')
    }
    throw Error('Не удалось открыть PDF. Проверьте файл или используйте изображение плана.')
  }finally{
    signal.removeEventListener('abort',stop)
    stop()
    await destroying
  }
}
