const Irrigation=(()=>{
  const G=typeof require==='function'?require('./geometry.js'):Geo
  const C=typeof require==='function'?require('./catalog.js'):Catalog
  const Parts=typeof require==='function'?require('./parts.js'):LawnParts
  const {E,rad,mod,dist,lerp,area,bounds,inside,strict,contains,boundary,angle,next,sector,intersects,rot,add,sub,mul}=G
  const ceil=x=>Math.ceil(x-1e-7)
  const cap=320
  const nodes=()=>({points:[],links:[],bad:0})
  function insert(m,p,start,arc,role){
    if(m.points.length>=cap){m.bad++;return -1}
    // Keep exact bearings between corners. Display rounding can break mutual reach.
    const whole=Math.round(arc)
    const a=Math.abs(whole-arc)<1e-7?whole:arc
    m.points.push({p,start:mod(start),arc:a,role})
    return m.points.length-1
  }
  function connect(m,i,j){
    if(i>=0&&j>=0&&i!==j)m.links.push([i,j])
  }
  // Corresponding opposite edges use the same number of intervals.
  // Bilinear interpolation keeps each original vertex, including 87/93 degree corners.
  function quad(p,target,steps=null,rows=null,original=p){
    const m=nodes(),[a,b,c,d]=p
    const nx=steps?steps.length-1:ceil(Math.max(dist(a,b),dist(d,c))/target)
    const ny=rows||ceil(Math.max(dist(b,c),dist(a,d))/target)
    if((nx+1)*(ny+1)>cap)return null
    const t=i=>steps?steps[i]:i/nx
    const at=(i,j)=>lerp(lerp(a,b,t(i)),lerp(d,c,t(i)),j/ny)
    for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
      const q=at(i,j),corner=(i===0||i===nx)&&(j===0||j===ny)
      let from,to
      if(j===0&&i<nx)from=at(i+1,j)
      else if(i===nx&&j<ny)from=at(i,j+1)
      else if(j===ny&&i>0)from=at(i-1,j)
      else if(i===0)from=at(i,j-1)
      if(j===0&&i>0)to=at(i-1,j)
      else if(i===nx&&j>0)to=at(i,j-1)
      else if(j===ny&&i<nx)to=at(i+1,j)
      else if(i===0)to=at(i,j+1)
      const s=from?angle(q,from):0
      const id=insert(m,q,s,corner?mod(angle(q,to)-s):from?180:360,corner?'Угол':from?'Край':'Внутри')
      if(i)connect(m,id,id-1)
      if(j)connect(m,id,id-nx-1)
    }
    if(original!==p){
      const ids=[]
      for(let i=0;i<nx;i++)ids.push(i)
      for(let j=0;j<ny;j++)ids.push(j*(nx+1)+nx)
      for(let i=nx;i>0;i--)ids.push(ny*(nx+1)+i)
      for(let j=ny;j>0;j--)ids.push(j*(nx+1))
      followEdge(m,ids,original)
    }
    m.style='Сетка по сторонам'
    return m
  }
  // Orthogonal lawns with recesses and rectangular exclusions. A cell exists only
  // where turf exists. Sectors are the union of incident quadrants.
  function orthogonal(poly,voids,target){
    const grid=nodes(),rings=[poly,...voids]
    const turf=q=>inside(q,poly)&&!voids.some(t=>inside(q,t))
    const [l,t,r,b]=bounds(poly)
    function axis(k,a,b){
      const vals=[...new Set(rings.flat().map(q=>q[k]).filter(v=>v>=a&&v<=b))].sort((x,y)=>x-y)
      const result=[a]
      for(let i=1;i<vals.length;i++){
        const lo=vals[i-1],hi=vals[i],n=ceil((hi-lo)/target)
        if(n>cap)return []
        for(let j=1;j<=n;j++)result.push(lo+(hi-lo)*j/n)
      }
      return result
    }
    const xs=axis(0,l,r),ys=axis(1,t,b)
    if(!xs.length||!ys.length||xs.length*ys.length>cap*2)return null
    const cells=ys.slice(1).map((y,j)=>xs.slice(1).map((x,i)=>turf([(xs[i]+x)/2,(ys[j]+y)/2])))
    const ids=[]
    for(let j=0;j<ys.length;j++){
      ids.push([])
      for(let i=0;i<xs.length;i++){
        const q=[xs[i],ys[j]]
        const a=[cells[j]?.[i],cells[j]?.[i-1],cells[j-1]?.[i-1],cells[j-1]?.[i]]
        const n=a.filter(Boolean).length
        if(!n)continue
        if(n===2&&a[0]===a[2]){grid.bad++;continue}
        const k=n===4?0:a.findIndex((v,i)=>v&&!a[(i+3)%4])
        const id=insert(grid,q,k*90,n*90,['','Угол','Край','Выемка','Внутри'][n])
        ids[j][i]=id
        if(a[1]||a[2])connect(grid,id,ids[j][i-1])
        if(a[2]||a[3])connect(grid,id,ids[j-1]?.[i])
      }
    }
    grid.style='Сетка по контуру'
    return grid
  }
  // The chord between two retained vertices is only for deciding how many
  // intervals to try. Put the intermediate stations back on that same run
  // of the original boundary, never across a gap to an unrelated side.
  function followEdge(m,ids,p){
    if(!m||p.length<4||!ids.length)return
    const at=i=>m.points[ids[i%ids.length]]
    const anchors=[]
    for(let i=0;i<ids.length;i++){
      const h=at(i)
      if(!h)continue
      const k=p.findIndex(q=>dist(q,h.p)<E)
      if(k>=0)anchors.push([i,k])
    }
    if(anchors.length<3)return
    const changed=new Set()
    for(let a=0;a<anchors.length;a++){
      const [lo,start]=anchors[a],[last,stop]=next(anchors,a)
      const hi=last>lo?last:last+ids.length
      if(hi===lo+1||(start+1)%p.length===stop)continue
      const path=[p[start]],offset=[0]
      for(let i=start;i!==stop;){
        const j=(i+1)%p.length
        offset.push(offset.at(-1)+dist(p[i],p[j]))
        path.push(p[j]);i=j
      }
      const length=offset.at(-1),chord=dist(path[0],path.at(-1))
      if(chord<E)continue
      const original=Array.from({length:hi-lo+1},(_,k)=>at(lo+k)?.p)
      for(let i=lo+1;i<hi;i++){
        const h=at(i)
        if(!h)continue
        const t=dist(h.p,path[0])/chord,goal=t*length
        const step=Math.min(dist(h.p,original[i-lo-1]??path[0]),dist(h.p,original[i-lo+1]??path.at(-1)))
        let closest=Infinity,second=Infinity,corner=-1
        for(let j=1;j<path.length-1;j++){
          const delta=Math.abs(offset[j]-goal)
          const turn=Math.abs(180-mod(angle(path[j],path[j-1])-angle(path[j],path[j+1])))
          if(turn<18)continue
          if(delta<closest){second=closest;closest=delta;corner=j}
          else second=Math.min(second,delta)
        }
        // Between the two equally close corners of a short recess, keep
        // the station on the intervening edge instead of picking a side.
        if(closest>step*.36||second-closest<step*.06)corner=-1
        const right=offset.findIndex(x=>x>=goal)
        if(right<1)continue
        const prev=corner>=0?corner-1:right-1,after=corner>=0?corner+1:right
        const q=corner>=0?path[corner]:lerp(path[prev],path[after],(goal-offset[prev])/(offset[after]-offset[prev]))
        if(dist(q,h.p)<E)continue
        h.p=q
        h.start=mod(angle(q,path[after]))
        h.arc=corner>=0?mod(angle(q,path[prev])-h.start):180
        h.role=h.arc>185?'Выемка':h.arc<175?'Угол':'Край'
        if(corner>=0)h.bend=true
        changed.add(h)
      }
    }
    if(!changed.size)return
    for(let i=0;i<ids.length;i++){
      const h=at(i),prev=at(i+ids.length-1),after=at(i+1)
      if(!h||!prev||!after||h.bend||(!changed.has(h)&&!changed.has(prev)&&!changed.has(after)))continue
      h.start=mod(angle(h.p,after.p))
      h.arc=mod(angle(h.p,prev.p)-h.start)
      h.role=h.arc>185?'Выемка':h.arc<175?'Угол':'Край'
    }
  }
  function irregular(poly,holes,target,original=poly){
    const m=nodes()
    // A cutout that extends beyond this lawn is not a closed island.
    // Only place a separate perimeter on a wholly internal ring. Keep
    // the complete cutout for footprint checks and area measurement.
    for(let ring of [poly,...holes.filter(q=>q.every(v=>strict(v,poly)))]){
      const chosen=ring.filter((q,i)=>{
        const a=ring[(i+ring.length-1)%ring.length],b=next(ring,i)
        const turn=Math.abs(180-mod(angle(q,a)-angle(q,b)))
        return turn>30||Math.min(dist(a,q),dist(q,b))>target*.6
      })
      let verts=ring
      // For a finely traced curve, sample the arc, keeping hard vertices.
      if(chosen.length<ring.length){
        verts=[];let len=0
        for(let i=0;i<ring.length;i++){
          if(i)len+=dist(ring[i],ring[i-1])
          if(!i||chosen.includes(ring[i])||len>=target*.72){verts.push(ring[i]);len=0}
        }
        if(verts.length<3)verts=ring
        else if(verts.length>3&&!chosen.includes(verts.at(-1))&&dist(verts.at(-1),verts[0])<target*.38)verts.pop()
      }
      let indices=[]
      for(let k=0;k<verts.length;k++){
        const a=verts[k],b=next(verts,k),prev=verts[(k+verts.length-1)%verts.length]
        const s=angle(a,b), arc=mod(angle(a,prev)-s)
        let n=ceil(dist(a,b)/target)
        if(n>cap||indices.length+n>cap)return null
        for(let j=0;j<n;j++){
          let q=lerp(a,b,j/n)
          if(!contains(q,poly)||holes.some(h=>strict(q,h))){indices.push(-1);continue}
          const idx=insert(m,q,s,j?180:arc,j?'Край':arc>185?'Выемка':'Угол')
          indices.push(idx)
        }
      }
      if(verts!==ring||original!==poly)followEdge(m,indices,ring===poly?original:ring)
      indices.forEach((id,i)=>{
        connect(m,id,next(indices,i))
        if(id>=0)m.points[id].along=[indices[(i+indices.length-1)%indices.length],next(indices,i)]
      })
    }
    // Pair visible opposite sides behind the perimeter. Longer spans need
    // interior positions. Never bridge an exterior gap across a recess.
    const [l,t,r,b]=bounds(poly)
    let dx=(r-l)/ceil((r-l)/target),dy=(b-t)/ceil((b-t)/target)
    if((r-l)*(b-t)/dx/dy>cap*3)return null
    const valid=q=>strict(q,poly)&&!holes.some(h=>contains(q,h))
    const visible=(a,b)=>[.15,.35,.5,.65,.85].every(f=>valid(lerp(a,b,f)))
    for(let y=t+dy;y<b-E;y+=dy)for(let x=l+dx;x<r-E;x+=dx){
      let q=[x,y]
      if(valid(q)&&m.points.every(h=>dist(q,h.p)>.67*target)&&[poly,...holes].every(p=>p.every((a,i)=>G.dseg(q,a,next(p,i))>target*.40)))insert(m,q,0,360,'Внутри')
    }
    const seen=new Set(m.links.map(([i,j])=>Math.min(i,j)+'-'+Math.max(i,j)))
    m.points.forEach((h,i)=>{
      const hits=[]
      m.points.forEach((g,j)=>{
        let d=dist(h.p,g.p)
        if(i===j||d>target*1.17||!sector({...h,r:d},g.p)||!sector({...g,r:d},h.p))return
        const a=mod(angle(h.p,g.p)-h.start)
        if(h.arc<=120||g.arc<=120||h.arc<360&&(a<h.arc*.22||a>h.arc*.78))return
        if(visible(h.p,g.p))hits.push({j,d,a})
      })
      const selected=[]
      for(let {j,a} of hits.sort((a,b)=>a.d-b.d)){
        if(selected.some(k=>Math.abs(mod(a-k+180)-180)<55))continue
        selected.push(a)
        let key=Math.min(i,j)+'-'+Math.max(i,j)
        if(!seen.has(key)){connect(m,i,j);seen.add(key)}
        if(selected.length>=(h.arc===360?4:1))break
      }
    })
    m.style='Углы и периметр'
    return m
  }
  const presets=new Map()
  function choices(arc,family){
    const key=arc+'|'+family
    if(presets.has(key))return presets.get(key)
    const list=family==='auto'?[...C.options(arc,'MP'),...C.options(arc,'MP800')]:C.options(arc,family)
    if(presets.size>512)presets.clear()
    presets.set(key,list)
    return list
  }
  // Accept up to 5° of tracing error at a re-entrant corner. This is
  // a layout tolerance. The actual MP sector is still limited to 270°.
  const bendLimit=275
  function fit(pos,need,series,blocked,softLimit,aim=need){
    const rotor=series==='Rotor'
    let arc=pos.arc
    // An almost square corner gets a standard arc. The extra sliver is
    // included in spill. A protected edge may require turning it to one side.
    if(series==='corner')series='MP'
    else if(rotor)arc=Math.max(40,arc)
    else if(arc<90&&(arc>=87||arc>=82&&aim>4.3||arc<45||series==='MP800'))arc=90
    else if(arc>270&&arc<360)arc=arc<=bendLimit+E?270:360
    // Keep one ray on the boundary when reducing the arc. Do not
    // count a neighbour outside the fitted sector as reached.
    const shift=arc-pos.arc,center=mod(pos.start-Math.max(0,shift)/2)
    let best=null,bestScore=Infinity
    for(const item of choices(arc,series)){
      if(item.name==='MP-CORNER'&&arc>=90)continue
      const max=Math.min(item.nominal,softLimit)
      if(max<item.min-E||item.bar===2.1&&aim>=2.4&&!blocked.length)continue
      const r=Math.min(max,Math.ceil((Math.max(item.min,aim)-E)*100)/100)
      const h={...pos,...item,r,start:center,arc,need}
      if(blocked.length){
        const allowed=()=>!blocked.some(p=>intersects(h,p))
        if(!allowed()){
          let rr=0,ss=center
          for(const s of Math.abs(shift)>E?new Set([center,pos.start,mod(pos.start-shift),mod(pos.start-shift/2)]):[center]){
            h.start=s;h.r=r
            if(allowed()){rr=r;ss=s;break}
            h.r=item.min
            if(!allowed())continue
            let lo=item.min,hi=r
            for(let j=0;j<17;j++){
              h.r=(lo+hi)/2
              if(allowed())lo=h.r;else hi=h.r
            }
            const safe=Math.max(item.min,Math.floor(lo*100)/100)
            if(safe>rr){rr=safe;ss=s}
          }
          if(!rr)continue
          h.start=ss;h.r=rr
          if(!allowed())continue
        }
      }
      let score=1000*Math.max(0,aim-h.r)+Math.max(0,h.r-aim)
      if(rotor){
        // Compare flow per sector as well as screw travel. Prefer matched
        // inserts near their design throw and avoid strong stream breakup.
        const fraction=1-h.r/item.nominal
        const target=Math.max(.5,h.r*h.r*arc/360*.25)
        score+=fraction*2+Math.abs(Math.log(item.flow/target))*.6+
          (item.estimated&&fraction<.16?-.5:0)
      }else{
        score+=item.nominal*.004+(item.bar===2.8?0:item.bar===3?.055:.06)
      }
      if(score<bestScore){bestScore=score;best=h}
    }
    return best
  }
  function nozzles(m,series,blocked,softLimit,limits=null){
    const needs=m.points.map(()=>0)
    m.links.forEach(([i,j])=>{let d=dist(m.points[i].p,m.points[j].p);needs[i]=Math.max(needs[i],d);needs[j]=Math.max(needs[j],d)})
    const heads=[],ids=[],flags=[]
    let bad=m.bad
    for(let i=0;i<m.points.length;i++){
      const pos=m.points[i],need=needs[i]
      if(need<E){bad++;continue}
      const aim=Math.min(need,limits?.[i]??Infinity)
      const useRotor=series==='adaptive'&&(aim>9.1+E||pos.arc<87&&aim>4.3+E||pos.arc>bendLimit+E&&pos.arc<360&&aim>=4)
      const family=useRotor?'Rotor':series==='adaptive'?'auto':series
      let best=fit(pos,need,family,blocked,softLimit,aim)
      if(!best&&blocked.length&&pos.arc>=87&&pos.arc<90&&family!=='Rotor'&&family!=='MP800'){
        best=fit(pos,need,'corner',blocked,softLimit,aim)
      }
      if(!best){bad++;continue}
      if(pos.arc<(best.series==='Rotor'?40:45)||best.arc-pos.arc>12)flags.push('Угол выходит за диапазон выбранного сопла.')
      best.originalArc=pos.arc;best.originalStart=pos.start
      ids[i]=heads.length;heads.push(best)
    }
    const links=m.links.map(([i,j])=>[ids[i],ids[j]]).filter(([i,j])=>i!=null&&j!=null)
    return {heads,links,bad,style:m.style,flags}
  }
  // A tapered lawn can span its full depth with just two opposing
  // banks. Space stations more widely towards the broad end. For each
  // head, limit its design throw to the nearest non-incident boundary.
  // These limits are proposals only. Every footprint is measured unclipped.
  function edgeDistances(m,p){
    return m.points.map(h=>{
      let bound=Infinity
      for(let k=0;k<p.length;k++){
        const d=G.dseg(h.p,p[k],next(p,k))
        if(d>.015)bound=Math.min(bound,d)
      }
      return bound
    })
  }
  // Probe the usable depth in the actual sector, not behind it. This is
  // only a proposal for the search. All areas use the full fitted footprint.
  function sectorDepth(h,p){
    const n=Math.ceil(h.arc/6),depth=[]
    for(let j=0;j<n;j++){
      const end=add(h.p,rot([h.r,0],(h.start+h.arc*(j+.5)/n)*rad))
      let d=h.r
      for(let k=0;k<p.length;k++){
        const t=G.crossing(h.p,end,p[k],next(p,k))
        if(t!=null&&t>1e-6)d=Math.min(d,h.r*t)
      }
      depth.push(d*d)
    }
    return (limit)=>{
      let lo=0,hi=h.r
      const excess=r=>depth.reduce((a,d)=>a+Math.max(0,r*r-d),0)-limit*n*r*r
      if(excess(hi)<=E)return hi
      for(let j=0;j<11;j++){
        const r=(lo+hi)/2
        if(excess(r)>0)hi=r
        else lo=r
      }
      return lo
    }
  }
  // Project movable interior positions into their neighbours' reach.
  // Keep the original variant too. No polygon vertex or edge is moved.
  function balance(m,p,voids,target){
    if(!m||!m.points.some(h=>h.role==='Внутри'))return
    const points=m.points.map(h=>({...h}))
    let moved=false
    for(let round=0;round<16;round++){
      let changed=false
      for(const [i,j] of m.links){
        const h=points[i],g=points[j],d=dist(h.p,g.p)
        const a=h.role==='Внутри',b=g.role==='Внутри'
        if(!a&&!b||d<=target+1e-6)continue
        const shrink=(1-target/d)/(a&&b?2:1)
        const delta=mul(sub(g.p,h.p),shrink)
        // Correct the longer coordinate only to keep the other row aligned.
        if(Math.abs(delta[0])>Math.abs(delta[1]))delta[1]=0
        else delta[0]=0
        if(a)h.p=add(h.p,delta)
        if(b)g.p=sub(g.p,delta)
        changed=moved=true
      }
      if(!changed)break
    }
    const updated={...m,points}
    if(moved&&inLawn(updated,p,voids))return updated
  }
  function banks(p,blocked,consider,original=p){
    const [a,b,c,d]=p,left=dist(a,d),right=dist(b,c)
    const length=Math.max(dist(a,b),dist(c,d)),width=Math.max(left,right)
    if(width<2||length>120||Math.min(left,right)<.65)return
    const taper=(left-right)/(left+right)
    const skew=Math.abs(taper)>.05
    const cols=Math.max(1,Math.round(2*length/(left+right)))
    const start=Math.max(2,Math.ceil(length/14.3),cols-1)
    const end=Math.min(30,cols+2)
    if(start>end)return
    // Equal depth is covered by the ordinary grid. Add one direction
    // with reduced throw when edge spacing is a poor fit for the depth.
    const biases=skew?[0,.5*taper,.75*taper,taper,1.5*taper]:[0]
    for(let nx=start;nx<=end;nx++){
      if(!skew&&Math.abs(length/nx-width)<.03)continue
      for(let bias of biases){
        const k=Math.max(-.8,Math.min(.8,bias))
        const steps=Array.from({length:nx+1},(_,i)=>i/nx+k*i/nx*(1-i/nx))
        const m=quad(p,0,steps,1)
        const limits=edgeDistances(m,p)
        if(p!==original){
          const ring=Array.from({length:nx+1},(_,i)=>i)
          ring.push(...ring.map(i=>2*nx+1-i))
          ring.forEach((id,i)=>m.points[id].along=[ring[(i+ring.length-1)%ring.length],next(ring,i)])
          followEdge(m,ring,original)
          snapToLawn(m,original)
          if(!inLawn(m,original,[]))continue
        }
        m.style=skew?'Два ряда с переменным радиусом':'Два ряда по краям'
        // Only spend extra reach where a neighbour can actually benefit.
        // Do not extend every throw just because one corner needs it.
        for(const slack of [1.05,1.075,1.1]){
          const tuned=limits.slice()
          for(const [i,j] of m.links){
            const d=dist(m.points[i].p,m.points[j].p)
            if(d<=limits[i]*slack)tuned[i]=Math.max(tuned[i],d)
            if(d<=limits[j]*slack)tuned[j]=Math.max(tuned[j],d)
          }
          consider(nozzles(m,'adaptive',blocked,14.3,tuned))
        }
        for(const margin of [1,1.055]){
          consider(nozzles(m,'adaptive',blocked,14.3,limits.map(v=>v*margin)))
        }
      }
    }
  }
  function strip(p,blocked,maxWidth=1.8){
    if(p.length!==4||Math.abs(p[2][0]-p[1][0])>.025||Math.abs(p[3][0])>.025||Math.abs(p[2][1]-p[3][1])>.025)return null
    const length=p[1][0],width=(p[2][1]+p[3][1])/2
    if(length<4||width>maxWidth||length/width<2.5)return null
    const row=C.strips.find(o=>o.w>=width-E)||C.strips.at(-1)
    const n=ceil(length/row.l)
    if(n>=cap)return null
    const heads=[],links=[]
    for(let i=0;i<=n;i++){
      let x=i*length/n, y=i%2?0:width,dy=i%2?row.w:-row.w
      let a=i?x-row.l:x,b=i===n?x:x+row.l
      let name=i&&i<n?'MP-SS-530':(i===0)===(dy<0)?'MP-LCS-515':'MP-RCS-515'
      const box=[[a,y],[b,y],[b,y+dy],[a,y+dy]]
      const h={box,p:[x,y],name,sku:name,bar:row.bar,series:'Strip',flow:i&&i<n?row.side:row.end,
        width:row.w,length:b-a,role:i&&i<n?'Середина полосы':'Торец полосы',start:dy<0?270:90,arc:0,r:row.l}
      if(blocked.some(q=>intersects(h,q)))return null
      if(i)links.push([i-1,i])
      heads.push(h)
    }
    return {heads,links,bad:0,style:'Полоса',flags:[]}
  }
  function auditLinks(m){
    const {heads,links}=m
    let missing=0,near=0,unpaired=0
    for(const h of heads){h.incoming=[];h.neighbours=[]}
    for(let i=0;i<heads.length;i++)for(let j=0;j<heads.length;j++){
      if(i===j)continue
      const h=heads[i],g=heads[j],d=dist(h.p,g.p)
      if(d>E&&sector(h,g.p))g.incoming.push(i)
      if(i<j&&d<((h.box||g.box) ? .35 : .49*Math.min(h.r,g.r)))near++
    }
    m.broken=[]
    let deficit=0,largeGaps=0,gapPenalty=0,neither=0
    for(let [i,j] of links){
      const h=heads[i],g=heads[j]
      h.neighbours.push(j);g.neighbours.push(i)
      if(!g.incoming.includes(i)||!h.incoming.includes(j)){
        m.broken.push([i,j])
        if(!g.incoming.includes(i)&&!h.incoming.includes(j))neither++
        const d=dist(h.p,g.p)
        // Score an angular miss by the physical distance to the nearest
        // ray or arc. The incoming and broken lists above stay exact.
        const shortfall=(u,v)=>{
          if(u.box)return 1
          const bearing=mod(angle(u.p,v.p)-u.start)
          const miss=bearing<=u.arc?0:Math.min(bearing-u.arc,360-bearing)
          const x=Math.cos(miss*rad)
          if(x<=0)return 1
          return Math.hypot(Math.sin(miss*rad),Math.max(0,x-u.r/Math.max(E,d)))
        }
        const gap=Math.max(g.incoming.includes(i)?0:shortfall(h,g),h.incoming.includes(j)?0:shortfall(g,h))
        deficit+=gap;gapPenalty+=gap*gap
        if(gap>.05+E)largeGaps++
      }
    }
    heads.forEach(h=>{
      if(!h.incoming.length&&!(h.arc>=30&&h.arc<=60||h.box))missing++
      if(!h.box&&h.arc>60&&h.neighbours.length<(h.role==='Внутри'?3:2))unpaired++
    })
    return {missing,near,unpaired,deficit,largeGaps,gapPenalty,neither}
  }
  // A separate measurement grid never adds, removes or moves a nozzle.
  function sample(p,voids,heads,fine){
    let [l,t,r,b]=bounds(p),span=Math.max(r-l,b-t)
    const margin=Math.max(0,...heads.map(h=>h.box?h.length:h.r))
    const step=Math.max(fine?.047:.16,(span+2*margin)/(fine?500:147))
    const edge=Math.ceil(margin/step)+1
    const nx=Math.ceil((r-l)/step)+2*edge,ny=Math.ceil((b-t)/step)+2*edge
    const x0=l+step*(.5-edge),y0=t+step*(.5-edge),a=step*step
    const wet=new Uint16Array(nx*ny),mask=new Uint8Array(nx*ny)
    function paint(poly,v){
      for(let iy=0;iy<ny;iy++){
        const y=y0+iy*step,cuts=[]
        for(let j=0;j<poly.length;j++){
          const [u,w]=poly[j],[c,d]=next(poly,j)
          if((w>y)!==(d>y))cuts.push(u+(c-u)*(y-w)/(d-w))
        }
        cuts.sort((a,b)=>a-b)
        for(let j=0;j<cuts.length-1;j+=2){
          let left=Math.max(0,ceil((cuts[j]-x0)/step)),right=Math.min(nx,ceil((cuts[j+1]-x0)/step))
          if(left<right)mask.fill(v,iy*nx+left,iy*nx+right)
        }
      }
    }
    paint(p,1);voids.forEach(q=>paint(q,0))
    for(let h of heads){
      const [x,y]=h.p
      const [x1,y1,x2,y2]=h.box?bounds(h.box):[x-h.r,y-h.r,x+h.r,y+h.r]
      const lowX=Math.max(0,ceil((x1-x0)/step)),hiX=Math.min(nx-1,Math.floor((x2-x0)/step+E))
      const lowY=Math.max(0,ceil((y1-y0)/step)),hiY=Math.min(ny-1,Math.floor((y2-y0)/step+E))
      let u=Math.cos(h.start*rad),v=Math.sin(h.start*rad),w=Math.cos((h.start+h.arc)*rad),z=Math.sin((h.start+h.arc)*rad)
      for(let j=lowY;j<=hiY;j++)for(let i=lowX;i<=hiX;i++){
        let dx=x0+i*step-x,dy=y0+j*step-y
        if(h.box&&!contains([x+dx,y+dy],h.box))continue
        if(!h.box){
          if(dx*dx+dy*dy>h.r*h.r+E)continue
          if(h.arc!==360){
            const a=u*dy>=v*dx-E,b=z*dx>=w*dy-E
            if(h.arc<=180?!(a&&b):!(a||b))continue
          }
        }
        wet[j*nx+i]++
      }
    }
    let total=0,dry=0,double=0,off=0,dots=[],peak=0,hot=0
    for(let i=0;i<mask.length;i++){
      if(mask[i]){
        total++
        if(!wet[i]){
          dry++
          if(fine&&dots.length<2000)dots.push([x0+i%nx*step,y0+Math.floor(i/nx)*step])
        }
        if(wet[i]>=2)double++
        if(wet[i]>peak)peak=wet[i]
        if(wet[i]>=8)hot++
      }else if(wet[i])off++
    }
    return {total,area:voids.length?total*a:Math.abs(area(p)),dry:dry*a,spill:off*a,
      coverage:total?100*(total-dry)/total:0,overlap:total?100*double/total:0,dots,step,peak,hot:hot*a}
  }
  // Candidate construction may span a short notch. The original polygon is
  // always retained for containment, overspray, hard exclusions and reporting.
  function simplify(p,limit){
    const q=p.slice()
    for(;;){
      let best=limit,index=-1
      if(q.length<=4)break
      for(let i=0;i<q.length;i++){
        const prev=q[(i+q.length-1)%q.length],v=next(q,i)
        const h=G.dseg(q[i],prev,v)
        if(h<best-E){best=h;index=i}
      }
      if(index<0)break
      q.splice(index,1)
    }
    return q
  }
  function inLawn(m,p,voids){
    return m&&m.points.every(h=>contains(h.p,p)&&!voids.some(q=>strict(h.p,q)))
  }
  function snapToLawn(m,p){
    if(!m)return
    let moved=false
    for(const pos of m.points)if(!contains(pos.p,p)){
      const q=pos.p
      let min=Infinity
      for(let i=0;i<p.length;i++){
        const v=p[i],w=next(p,i),dir=sub(w,v)
        let raw=((q[0]-v[0])*dir[0]+(q[1]-v[1])*dir[1])/dist(v,w)**2
        const snap=lerp(v,w,Math.max(0,Math.min(1,raw)))
        if(dist(q,snap)<min){min=dist(q,snap);pos.p=snap}
      }
      moved=true
    }
    if(!moved)return
    // Recompute both bearings if the outline moved a perimeter position.
    for(const pos of m.points){
      if(pos.bend||!pos.along||pos.along.some(i=>i<0))continue
      const [prev,after]=pos.along.map(i=>m.points[i].p)
      pos.start=angle(pos.p,after)
      const arc=mod(angle(pos.p,prev)-pos.start)
      pos.arc=Math.abs(arc-Math.round(arc))<1e-7?Math.round(arc):arc
      pos.role=pos.arc>185?'Выемка':pos.arc<175?'Угол':'Край'
    }
  }
  // Cut off a long narrow extension at its junction with the main lawn.
  // Account for mildly nonparallel sides. No pair of co-located end heads.
  function limb(p,blocked){
    for(let i=0;i<p.length;i++){
      const left=p[i],right=next(p,i),a=angle(left,right),w=dist(left,right)
      if(w<1.08||w>2.2+E)continue
      const project=q=>rot(sub(q,left),-a*rad)
      const flat=p.map(project),end=flat[(i+2)%p.length],begin=flat[(i+p.length-1)%p.length]
      if(Math.abs(begin[0])>.55||Math.abs(end[0]-w)>.55)continue
      let depth=Math.min(begin[1],end[1])
      if(depth<5)continue
      const leftAt=x=>lerp(left,p[(i+p.length-1)%p.length],x/begin[1])
      const rightAt=x=>lerp(right,p[(i+2)%p.length],x/end[1])
      let first=2,last=p.length,from=null
      const width=Math.max(w,dist(leftAt(depth),rightAt(depth)))
      if(width<=1.5+E&&p.length>=7){
        const shortLeft=begin[1]<end[1]
        const step=flat[(i+(shortLeft?p.length-2:3))%p.length],far=flat[(i+(shortLeft?p.length-3:4))%p.length]
        const x=shortLeft?0:w
        const along=shortLeft?end[1]:begin[1]
        if(Math.abs(step[1]-depth)<.1&&far[1]>depth+2&&far[1]<along-E&&
           Math.abs(far[0]-step[0])<.15&&Math.abs(step[0]-x)<.6&&Math.abs(far[0]-x)+w<=2){
          depth=far[1];from=!shortLeft
          if(shortLeft)last-=3;else first+=3
        }
      }
      if(width>2.2+E)continue
      const length=depth-.7,head=strip([[0,0],[length,0],[length,width],[0,width]],[],2.2)
      if(!head)continue
      const row=C.strips.find(o=>o.bar===head.heads[0].bar)
      // A strip wider than one throw needs a run on each edge. A short
      // step in a narrow strip can be spanned from its continuous edge.
      // For straight, narrow strips alternate positions along the two edges.
      const template=head.heads,links=head.links
      const sides=from!=null?[from]:width>1.5+E?[false,true]:[null]
      head.heads=[];head.links=[]
      for(const side of sides){
        const offset=head.heads.length
        for(let j=0;j<template.length;j++){
          const onLeft=side??(j%2===0),edge=onLeft?leftAt:rightAt
          const q=edge(j*length/(template.length-1))
          const along=side==null?a+90:angle(q,edge(depth))
          const span=row.l,dy=onLeft?-row.w:row.w
          // Continue the last side nozzle beyond the cut into the main lawn.
          const box=[[j?-span:0,0],[span,0],[span,dy],[j?-span:0,dy]].map(x=>add(q,rot(x,along*rad)))
          const name=j?'MP-SS-530':onLeft?'MP-LCS-515':'MP-RCS-515'
          head.heads.push({...template[j],p:q,box,name,sku:name,start:mod(along+(onLeft?-90:90)),
            role:j?'Середина полосы':'Торец полосы',length:j?span*2:span,flow:j?row.side:row.end})
        }
        head.links.push(...links.map(([i,j])=>[i+offset,j+offset]))
      }
      if(head.heads.some(h=>!contains(h.p,p)||blocked.some(q=>intersects(h,q))))continue
      let rest=[leftAt(depth),rightAt(depth)]
      if(from===true)rest[1]=p[(i+4)%p.length]
      if(from===false)rest[0]=p[(i+p.length-3)%p.length]
      for(let j=first;j<last;j++){
        const q=p[(i+j)%p.length]
        if(dist(q,rest[0])>.15&&dist(q,rest[1])>.15)rest.push(q)
      }
      if(G.validate(rest)||area(rest)<4)continue
      return {head,rest}
    }
    return null
  }
  function join(band,m){
    const offset=band.heads.length
    if(m.heads.some(h=>band.heads.some(k=>dist(h.p,k.p)<.35)))return null
    return {...m,bankSize:offset,style:'Полоса и периметр',heads:[...band.heads,...m.heads],links:[...band.links,...m.links.map(e=>e.map(i=>i+offset))]}
  }
  // A narrow connector can be shorter than a nominal corner strip. Try
  // both long banks. Keep the full, untrimmed catalogue footprint on the plan.
  function stripBanks(q,blocked){
    const sets=[]
    for(let k=0;k<4;k++){
      const a=q[k],b=next(q,k),c=q[(k+2)%4],d=q[(k+3)%4],len=dist(a,b)
      const bearing=angle(a,b),u=mul(sub(b,a),1/len)
      const depth=v=>u[0]*(v[1]-a[1])-u[1]*(v[0]-a[0])
      const width=Math.max(depth(c),depth(d))
      if(width>1.5+E||len<2.7||len<2*width||Math.min(depth(c),depth(d))<.35)continue
      const world=(x,y)=>add(a,rot([x,y],bearing*rad))
      for(const row of C.strips){
        if(row.w+E<width)continue
        const n=ceil(len/row.l)
        if(n>36)continue
        const heads=[],links=[]
        for(let j=0;j<=n;j++){
          const x=len*j/n,x0=j?x-row.l:x,x1=j<n?x+row.l:x
          const name=j===0?'MP-RCS-515':j===n?'MP-LCS-515':'MP-SS-530'
          const box=[world(x0,0),world(x1,0),world(x1,row.w),world(x0,row.w)]
          heads.push({p:world(x,0),box,name,sku:name,series:'Strip',bar:row.bar,
            role:j===0||j===n?'Торец полосы':'Середина полосы',r:row.l,arc:0,start:mod(bearing+90),
            width:row.w,length:x1-x0,flow:j===0||j===n?row.end:row.side,bank:true})
          if(j)links.push([j-1,j])
        }
        if(heads.every(h=>!blocked.some(v=>intersects(h,v))))sets.push({heads,links,style:'Полоса',bad:0,flags:[]})
      }
    }
    return sets
  }

  function partOptions(q,blocked){
    const choices=[],seen=new Set(),grids=new Set()
    const width=Math.max(dist(q[0],q[1]),dist(q[2],q[3]))
    const height=Math.max(dist(q[1],q[2]),dist(q[3],q[0]))
    function save(m){
      if(!m||m.bad||m.flags.length||!m.heads.length)return
      const sig=m.heads.map(h=>[...h.p,h.r,h.start,h.arc,h.bar,h.sku].join(',')).join('/')
      if(seen.has(sig))return
      seen.add(sig)
      const audit=auditLinks(m)
      if(m.broken.length||audit.missing||audit.unpaired||audit.near)return
      const s=sample(q,[],m.heads,false)
      if(s.coverage<95)return
      const regimes=new Set(m.heads.map(h=>h.series+h.bar))
      const rank=m.heads.length+25*s.spill/Math.max(s.area,4)+.4*(regimes.size-1)+.2*Number(m.heads.some(h=>h.series==='MP800'))
      choices.push({m,rank})
    }
    for(const m of stripBanks(q,blocked))save(m)
    const smallest=(ceil(width/10.7)+1)*(ceil(height/10.7)+1)
    for(const target of [10.7,9.1,6.7,6.1,5.8,4.5,4.1,3.1,3,2.6,2.25,2.05]){
      const nx=ceil(width/target),ny=ceil(height/target),id=nx+'x'+ny
      if(grids.has(id)||(nx+1)*(ny+1)>Math.min(100,4*smallest))continue
      grids.add(id)
      const m=quad(q,target)
      if(!m)continue
      for(const family of ['MP','MP800','auto'])save(nozzles(m,family,blocked,10.7))
    }
    choices.sort((a,b)=>a.rank-b.rank)
    const selected=[],layouts=new Set()
    for(const opt of choices){
      const h=opt.m.heads[0]
      const key=h.box?'bank'+h.start:'grid'+opt.m.heads.length
      if(layouts.has(key))continue
      layouts.add(key)
      selected.push(opt)
      if(selected.length>=3)break
    }
    return selected
  }
  // If two panels share a corner, a single real nozzle must cover the
  // union of the two cones and reach the original neighbours on both sides.
  function mergeCorner(a,b,blocked){
    if(a.box||b.box)return null
    const ab=mod(b.start-a.start),ba=mod(a.start-b.start)
    const x=Math.max(a.arc,ab+b.arc),y=Math.max(b.arc,ba+a.arc)
    let arc=Math.min(x,y,360)
    if(Math.abs(arc-Math.round(arc))<1e-6)arc=Math.round(arc)
    const pos={p:a.p,start:x<=y?a.start:b.start,arc,role:arc>185?'Выемка':'Край'}
    const h=fit(pos,Math.max(a.need,b.need),'auto',blocked,10.7)
    return h&&h.r>=h.need-E&&h.arc-arc<12? h:null
  }
  function combine(a,b,blocked){
    const heads=a.heads.slice(),links=a.links.slice(),ids=[]
    for(const h of b.heads){
      const i=a.heads.findIndex(g=>dist(h.p,g.p)<.35)
      if(i<0){ids.push(heads.length);heads.push(h);continue}
      if(dist(h.p,heads[i].p)>1e-6)return null
      const merged=mergeCorner(heads[i],h,blocked)
      if(!merged)return null
      ids.push(i);heads[i]=merged
    }
    for(const [x,y] of b.links){
      const i=ids[x],j=ids[y]
      if(i===j)return null
      if(!links.some(([u,v])=>u===i&&v===j||u===j&&v===i))links.push([i,j])
    }
    return {heads,links,bad:0,flags:[],style:'Разный шаг по частям газона'}
  }
  function multipart(p,blocked,consider){
    const cache=new Map(),layouts=Parts.partitions(p)
    for(const parts of layouts){
      let beam=[{m:{heads:[],links:[]},rank:0}]
      for(const q of parts){
        const key=Parts.key(q)
        if(!cache.has(key))cache.set(key,partOptions(q,blocked))
        const pairs=[]
        for(const a of beam)for(const b of cache.get(key)){
          const m=combine(a.m,b.m,blocked)
          if(m&&m.heads.length<=cap)pairs.push({m,rank:a.rank+b.rank})
        }
        beam=pairs.sort((a,b)=>a.rank-b.rank).slice(0,6)
        if(!beam.length)break
      }
      for(const {m} of beam){
        // Link audits belong to the final variant, never mutate a cached panel.
        const copy={...m,heads:m.heads.map(h=>({...h})),parts:parts.length}
        if(copy.heads.some(h=>!contains(h.p,p)))continue
        const a=auditLinks(copy)
        if(a.near||a.missing||a.unpaired||copy.broken.length)continue
        consider(copy)
      }
    }
  }
  // Inside coverage is capped at 100%. Dry and outside areas have
  // independent budgets, so wetting a path can never compensate a hole.
  function within(s){
    return s.area>0&&s.coverage>=95-E&&s.dry<=s.area*.05+E&&s.spill<=s.area*.05+E
  }
  function rating(m,s){
    const area=Math.max(s.area,.01),n=m.heads.length
    const off=100*s.spill/area,dry=100-s.coverage
    const regimes=new Set(m.heads.map(h=>h.series+' '+h.bar)).size
    const tiny=m.heads.filter(h=>h.bar<2.8).length
    // One, two or three streams are normal. Overlap is a geometric check,
    // never a proxy for precipitation or a reason to require double cover.
    const crowding=100*s.hot/area*3+Math.max(0,s.peak-7)*1.8
    return n*1.65+5*m.near+4*m.unpaired+3.6*m.missing+30*m.bad+6*m.flags.length+
      m.neither*.75+m.broken.length*.25+2.8*m.deficit+5*m.gapPenalty+.28*m.largeGaps+
      .34*dry+5*Math.max(0,dry-5)+.53*off+.11*Math.max(0,off-5)+Math.min(9,Math.max(0,off-5)*1.5)+crowding+
      .42*Math.max(0,regimes-1)+.015*tiny+.09*new Set(m.heads.map(h=>h.name)).size
  }
  function design(poly,exclusions=[],opt={}){
    for(const p of [poly,...exclusions.map(s=>s.poly)]){
      const error=G.validate(p)
      if(error)throw Error(error)
    }
    const {poly:p,a,toLocal,toWorld}=G.frame(poly)
    const holes=exclusions.map(s=>{
      const ring=s.poly.map(toLocal)
      return {...s,poly:area(ring)<0?ring:ring.reverse()}
    })
    const voids=holes.map(s=>s.poly).filter(q=>G.overlap(q,p))
    const blocked=holes.filter(s=>s.type!=='path'||!opt.allowPaths).map(s=>s.poly)
    const [l,t,r,b]=bounds(p)
    const convex=!voids.length&&p.length===4&&p.every((q,i)=>mod(angle(q,p[(i+3)%4])-angle(q,next(p,i)))<175)
    const axes=[p,...voids].every(r=>r.every((q,i)=>Math.min(Math.abs(q[0]-next(r,i)[0]),Math.abs(q[1]-next(r,i)[1]))<1e-5))
    let best=null,bestScore=Infinity
    const tested=new Set(),variants=[]
    function consider(m){
      if(!m||m.heads.length>cap||m.heads.some(h=>h.box&&!contains(h.p,p)))return
      const key=m.heads.map(h=>[h.p.map(x=>x.toFixed(3)),h.r,h.name,h.bar,h.arc,h.start].join(',')).join('/')
      if(tested.has(key))return
      tested.add(key)
      Object.assign(m,auditLinks(m))
      const s=sample(p,voids,m.heads,false)
      const cost=rating(m,s)
      variants.push({m,cost,off:s.spill,dry:s.dry,pre:s})
      if(cost<bestScore){best=m;bestScore=cost}
    }
    let band=convex&&strip(p,blocked)
    if(band)consider(band)
    const extent=Math.max(r-l,b-t)
    if(extent>400||Math.abs(area(p))>18000)throw Error('Проверьте масштаб. Разделите крупный газон на части до 400 м и 1,8 га.')
    const limbPair=!convex&&!voids.length&&p.length>4?limb(p,blocked):null
    const levels=convex?[10.7,9.1,6.7,6.1,5.8,4.5,4.1,3.0]:[10.7,9.1,8.65,8.1,7.65,7,6.7,6.1,5.8,5.3,4.75,4.5,4.1,3.75,3.35,3.0]
    if(Math.min(r-l,b-t)<=3.2||!convex&&Math.abs(area(p))<170)levels.push(2.6,2.25,2.05)
    if(!band||bestScore>45){
      if(convex)banks(p,blocked,consider)
      else if(!voids.length&&p.length<=12&&p.length>4){
        const sides=simplify(p,.10)
        if(sides.length===4&&sides.every((q,i)=>mod(angle(q,sides[(i+3)%4])-angle(q,next(sides,i)))<175)){
          // A redundant click can split the longest side in two. Retain
          // the original frame for all geometry and exclusion checks.
          const frame=G.frame(sides)
          banks(frame.poly.map(frame.toWorld),blocked,consider,p)
        }
      }
      if(extent>=10){
        const seen=new Set()
        for(const step of [14.3,13.4,12.5,11.6,10.65,10,9.1,8.2]){
          const m=convex?quad(p,step):axes?orthogonal(p,voids,step):irregular(p,voids,step)
          if(!m||!m.points.length||m.points.length>cap)continue
          const key=m.points.map(h=>h.p.map(v=>v.toFixed(3)).join(',')).join('/')
          if(seen.has(key))continue
          seen.add(key)
          const rotors=nozzles(m,'Rotor',blocked,14.3)
          if(!rotors.bad&&rotors.heads.length&&rotors.heads.every(h=>h.need>=6.8)){
            rotors.style='Роторы по углам, сторонам и внутри'
            consider(rotors)
          }
          const mixed=nozzles(m,'adaptive',blocked,14.3)
          if(mixed.heads.some(h=>h.series==='Rotor'))consider(mixed)
        }
      }
      for(let target of levels){
        if(Math.abs(area(p))/(target*target)>cap)continue
        const candidates=convex?[quad(p,target)]:[...(axes?[orthogonal(p,voids,target)]:[]),irregular(p,voids,target)]
        if(!convex&&!axes){
          const moved=balance(candidates[0],p,voids,target*.95)
          if(moved)candidates.push(moved)
        }
        if(limbPair){
          const {rest,head}=limbPair
          for(let ring of [rest,simplify(rest,.6),simplify(rest,1.1),simplify(rest,1.6)]){
            const sub=irregular(ring,[],target,rest)
            if(inLawn(sub,p,voids)){
              for(let family of ['MP','MP800']){
                consider(join(head,nozzles(sub,family,blocked,target)))
                consider(join(head,nozzles(sub,family,blocked,10.7)))
              }
            }
          }
        }
        if(!convex&&p.length>4&&p.length<55){
          let simple=simplify(p,Math.min(target*.32,1.75))
          if(simple.length<p.length){
            const right=simple.length===4&&simple.every((q,i)=>mod(angle(q,simple[(i+3)%4])-angle(q,next(simple,i)))<165)
            const reduced=right?quad(simple,target,null,null,p):irregular(simple,[],target,p)
            snapToLawn(reduced,p)
            if(inLawn(reduced,p,voids)){
              reduced.style='Периметр с короткими уступами'
              candidates.push(reduced)
            }
          }
        }
        for(const m of candidates){
          if(!m||m.points.length>cap)continue
          // Even when an outline cannot be split into panels, let different
          // radii use both catalogue families. Group supply only after design.
          for(const family of ['MP','MP800','auto']){
            if(target>6.7&&family==='MP800'&&Math.min(r-l,b-t)>6.7)continue
            consider(nozzles(m,family,blocked,10.7))
            if(!convex)consider(nozzles(m,family,blocked,target))
          }
        }
      }
    }
    if(!convex&&!voids.length)multipart(p,blocked,consider)
    // Refit a short list of distinct arrangements around bends and
    // recesses. A second proposal restores the least extra reach needed
    // to keep an incoming stream. Recheck both after catalogue fitting.
    if(!convex&&variants.length){
      const pool=variants.filter(v=>v.m.heads.length>0&&v.m.heads.length<=100&&
        v.off>v.pre.area*.025&&v.pre.coverage>=93&&(!v.m.heads.some(h=>h.box)||v.m.bankSize)).sort((a,b)=>a.cost-b.cost)
      const layouts=new Set()
      for(const {m} of pool){
        const key=m.heads.map(h=>h.p.map(v=>v.toFixed(2)).join(',')).join('/')
        if(layouts.has(key))continue
        layouts.add(key)
        const count=m.bankSize||0
        const bank={heads:m.heads.slice(0,count),links:m.links.filter(([i])=>i<count)}
        const usable=m.heads.slice(count)
        const base={points:usable.map(h=>({p:h.p,role:h.role,bend:h.bend,start:h.originalStart??h.start,arc:h.originalArc??h.arc})),bad:m.bad,links:m.links.filter(([i])=>i>=count).map(e=>e.map(i=>i-count)),style:m.style}
        const adapt=limits=>{
          let result=nozzles(base,'adaptive',blocked,14.3,limits)
          if(count)result=join(bank,result)
          consider(result)
        }
        const from=usable.map(h=>h.incoming.filter(j=>j>=count).map(j=>j-count))
        const limits=usable.map(h=>sectorDepth(h,p))
        for(const k of [0.005,0.02,0.045,0.08]){
          const throws=limits.map(f=>f(k))
          const hasWater=usable.map(h=>h.incoming.some(j=>j<count))
          for(let i=0;i<usable.length;i++)for(const j of from[i])
            if(dist(usable[i].p,usable[j].p)<=throws[j]+E)hasWater[i]=true
          const restored=throws.slice()
          for(let i=0;i<usable.length;i++){
            if(hasWater[i])continue
            let best=-1,cost=Infinity
            for(const j of from[i]){
              const h=usable[j],d=dist(usable[i].p,h.p)
              const extra=(d**2-restored[j]**2)*h.arc
              if(extra<cost){cost=extra;best=j}
            }
            if(best>=0)restored[best]=Math.max(restored[best],dist(usable[i].p,usable[best].p))
          }
          if(restored.some((d,i)=>d>throws[i]+E))adapt(restored)
          adapt(throws)
        }
        if(layouts.size>=10)break
      }
    }
    // Trim individual sectors after restoring a bend. Keep long throws
    // from the bend to the next corner, and never remove the last incoming
    // stream at another head. Every trial goes through the catalogue and
    // exclusion checks. Compare the actual union, including overlapping spill.
    if(!convex){
      const trials=variants.filter(v=>v.m.heads.length<=28&&!v.m.bad&&!v.m.flags.length&&
        v.pre.coverage>=95&&v.off>.05*v.pre.area&&!v.m.heads.some(h=>h.box)&&
        v.m.heads.some(h=>h.bend||h.originalArc>270&&h.originalArc<=bendLimit))
        .sort((a,b)=>a.cost-b.cost)
      const layouts=new Set()
      for(const {m,cost} of trials){
        const key=m.heads.map(h=>h.p.map(v=>v.toFixed(2)).join(',')).join('/')
        if(layouts.has(key))continue
        layouts.add(key)
        let current=m,value=cost
        for(let i=0;i<m.heads.length;i++){
          const h=m.heads[i]
          if(h.bend)continue
          const depth=sectorDepth(h,p)
          const options=[depth(.015),depth(.055),...h.neighbours.map(j=>dist(h.p,m.heads[j].p))]
          const tried=new Set()
          for(const aim of options){
            if(aim>=h.r-.001)continue
            const pos={p:h.p,role:h.role,start:h.originalStart??h.start,arc:h.originalArc??h.arc}
            const g=fit(pos,h.need,h.series==='Rotor'?'Rotor':'auto',blocked,14.3,aim)
            if(!g||g.r>=h.r-E||g.arc!==h.arc||tried.has(g.r))continue
            tried.add(g.r)
            g.originalArc=pos.arc;g.originalStart=pos.start
            const trial={...m,heads:current.heads.map((v,j)=>j===i?g:{...v})}
            Object.assign(trial,auditLinks(trial))
            if(trial.missing>m.missing||trial.near>m.near||trial.neither>m.neither)continue
            const report=sample(p,voids,trial.heads,false)
            const score=rating(trial,report)
            if(report.coverage>=95&&score<value-E){value=score;current=trial}
          }
        }
        if(current!==m)consider(current)
        if(layouts.size>=2)break
      }
    }
    // Final decisions near the tolerance boundary use the same fine grid
    // as the displayed figures. Keep a separate low-spill shortlist.
    if(variants.length){
      const sorted=variants.sort((a,b)=>a.cost-b.cost)
      const shortlist=new Set(sorted.slice(0,7))
      sorted.filter(v=>v.pre.coverage>=94&&v.off<=.065*v.pre.area).slice(0,4).forEach(v=>shortlist.add(v))
      const lowest=[...sorted].filter(v=>v.pre.coverage>=95&&!v.m.bad).sort((a,b)=>a.off-b.off)
      lowest.slice(0,3).forEach(v=>shortlist.add(v))
      function refine(v){
        if(v.fine)return
        v.fine=sample(p,voids,v.m.heads,true)
        v.final=rating(v.m,v.fine)
        v.pass=within(v.fine)&&!v.m.bad&&!v.m.flags.length&&!v.m.unpaired&&!v.m.missing&&v.fine.peak<10
      }
      shortlist.forEach(refine)
      // Prefer a compliant layout without accepting unlimited extra heads
      // to gain the last percentage point on a difficult boundary.
      // Fewer than two neighbours at an edge or three inside still
      // incurs a penalty. Allow partial credit for meeting the area goal.
      const merit=v=>v.final-(v.pass?Math.max(9,v.final*.30):
        within(v.fine)&&!v.m.bad&&!v.m.flags.length&&!v.m.missing&&v.fine.peak<10?5:0)
      const ranked=[...shortlist].sort((u,v)=>merit(u)-merit(v)||u.final-v.final)
      const first=ranked[0]
      best=first.m
      if(opt.lessSpill){
        const eligible=lowest.filter(v=>v.m.heads.length<=Math.ceil(best.heads.length*1.35)&&
          v.m.near<=best.near&&v.m.missing<=best.missing&&v.m.bad<=best.bad&&v.m.flags.length<=best.flags.length&&
          v.m.unpaired<=best.unpaired&&v.m.broken.length<=best.broken.length&&v.m.neither<=best.neither&&v.m.largeGaps<=best.largeGaps&&v.m.deficit<=best.deficit+.05*best.broken.length+E)
        eligible.slice(0,7).forEach(refine)
        const choices=eligible.filter(v=>v.fine&&v.fine.spill<first.fine.spill-E&&v.fine.dry<=first.fine.dry+E&&
          v.fine.hot<=first.fine.hot+E&&(!first.pass||v.pass))
        choices.sort((a,b)=>a.fine.spill-b.fine.spill||a.final-b.final)
        if(choices.length)best=choices[0].m
      }
    }
    if(!best)best={heads:[],links:[],broken:[],near:0,unpaired:0,missing:0,bad:1,flags:[],style:'Без расстановки'}
    const report=sample(p,voids,best.heads,true)
    const warnings=new Set(best.flags)
    if(!best.heads.length)warnings.add('Нет подходящей расстановки. Проверьте масштаб и границы.')
    if(best.bad)warnings.add('Для части позиций нет подходящих сопел с учётом ограничений.')
    if(best.missing)warnings.add('Без входящего полива — '+best.missing+'.')
    if(best.largeGaps)warnings.add('Нажмите на номер и проверьте соседей. У '+best.largeGaps+' пар недолёт превышает 5% расстояния или сосед вне сектора.')
    if(best.near)warnings.add('Проверьте слишком близкие пары — '+best.near+'.')
    if(best.unpaired)warnings.add('Недостаточно соседей у '+best.unpaired+' позиций.')
    report.within=within(report)
    if(report.area&&report.coverage<95-E)warnings.add('Без полива осталось больше 5% площади газона.')
    if(report.spill>report.area*.05+E&&report.area>.05)warnings.add('За границей поливается больше 5% площади газона. Проверьте контур и защищённые места.')
    if(report.hot>0)warnings.add('На части газона перекрываются 8 и более секторов. Проверьте расстояния.')
    if(!convex&&best.style!=='Сетка по контуру')warnings.add('Сложный контур. Проверьте поперечный шаг и сектор каждого угла.')
    if(report.area<.05)warnings.add('Газон исключён полностью или слишком мал.')
    if(best.heads.some(h=>blocked.some(v=>intersects(h,v))))throw Error('Есть пересечение с защищённой областью.')
    const world=h=>({...h,p:toWorld(h.p),start:mod(h.start+a),box:h.box?.map(toWorld),
      closest:best.heads.reduce((v,g)=>g===h?v:Math.min(v,dist(h.p,g.p)),Infinity)})
    return {...best,...report,dots:report.dots.map(toWorld),heads:best.heads.map(world),warnings:[...warnings]}
  }
  function zones(heads,flow){
    const items=[],unassigned=[]
    if(!(flow>0))return {items,unassigned}
    heads.forEach((h,i)=>{
      if(h.flow>flow+E){unassigned.push(i);return}
      const family=h.series+' '+h.bar
      let zone=items.find(z=>z.family===family&&z.flow+h.flow<=flow+E)
      if(!zone){zone={family,flow:0,ids:[]};items.push(zone)}
      zone.ids.push(i);zone.flow=Math.round((zone.flow+h.flow)*100)/100
    })
    return {items,unassigned}
  }
  return {design,zones,auditLinks,sample,within}
})()
if(typeof module!=='undefined')module.exports=Irrigation
