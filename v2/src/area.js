// Final area measurement. Split all straight edges and circular boundaries
// into y-monotone pieces. Between consecutive endpoints/intersections
// their left-to-right order is fixed, so the area of each band is a
// difference of line and circle integrals, independent of the drawing grid.
const SprayArea=(()=>{
  const rad=Math.PI/180,eps=1e-10
  const root=x=>Math.sqrt(Math.max(0,x))
  function sections(outline,holes,heads){
    const cuts=[],edges=[],kinds=[]
    function entity(kind){return kinds.push(kind)-1}
    function line(id,a,b){
      const dy=b[1]-a[1]
      if(Math.abs(dy)<eps)return
      const dx=b[0]-a[0],norm=Math.hypot(dx,dy)
      edges.push({id,l:Math.min(a[0],b[0]),r:Math.max(a[0],b[0]),
        lo:Math.min(a[1],b[1]),hi:Math.max(a[1],b[1]),x:a[0],y:a[1],
        slope:dx/dy,ux:dx/norm,uy:dy/norm,radius:0})
    }
    function polygon(p,kind){
      const id=entity(kind)
      for(let j=0;j<p.length;j++)line(id,p[j],p[(j+1)%p.length])
    }
    polygon(outline,0)
    for(const q of holes)polygon(q,1)
    for(const h of heads){
      if(h.box){polygon(h.box,2);continue}
      const id=entity(h.arc===360?3:2),[x,y]=h.p,radius=h.r
      const start=h.arc===360?0:h.start,end=start+h.arc
      const point=a=>[x+radius*Math.cos(a*rad),y+radius*Math.sin(a*rad)]
      if(h.arc!==360){
        line(id,h.p,point(start))
        line(id,point(end),h.p)
      }
      const ys=[start]
      for(let a=90+180*Math.floor((start-90)/180+1);a<end-eps;a+=180)ys.push(a)
      ys.push(end)
      for(let j=1;j<ys.length;j++){
        const a=ys[j-1],b=ys[j],u=point(a)[1],v=point(b)[1]
        if(Math.abs(u-v)<eps)continue
        const sign=Math.cos((a+b)*rad*.5)>0?1:-1
        edges.push({id,x,y,radius,sign,lo:Math.min(u,v),hi:Math.max(u,v),
          l:sign>0?x:x-radius,r:sign>0?x+radius:x})
      }
    }
    // Extra splits on a complementary arc are harmless. Intersections of
    // collinear or coincident edges already have their endpoints in cuts.
    for(let i=0;i<edges.length;i++){
      const e=edges[i]
      cuts.push(e.lo,e.hi)
      for(let j=0;j<i;j++){
        const f=edges[j]
        if(e.id===f.id||e.l>f.r||e.r<f.l)continue
        const lo=Math.max(e.lo,f.lo),hi=Math.min(e.hi,f.hi)
        if(hi-lo<eps)continue
        const cut=y=>{if(y>lo+eps&&y<hi-eps)cuts.push(y)}
        const a=e.radius?e:f,b=e.radius?f:e
        if(!a.radius){
          if(a.slope!==b.slope)cut(lo+(b.x+(lo-b.y)*b.slope-a.x-(lo-a.y)*a.slope)/(a.slope-b.slope))
        }else if(!b.radius){
          const dx=a.x-b.x,dy=a.y-b.y
          const t=dx*b.ux+dy*b.uy,d=dx*b.uy-dy*b.ux
          if(Math.abs(d)>a.radius)continue
          const z=root(a.radius*a.radius-d*d)
          cut(b.y+(t-z)*b.uy)
          cut(b.y+(t+z)*b.uy)
        }else{
          const x=b.x-a.x,y=b.y-a.y,d=Math.hypot(x,y)
          if(d<eps||d>a.radius+b.radius||d<Math.abs(a.radius-b.radius))continue
          const t=(a.radius*a.radius-b.radius*b.radius+d*d)/(2*d)
          const mid=a.y+y*t/d,z=x*root(a.radius*a.radius-t*t)/d
          cut(mid-z);cut(mid+z)
        }
      }
    }
    cuts.sort((a,b)=>a-b)
    const mark=new Int32Array(kinds.length),live=[]
    const compare=(a,b)=>a.at-b.at
    function arc(t){
      t=Math.max(-1,Math.min(1,t))
      return Math.asin(t)+t*root(1-t*t)
    }
    let area=0,dry=0,spill=0,one=0,oneFull=0,twoThree=0,many=0,hot=0,peak=0
    for(let j=1;j<cuts.length;j++){
      const low=cuts[j-1],high=cuts[j],dy=high-low,mid=(low+high)*.5
      if(dy<=eps)continue
      live.length=0
      for(const e of edges){
        if(mid<e.lo||mid>=e.hi)continue
        const r=e.radius
        if(r){
          e.at=e.x+e.sign*root(r*r-(mid-e.y)**2)
          e.sum=e.x*dy+e.sign*r*r*.5*(arc((high-e.y)/r)-arc((low-e.y)/r))
        }else{
          e.at=e.x+(mid-e.y)*e.slope
          e.sum=e.at*dy
        }
        live.push(e)
      }
      live.sort(compare)
      let lawn=0,omit=0,wet=0,full=0,prev=0
      for(const e of live){
        const ds=Math.max(0,e.sum-prev)
        if(lawn&&!omit){
          area+=ds
          if(!wet)dry+=ds
          else if(wet===1){one+=ds;if(full)oneFull+=ds}
          else if(wet<4)twoThree+=ds
          else{many+=ds;if(wet>=8)hot+=ds}
          if(ds>1e-9)peak=Math.max(peak,wet)
        }else if(wet)spill+=ds
        prev=e.sum
        const type=kinds[e.id],inc=mark[e.id]===j?-1:1
        mark[e.id]=inc<0?0:j
        if(!type)lawn+=inc
        else if(type===1)omit+=inc
        else{wet+=inc;if(type===3)full+=inc}
      }
    }
    const clean=x=>x<1e-8?0:x
    area=clean(area);dry=clean(dry)
    const pct=x=>area?Math.min(100,100*clean(x)/area):0
    return {area,dry,spill:clean(spill),hot:clean(hot),peak,
      coverage:area?100-pct(dry):0,overlap:pct(twoThree+many),single:pct(one),
      singleFull:pct(oneFull),preferred:pct(twoThree),excess:pct(many)}
  }
  return {sections}
})()
if(typeof module!=='undefined')module.exports=SprayArea
