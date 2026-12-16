// Horizontal distance to the nearest point on the traced outer boundary.
// A wetted point inside the lawn contributes zero. Interior exclusions and
// permitted paths have their own checks, independent of the outer margin.
const Overrun=(()=>{
  const G=typeof require==='function'?require('./geometry.js'):Geo
  function meter(p){
    const edges=p.map(([x,y],i)=>{
      const [u,v]=G.next(p,i),dx=u-x,dy=v-y
      return {x,y,dx,dy,inv:1/(dx*dx+dy*dy)}
    })
    function nearest(x,y,out){
      let d=Infinity,ax,ay
      for(let i=0;i<edges.length;i++){
        const e=edges[i],a=x-e.x,b=y-e.y,t=Math.min(1,Math.max(0,(a*e.dx+b*e.dy)*e.inv))
        const u=a-t*e.dx,v=b-t*e.dy,r=u*u+v*v
        if(r<d){d=r;ax=x-u;ay=y-v}
      }
      if(out){out.p=[x,y];out.edge=[ax,ay]}
      return Math.sqrt(d)
    }
    return nearest
  }
  function measure(p,heads){
    const nearest=meter(p)
    let peak=0,point=null
    const perHead=[]
    for(const [id,h] of heads.entries()){
      let depth=0
      function test(x,y){
        const d=nearest(x,y)
        if(d<=depth+1e-8||G.inside([x,y],p))return
        depth=d
        if(d<=peak)return
        peak=d;point={id}
        nearest(x,y,point)
      }
      function side(a,b){
        const n=Math.max(1,Math.ceil(G.dist(a,b)/.02))
        for(let i=0;i<=n;i++)test(a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n)
      }
      if(h.box)h.box.forEach((a,i)=>side(a,G.next(h.box,i)))
      else{
        const s=h.start*G.rad,w=h.arc*G.rad,n=Math.max(1,Math.ceil(w*h.r/.02))
        for(let i=0;i<=n;i++){
          const a=s+w*i/n,x=h.p[0]+h.r*Math.cos(a),y=h.p[1]+h.r*Math.sin(a)
          test(x,y)
          if(h.arc<360&&(!i||i===n))side(h.p,[x,y])
        }
      }
      perHead.push(depth)
    }
    return {peak,point,perHead}
  }
  // A single nozzle is one event, regardless of how many rays cross
  // the outline or how many samples fall outside. Reset for each lawn.
  function budget(report){
    const ids=report.perHead.flatMap((d,i)=>d>.50+G.E?[i]:[])
    return {ids,allowed:ids.length<=3&&report.peak<=2+G.E}
  }
  return {meter,measure,budget}
})()
if(typeof module!=='undefined')module.exports=Overrun
