// Geometry for hand-traced circles and ovals. Distances are in metres.
const RoundLawn=(()=>{
  const G=typeof require==='function'?require('./geometry.js'):Geo
  const {E,rad,add,sub,mul,rot,next,dist,angle,mod,area,strict,contains,lerp}=G
  const dot=([a,b],[c,d])=>a*c+b*d
  const cross=([a,b],[c,d])=>a*d-b*c

  // Integrate moments over the polygon. Extra clicks on one arc must not
  // shift the centre towards that arc. Input has positive signed area.
  function measure(p){
    if(p.length<8)return null
    const size=area(p)
    let x=0,y=0,xx=0,yy=0,xy=0
    for(let i=0;i<p.length;i++){
      const [a,b]=p[i],[u,v]=next(p,i),w=a*v-b*u
      x+=(a+u)*w;y+=(b+v)*w
      xx+=(a*a+a*u+u*u)*w;yy+=(b*b+b*v+v*v)*w
      xy+=(2*a*b+a*v+u*b+2*u*v)*w
    }
    x/=6*size;y/=6*size
    const origin=[x,y]
    if(!strict(origin,p))return null
    xx=xx/(12*size)-x*x;yy=yy/(12*size)-y*y;xy=xy/(24*size)-x*y
    const delta=Math.hypot(xx-yy,2*xy),theta=delta<size*1e-7?0:Math.atan2(2*xy,xx-yy)/2
    const a=Math.sqrt(2*(xx+yy+delta)),b=Math.sqrt(2*(xx+yy-delta))
    if(!(b>=.9&&a<=19&&a/b<=2.25))return null
    const unit=p.map(q=>{const [u,v]=rot(sub(q,origin),-theta);return [u/a,v/b]})
    let error=0
    for(let i=0;i<unit.length;i++){
      const q=unit[i],s=next(unit,i)
      const turn=Math.atan2(cross(q,s),dot(q,s))
      // Reject notches, large chords and rectangular lawns with rounded corners.
      if(turn<=0||turn>1.18||Math.abs(Math.hypot(...q)-1)>.135)return null
      error+=turn*(Math.hypot(...q)-1)**2
    }
    if(error>2*Math.PI*.075**2)return null
    // Intersect the requested bearing with the original boundary. Never
    // replace the user's polygon with an ellipse for area or spill checks.
    function rim(t){
      const ray=[Math.cos(t*rad),Math.sin(t*rad)]
      for(let i=0;i<unit.length;i++){
        const d=cross(ray,unit[i]),e=cross(ray,next(unit,i))
        if(d<=E&&e>=-E&&e-d>E)return lerp(p[i],next(p,i),Math.max(0,Math.min(1,-d/(e-d))))
      }
    }
    return {origin,a,b,theta,rim,oval:a/b>=1.16}
  }
  // Endpoints of the edge sector follow the two chords at the working
  // radius. A tangent half-circle would overshoot a curved border.
  function sectorAt(p,q,origin,r,pad){
    const inside=angle(q,origin),angles=[]
    for(let i=0;i<p.length;i++){
      const v=sub(next(p,i),p[i]),w=sub(p[i],q)
      const A=dot(v,v),B=dot(w,v),D=B*B-A*(dot(w,w)-r*r)
      if(D<0)continue
      const root=Math.sqrt(D)
      for(const t of [(-B-root)/A,(-B+root)/A]){
        if(t<-E||t>1+E)continue
        const bearing=angle(q,add(p[i],mul(v,t)))
        angles.push(mod(bearing-inside+180)-180)
      }
    }
    if(angles.length<2)return null
    const lo=Math.min(...angles)-pad,hi=Math.max(...angles)+pad
    if(lo>0||hi<0||hi-lo<85||hi-lo>205)return null
    const arc=Math.max(90,Math.ceil(hi-lo-1e-6))
    return {p:q,arc,start:mod(inside+(lo+hi-arc)/2),role:'Край',round:true}
  }
  // A ring and a spine of 360° heads. Assign both perimeter neighbours
  // and the nearest internal head, even when the reach is only one-way.
  function layouts(p,shape,blocked,fit,consider){
    const {origin,a,b,theta,rim,oval}=shape
    // A standard MP1000 at 2.8 bar cannot throw less than 3.075 m.
    // On a whole small circle static heads can be kept on their own zone.
    const family=b<2.65||!oval&&b<3?'Static':!oval&&b>11&&a<14.4?'Rotor':'MP'
    const maxThrow=family==='Rotor'?14.3:10.7
    function trial(count,arm,phase,reach,pad,rimAngles){
      const t=count===3?[phase,90,180-phase,180+phase,270,360-phase]:
        count===2?[-phase,90-phase,180-phase,270-phase]:Array.from({length:6},(_,i)=>phase+i*60)
      const outer=(rimAngles||t).map(rim)
      if(outer.some(q=>!q||!contains(q,p)))return
      const inner=Array.from({length:count},(_,i)=>add(origin,rot([(i-(count-1)/2)*arm*a,0],theta)))
      if(inner.some(q=>!strict(q,p)))return
      const n=outer.length,pts=outer.concat(inner),links=[]
      const reachTo=pts.map(()=>0),edgeTo=outer.map(()=>0)
      function link(i,j){
        const step=dist(pts[i],pts[j])
        links.push([i,j])
        reachTo[i]=Math.max(reachTo[i],step);reachTo[j]=Math.max(reachTo[j],step)
        return step
      }
      for(let i=0;i<n;i++){
        link(i,(i+1)%n)
        const ds=inner.map(q=>dist(q,outer[i])),min=Math.min(...ds)
        for(let j=0;j<count;j++)if(ds[j]<=min*1.1)link(i,n+j)
        edgeTo[i]=min
      }
      for(let i=1;i<count;i++)link(n+i-1,n+i)
      const heads=[]
      for(let i=0;i<n;i++){
        // A short end sector can be fed from the adjacent full circle.
        // Try full and reduced throws, with separate settings at the ends.
        const end=count===3&&i%3!==1
        const ratio=end&&reach<1?reach+.03:reach
        // On a small oval the long side sprays along the major axis,
        // the two tips only need to meet the adjacent full circle.
        const aim=count===1?reachTo[i]*reach:count===2?
          (i%2===0?Math.max(edgeTo[i],b):a*reach):Math.max(edgeTo[i],end?0:b)*ratio
        const pos={p:outer[i],role:'Край',start:0,arc:150}
        let h=fit(pos,reachTo[i],family,[],maxThrow,aim)
        if(!h)return
        const arc=sectorAt(p,outer[i],origin,h.r,pad)
        if(!arc)return
        h=fit(arc,reachTo[i],family,blocked,maxThrow,aim)
        if(!h||Math.abs(h.r-aim)>.22*aim)return
        heads.push(h)
      }
      for(let i=0;i<count;i++){
        const pos={p:inner[i],arc:360,start:0,role:'Внутри',round:true}
        const aim=reachTo[n+i]*(count===3?1.02:1)
        const h=fit(pos,aim,family,blocked,maxThrow,aim)
        if(!h||Math.abs(h.r-aim)>.2*aim)return
        heads.push(h)
      }
      consider({heads,links,flags:[],bad:0,round:true,style:count===1?'Круг с центральным дождевателем':'Овал с осевым рядом'})
    }
    if(!oval){
      for(const t of [0,15,30,45])for(const r of [1,.96])for(const pad of [0,2,4,5])trial(1,0,t,r,pad)
      // In an almost round outline the furthest points may be too far
      // for a central circle that also has to stay inside the short axis.
      // Test a symmetric change of angular spacing at the two longer ends.
      if(a>b*1.04)for(const d of [35,38,41,44,47]){
        const angles=[d,90,180-d,180+d,270,360-d]
        for(const pad of [0,2,4,6])for(const reach of [1,.88,.8])
          trial(1,0,0,reach,pad,angles)
      }
    }else if(b>=4.1){
      for(const arm of [.48,.5,.46])for(const phi of [30,26,34])
        for(const reach of [.86,.92,1])for(const pad of [2,6,9])trial(3,arm,phi,reach,pad)
    }else{
      // Turn the four boundary positions slightly on the actual oval.
      // The nearest central head can then reach each without extending
      // both full circles beyond the permitted area.
      for(const arm of [.54,.56,.58,.6,.62,.64])for(const phase of [0,8,12,16,20,-12,-16,-20])
        for(const pad of [0,4,7]){
          trial(2,arm,phase,1,pad)
          // The side jets can stop short of the far end if the two
          // interior heads still reach every assigned rim position.
          if(a>6.1&&a<=6.9)trial(2,arm,phase,6.08/a,pad)
        }
    }
  }
  // Many large circles fall between the working ranges of full-circle
  // nozzles. Test a second ring on the actual outline. Every inner
  // sprinkler must reach its neighbours and its own part of the rim.
  function rings(p,shape,blocked,fit,consider){
    const {origin,b,theta,rim}=shape
    function trial(n,arm,phase,pad,central){
      const step=360/n,k=2,count=n*k,heads=[],links=[]
      const outer=Array.from({length:count},(_,i)=>rim(phase+(i-(k-1)/2)*step/k))
      if(outer.some(q=>!q||!contains(q,p)))return
      const inner=Array.from({length:n},(_,i)=>add(origin,rot([b*arm,0],(phase+step*i)*rad+theta)))
      if(inner.some(q=>!strict(q,p)))return
      const pts=outer.concat(inner)
      if(central)pts.push(origin)
      const reach=pts.map(()=>0)
      function link(i,j){
        const d=dist(pts[i],pts[j])
        links.push([i,j]);reach[i]=Math.max(reach[i],d);reach[j]=Math.max(reach[j],d)
      }
      for(let i=0;i<count;i++){
        link(i,(i+1)%count)
        link(i,count+Math.floor(i/k))
      }
      for(let i=0;i<n;i++){
        link(count+i,count+(i+1)%n)
        if(central)link(count+i,count+n)
      }
      for(const [i,q] of pts.entries()){
        const pos=i<count?{p:q,role:'Край',arc:150,start:0,round:true}:{p:q,role:'Внутри',arc:360,start:0,round:true}
        const d=reach[i]
        let h=fit(pos,d,'MP',blocked,10.7)
        if(i<count&&h){
          const arc=sectorAt(p,q,origin,h.r,pad)
          if(!arc)return
          h=fit(arc,d,'MP',blocked,10.7)
        }
        if(!h||h.r<d-E||h.r>d*1.12)return
        heads.push(h)
      }
      consider({heads,links,flags:[],bad:0,round:true,style:'Круг с внутренним кольцом'})
    }
    for(const phase of [0,12,24])for(const pad of [2,4,6,7.5]){
      trial(4,.427,phase,pad,false)
      for(const arm of [.46,.47,.475])trial(5,arm,phase,pad,false)
      trial(6,.5,phase,pad,true)
    }
  }
  return {measure,layouts,rings}
})()
if(typeof module!=='undefined')module.exports=RoundLawn
