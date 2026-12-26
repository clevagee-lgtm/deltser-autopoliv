// The worker receives only coordinates in metres and the layout options.
// A single bundled core powers calculation online and in the offline file.
const PlanRunner=(()=>{
  let thread=null,url=null,pending=null,unavailable=false
  const cache=new Map()
  function stop(){
    thread?.terminate()
    if(url)URL.revokeObjectURL(url)
    thread=url=null
  }
  function launch(){
    if(thread||unavailable)return thread
    try{
      const body=document.getElementById('solver').textContent+
        '\n;onmessage=({data:{poly,extras,options}})=>{try{postMessage({value:Irrigation.design(poly,extras,options)})}catch(e){postMessage({error:e.message})}}'
      url=URL.createObjectURL(new Blob([body],{type:'text/javascript'}))
      thread=new Worker(url)
    }catch{stop();unavailable=true}
    return thread
  }
  function cancel(){
    if(!pending)return
    stop()
    pending.reject(new DOMException('Расчёт отменён. Изменения не применены.','AbortError'))
    pending=null
  }
  function solve(job){
    const worker=launch()
    if(!worker)return Irrigation.design(job.poly,job.extras,job.options)
    return new Promise((resolve,reject)=>{
      pending={reject}
      worker.onmessage=e=>{
        if(worker!==thread)return
        pending=null
        if(e.data.error)reject(Error(e.data.error))
        else resolve(e.data.value)
      }
      worker.onerror=e=>{
        if(worker!==thread)return
        e.preventDefault();pending=null;stop();unavailable=true
        try{resolve(Irrigation.design(job.poly,job.extras,job.options))}catch(err){reject(err)}
      }
      worker.postMessage(job)
    })
  }
  function remember(key,pair){
    if(cache.size>=64)cache.delete(cache.keys().next().value)
    cache.set(key,pair)
    return pair
  }
  function jobs(d){
    const extras=d.shapes.filter(s=>s.type!=='lawn').map(s=>({poly:s.points.map(q=>Geo.mul(q,d.scale)),type:s.type}))
    const options={allowPaths:d.paths,lessSpill:!!d.lessSpill,both:true}
    return d.shapes.flatMap(({type,points},i)=>{
      if(type!=='lawn')return []
      const poly=points.map(q=>Geo.mul(q,d.scale))
      const key=JSON.stringify([poly,extras,options])
      return [{i,key,poly,extras,options,pair:cache.get(key)}]
    })
  }
  async function prepare(list){
    const todo=list.filter(j=>!j.pair)
    // Keep a trivial rectangle instant. Offload tracing, irregular
    // corners, obstacles and multi-lawn projects to a cancellable worker.
    if(!todo.length)return
    if(todo.length===1&&todo[0].poly.length<=4&&!todo[0].extras.length&&Math.abs(Geo.area(todo[0].poly))<550){
      const j=todo[0]
      j.pair=remember(j.key,Irrigation.design(j.poly,j.extras,j.options))
      return
    }
    const modal=document.getElementById('working'),label=document.getElementById('jobInfo')
    const userCancel=e=>{e.preventDefault();cancel()}
    modal.oncancel=document.getElementById('stopJob').onclick=userCancel
    modal.showModal()
    try{
      for(const [i,job] of todo.entries()){
        label.textContent=todo.length>1?'Газон '+(i+1)+' из '+todo.length+'. Проверяем обе схемы.':'Проверяем покрытие и выход за край в двух вариантах.'
        const {poly,extras,options,key}=job
        job.pair=remember(key,await solve({poly,extras,options}))
      }
    }finally{
      if(modal.open)modal.close()
      pending=null
    }
  }
  return {jobs,prepare,clear(){cache.clear()},get busy(){return !!pending}}
})()
