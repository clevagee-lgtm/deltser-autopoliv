// The interactive overlap layer uses the same sampling frame and cells
// as the figures. The pointer consults the real, untrimmed footprints.
const CoverageLayer=(()=>{
  const colors=[[236,71,66],[255,200,76],[15,164,132],[55,106,210]]
  const tiles=new WeakMap()
  // Keep the entire map available for locating gaps, even on lawns with
  // thousands of dry samples. The average of a curved patch can fall on
  // wet grass. Pick a real pixel of the patch nearest to that average.
  const patches=new WeakMap()
  function locate(data,toWorld){
    const {nx,ny,mask,wet,x0,y0,step}=data
    const queue=[],list=[]
    for(let i=0;i<wet.length;i++){
      if(wet[i]||!mask[i])continue
      queue.length=0;queue.push(i);mask[i]=0
      let sx=0,sy=0
      for(let j=0;j<queue.length;j++){
        const k=queue[j],x=k%nx,y=Math.floor(k/nx)
        sx+=x;sy+=y
        for(let v=Math.max(0,y-1);v<=Math.min(ny-1,y+1);v++)
          for(let u=Math.max(0,x-1);u<=Math.min(nx-1,x+1);u++){
            const l=v*nx+u
            if(mask[l]&&!wet[l]){queue.push(l);mask[l]=0}
          }
      }
      const n=queue.length,mx=sx/n,my=sy/n
      let best=Infinity,point
      for(const k of queue){
        const x=k%nx,y=Math.floor(k/nx),d=(x-mx)**2+(y-my)**2
        if(best>d){best=d;point=[x0+step*x,y0+step*y]}
      }
      list.push({pos:toWorld(point),size:step*step*n})
    }
    return list
  }
  function dry(scope,state,view){
    const spots=[]
    for(const d of scope){
      if(!d.dry)continue
      layer(d,state)
      for(const dot of patches.get(d.heads)||[]){
        if(view.heads.some(h=>Geo.sector(h,dot.pos)))continue
        spots.push({...dot,point:Geo.mul(dot.pos,1/state.scale)})
      }
    }
    return spots.sort((a,b)=>b.size-a.size)
  }
  function layer(d,state){
    const {mul,frame,mod,overlap}=Geo
    const old=tiles.get(d.heads)
    if(old)return old
    const scale=state.scale
    const {poly,a,toLocal,toWorld}=frame(state.shapes[d.i].points.map(q=>mul(q,scale)))
    const holes=state.shapes.filter(s=>s.type!=='lawn').map(s=>s.points.map(q=>toLocal(mul(q,scale)))).filter(q=>overlap(q,poly))
    const heads=d.heads.map(h=>({...h,p:toLocal(h.p),start:mod(h.start-a),box:h.box?.map(toLocal)}))
    const data={}
    Irrigation.sample(poly,holes,heads,true,false,data)
    const {nx,ny,mask,wet,x0,y0,step}=data
    const canvas=document.createElement('canvas')
    canvas.width=nx;canvas.height=ny
    const ctx=canvas.getContext('2d')
    const im=ctx.createImageData(nx,ny)
    for(let i=0;i<wet.length;i++){
      if(!mask[i])continue
      const color=colors[wet[i]<2?wet[i]:wet[i]<4?2:3]
      im.data.set(color,4*i);im.data[4*i+3]=wet[i]===0?241:205
    }
    ctx.putImageData(im,0,0)
    const [x,y]=mul(toWorld([x0-step/2,y0-step/2]),1/scale)
    const svg='<image data-coverage="'+d.i+'" pointer-events="none" transform="translate('+x+' '+y+') rotate('+a+')" width="'+nx*step/scale+'" height="'+ny*step/scale+'" preserveAspectRatio="none" style="image-rendering:pixelated" href="'+canvas.toDataURL()+'"/>'
    if(d.dry)patches.set(d.heads,locate(data,toWorld))
    tiles.set(d.heads,svg)
    return svg
  }
  function probe(q,state,view){
    const containing=state.shapes.find(s=>s.type!=='lawn'&&Geo.contains(q,s.points))
    const lawn=state.shapes.findIndex(s=>s.type==='lawn'&&Geo.contains(q,s.points))
    if(containing&&!(containing.type==='path'&&state.paths))return 'Зона без дождевания'
    const p=Geo.mul(q,state.scale)
    const sources=view.heads.filter(h=>Geo.sector(h,p))
    if(!sources.length)return lawn<0?'За пределами газона':'Сухое место. Сюда не попадает вода.'
    const count=sources.length
    const noun=count%10===1&&count%100!==11?'сектор':count%10>=2&&count%10<=4&&!(count%100>=12&&count%100<=14)?'сектора':'секторов'
    return (lawn<0||containing?'За краем · ':'')+count+' '+noun+' · № '+sources.map(h=>h.n).join(', ')
  }
  return {layer,probe,dry}
})()
