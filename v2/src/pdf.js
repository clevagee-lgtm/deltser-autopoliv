let renderer
async function firstPage(buffer){
  let job
  try{
    if(!renderer){
      const api=await import(moduleUrl('pdf'))
      api.GlobalWorkerOptions.workerSrc=moduleUrl('pdf.worker')
      renderer=api
    }
    job=renderer.getDocument({data:new Uint8Array(buffer),isEvalSupported:false,useSystemFonts:true,enableXfa:false,stopAtErrors:false})
    const pdf=await job.promise,page=await pdf.getPage(1),vp=page.getViewport({scale:1})
    const viewport=page.getViewport({scale:3000/Math.max(vp.width,vp.height)})
    const c=document.createElement('canvas');c.width=Math.ceil(viewport.width);c.height=Math.ceil(viewport.height)
    await page.render({canvasContext:c.getContext('2d'),viewport}).promise
    return c
  }catch(e){
    throw Error(e.name==='PasswordException'?'PDF защищён паролем. Загрузите незашифрованную копию.':'Не удалось открыть PDF. Проверьте файл или используйте изображение плана.')
  }finally{if(job)await job.destroy()}
}
