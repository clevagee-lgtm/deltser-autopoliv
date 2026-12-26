// Rasterise the complete spray footprint, including any overspray. The
// search, the final measurements and the coverage layer use the same grid.
const SprayGrid=(()=>{
  const G=typeof require==='function'?require('./geometry.js'):Geo
  const {E,rad,area,next,bounds}=G
  const ceil=x=>Math.ceil(x-E)
  // Clip each scanline to the two rays and the circle once. This
  // preserves the same grid and counts points on both limiting rays.
  function intervals(map,h,run){
    const {x0,y0,nx,ny,step}=map
    const x=h.p[0],y=h.p[1],R=h.r
    const [x1,y1,x2,y2]=h.box?bounds(h.box):[x-R,y-R,x+R,y+R]
    const lowX=Math.max(0,ceil((x1-x0)/step)),hiX=Math.min(nx-1,Math.floor((x2-x0)/step+E))
    const lowY=Math.max(0,ceil((y1-y0)/step)),hiY=Math.min(ny-1,Math.floor((y2-y0)/step+E))
    if(h.box){
      // A strip is a rotated rectangle. Use its four half planes,
      // including a boundary tolerance in metres.
      const sign=Math.sign(area(h.box))
      const edges=h.box.map((q,k)=>{
        const p=next(h.box,k),dx=sign*(p[0]-q[0]),dy=sign*(p[1]-q[1])
        return {x:q[0],y:q[1],dx,dy,err:Math.hypot(dx,dy)*E}
      })
      for(let j=lowY;j<=hiY;j++){
        let a=lowX,b=hiX
        for(const e of edges){
          const f=e.dx*(y0+j*step-e.y)+e.err
          if(e.dy>1e-14)b=Math.min(b,Math.floor((f/e.dy+e.x-x0)/step))
          else if(e.dy< -1e-14)a=Math.max(a,Math.ceil((f/e.dy+e.x-x0)/step))
          else if(f<0){b=a-1;break}
        }
        run(j*nx,a,b)
      }
      return
    }
    const arc=h.arc,xm=x-x0,u=Math.cos(h.start*rad),v=Math.sin(h.start*rad),w=Math.cos((h.start+arc)*rad),z=Math.sin((h.start+arc)*rad)
    for(let j=lowY;j<=hiY;j++){
      const dy=y0+j*step-y,dd=R*R+E-dy*dy
      if(dd<0)continue
      const dx=Math.sqrt(dd),row=j*nx
      const lo=Math.max(lowX,Math.ceil((xm-dx)/step)),hi=Math.min(hiX,Math.floor((xm+dx)/step))
      if(lo>hi)continue
      if(arc===360){run(row,lo,hi,true);continue}
      let a=lo,b=hi,c=lo,d=hi
      if(v>1e-14)b=Math.min(hi,Math.floor((xm+(u*dy+E)/v)/step))
      else if(v< -1e-14)a=Math.max(lo,Math.ceil((xm+(u*dy+E)/v)/step))
      else if(u*dy< -E)b=lo-1
      if(z>1e-14)c=Math.max(lo,Math.ceil((xm+(w*dy-E)/z)/step))
      else if(z< -1e-14)d=Math.min(hi,Math.floor((xm+(w*dy-E)/z)/step))
      else if(w*dy>E)d=lo-1
      if(arc<=180)run(row,Math.max(a,c),Math.min(b,d))
      else if(b<c||d<a){run(row,a,b);run(row,c,d)}
      else run(row,Math.min(a,c),Math.max(b,d))
    }
  }
  return {intervals}
})()
if(typeof module!=='undefined')module.exports=SprayGrid
