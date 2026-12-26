const Irrigation=(()=>{
  const G=typeof require==='function'?require('./geometry.js'):Geo
  const C=typeof require==='function'?require('./catalog.js'):Catalog
  const Parts=typeof require==='function'?require('./parts.js'):LawnParts
  const Round=typeof require==='function'?require('./round.js'):RoundLawn
  const Adaptive=typeof require==='function'?require('./reach.js'):AdaptiveLawn
  const O=typeof require==='function'?require('./overrun.js'):Overrun
  const Grid=typeof require==='function'?require('./grid.js'):SprayGrid
  const Accurate=typeof require==='function'?require('./area.js'):SprayArea
  const Tune=typeof require==='function'?require('./tune.js'):TuneSpray
  const Centres=typeof require==='function'?require('./centres.js'):CircleReach
  const Rows=typeof require==='function'?require('./rows.js'):EdgeRows
  const Taper=typeof require==='function'?require('./taper.js'):TaperRows
  const Repair=typeof require==='function'?require('./recovery.js'):CoverageRepair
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
    const list=C.options(arc,family)
    if(presets.size>512)presets.clear()
    presets.set(key,list)
    return list
  }
  // Accept up to 5° of tracing error at a re-entrant corner. This is
  // a layout tolerance. The actual MP sector is still limited to 270°.
  const bendLimit=275
  function fit(pos,need,series,blocked,softLimit,aim=need){
    const rotor=series==='Rotor',spray=series==='Static',short=series==='ShortMP'
    let arc=pos.arc
    // An almost square corner gets a standard arc. The extra sliver is
    // included in spill. A protected edge may require turning it to one side.
    if(short){series='MP';arc=Math.max(90,arc)}
    else if(series==='corner')series='MP'
    else if(rotor)arc=Math.max(40,arc)
    else if(!spray){
      if(arc<90&&(arc>=87||arc>=80&&aim>4.3||arc<45))arc=90
      else if(arc>270&&arc<360)arc=arc<=300+E?270:360
    }
    // Keep one ray on the boundary when reducing the arc. Do not
    // count a neighbour outside the fitted sector as reached.
    const shift=arc-pos.arc,center=mod(pos.start-Math.max(0,shift)/2)
    let best=null,bestScore=Infinity,chosenStart=center,chosenRadius=0
    // Build the catalogue object once per winning setting. A temporary
    // footprint is only needed when testing a protected area.
    const probe=blocked.length?{p:pos.p,start:center,arc,r:0}:null
    for(const item of choices(arc,series)){
      if(short&&item.name!=='MP-1000'||item.name==='MP-CORNER'&&arc>=90)continue
      const max=Math.min(item.nominal,softLimit)
      if(max<item.min-E)continue
      const r=Math.min(max,Math.ceil((Math.max(item.min,aim)-E)*100)/100)
      if(probe){
        const h=probe
        h.start=center;h.r=r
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
      const radius=probe?probe.r:r
      let score=1000*Math.max(0,aim-radius)+Math.max(0,radius-aim)
      if(rotor){
        // Compare flow per sector as well as screw travel. Prefer matched
        // inserts near their design throw and avoid strong stream breakup.
        const fraction=1-radius/item.nominal
        const target=Math.max(.5,radius*radius*arc/360*.25)
        score+=fraction*2+Math.abs(Math.log(item.flow/target))*.6
      }else{
        score+=item.nominal*.004+(item.bar===3?.055:0)
      }
      if(score<bestScore){
        bestScore=score;best=item;chosenStart=probe?probe.start:center;chosenRadius=radius
      }
    }
    return best&&{...pos,...best,r:chosenRadius,start:chosenStart,arc,need,originalArc:pos.arc,originalStart:pos.start}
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
      let best=fit(pos,need,series,blocked,softLimit,aim)
      if(!best&&blocked.length&&pos.arc>=87&&pos.arc<90&&series==='MP'){
        best=fit(pos,need,'corner',blocked,softLimit,aim)
      }
      if(!best){bad++;continue}
      if(series!=='Static'&&(pos.arc<(series==='Rotor'?40:45)||best.arc-pos.arc>12))flags.push('Угол выходит за диапазон выбранного сопла.')
      if(best.arc===270&&pos.arc>bendLimit+E)flags.push('Угол выемки больше 275°. Проверьте непокрытый сектор у границы.')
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
  function banks(p,blocked,consider,original=p,series='MP'){
    const [a,b,c,d]=p,left=dist(a,d),right=dist(b,c)
    const length=Math.max(dist(a,b),dist(c,d)),width=Math.max(left,right)
    if(width<(series==='Static'?.8:2)||length>120||Math.min(left,right)<.65)return
    const taper=(left-right)/(left+right)
    const skew=Math.abs(taper)>.05
    const cols=Math.max(1,Math.round(2*length/(left+right)))
    const start=Math.max(2,Math.ceil(length/14.3),cols-1)
    const end=Math.min(30,cols+2)
    if(start>end)return
    // Equal depth is covered by the ordinary grid. Add one direction
    // with reduced throw when edge spacing is a poor fit for the depth.
    const biases=skew?[0,.125*taper,.25*taper,.5*taper,.75*taper,taper,1.5*taper]:[0]
    for(let nx=start;nx<=end;nx++){
      if(!skew&&Math.abs(length/nx-width)<.03)continue
      const patterns=biases.map(bias=>{
        const k=Math.max(-.8,Math.min(.8,bias))
        return Array.from({length:nx+1},(_,i)=>i/nx+k*i/nx*(1-i/nx))
      })
      // Set the last span to one short nozzle throw. Distribute the
      // remaining stations evenly so the broad end can use longer throws.
      if(skew&&series==='MP'&&nx>=3&&Math.min(left,right)<4.3&&length/nx>4.3){
        for(const end of [4.1,4.3]){
          const t=end/length
          const steps=Array.from({length:nx},(_,i)=>(1-t)*i/(nx-1)).concat(1)
          patterns.push(taper>0?steps:steps.reverse().map(v=>1-v))
        }
      }
      for(const steps of patterns){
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
        for(const slack of [1.025,1.05,1.075,1.1]){
          const tuned=limits.slice()
          for(const [i,j] of m.links){
            const d=dist(m.points[i].p,m.points[j].p)
            if(d<=limits[i]*slack)tuned[i]=Math.max(tuned[i],d)
            if(d<=limits[j]*slack)tuned[j]=Math.max(tuned[j],d)
          }
          consider(nozzles(m,series,blocked,series==='Static'?3.7:10.7,tuned))
        }
        // A small shift in station spacing may make a cross-lawn link
        // possible from one bank without increasing both radii.
        if(skew&&series==='MP'){
          for(const side of [0,1]){
            const aimed=limits.slice()
            for(let j=0;j<=nx;j++){
              const k=j+side*(nx+1)
              aimed[k]=Math.max(aimed[k],dist(m.points[j].p,m.points[j+nx+1].p))
            }
            for(const [i,j] of m.links){
              if(i-j!==1)continue
              const d=dist(m.points[i].p,m.points[j].p)
              const k=j===0||j===nx+1?i:i===nx||i===2*nx+1?j:aimed[j]>aimed[i]?j:i
              if(d<=aimed[k]*1.25||d>Math.max(aimed[i],aimed[j]))aimed[k]=Math.max(aimed[k],d)
              if(d<=aimed[i]*1.08)aimed[i]=Math.max(aimed[i],d)
            }
            consider(nozzles(m,series,blocked,10.7,aimed))
          }
        }
        for(const margin of [1,1.055]){
          consider(nozzles(m,series,blocked,series==='Static'?3.7:10.7,limits.map(v=>v*margin)))
        }
      }
    }
  }
  // Corner handedness is defined looking into the watered strip.
  // For a shortened MP strip scale both footprint dimensions together.
  // Keep the full supply flow as a conservative figure.
  function stripHead(series,slot,p,bearing,side,factor=1){
    const h=C.stripModel(series,slot)
    const r=h.r*factor,width=h.width*factor,length=h.length*factor
    const start=mod(bearing+side*90),left=slot==='SS-530'?-r:0
    const box=[[left,0],[r,0],[r,width*side],[left,width*side]].map(q=>add(p,rot(q,bearing*rad)))
    return {...h,box,p,start,r,width,length,factor}
  }
  function strip(p,blocked,maxWidth=2.5,template=false){
    if(p.length!==4||Math.abs(p[2][0]-p[1][0])>.025||Math.abs(p[3][0])>.025||Math.abs(p[2][1]-p[3][1])>.025)return null
    const length=p[1][0],width=(p[2][1]+p[3][1])/2
    const row=C.strips.find(x=>x.series==='MP')
    if(length<row.l*.75-E||width>=maxWidth-E||length/width<1.75)return null
    const factor=template?1:Math.max(.75,Math.min(1,length/row.l,width/row.w))
    const n=ceil(length/(row.l*factor))
    const both=!template&&width>row.w*factor+E
    if((n+1)*(both?2:1)>cap)return null
    const heads=[],links=[]
    for(const edge of both?[1,-1]:[0]){
      for(let i=0;i<=n;i++){
        const side=edge||(i%2?1:-1),dir=i===n?-1:1
        const slot=i&&i<n?'SS-530':dir*side<0?'LCS-515':'RCS-515'
        let x=length*i/n
        const span=row.l*factor
        if(n>2&&i===1)x=Math.min(span,length/2-.2)
        if(n>2&&i===n-1)x=length-Math.min(span,length/2-.2)
        // On two runs, the centre strip can stop exactly at the end.
        const scale=both&&i>0&&i<n?Math.max(.75,Math.min(factor,x/row.l,(length-x)/row.l)):factor
        const h=stripHead('MP',slot,[x,side>0?0:width],dir<0?180:0,dir*side,scale)
        if(blocked.some(q=>intersects(h,q)))return null
        if(i)links.push([heads.length-1,heads.length])
        h.bank=both
        heads.push(h)
      }
    }
    return {heads,links,bad:0,style:both?'Две полосы вдоль краёв':'Полоса',flags:[]}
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
          if(u.box)return Math.min(1,...u.box.map((q,k)=>G.dseg(v.p,q,next(u.box,k))/Math.max(d,E)))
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
  function sample(p,voids,heads,fine,measureEdge=false,raster=null){
    let [l,t,r,b]=bounds(p),span=Math.max(r-l,b-t)
    const margin=Math.max(raster?.extent||0,...heads.map(h=>h.box?Math.hypot(h.r,h.width):h.r))
    const step=Math.max(Math.min(fine?.047:.16,span/(fine?150:42)),(span+2*margin)/(fine?500:147))
    const edge=Math.ceil(margin/step)+1
    const nx=Math.ceil((r-l)/step)+2*edge,ny=Math.ceil((b-t)/step)+2*edge
    const x0=l+step*(.5-edge),y0=t+step*(.5-edge),a=step*step
    const wet=new Uint16Array(nx*ny),mask=new Uint8Array(nx*ny),full=new Uint8Array(nx*ny)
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
    const map={nx,ny,x0,y0,step,wet,full,mask}
    function run(row,lo,hi,round=false){
      if(lo>hi)return
      if(round)full.fill(1,row+lo,row+hi+1)
      for(let i=row+lo;i<=row+hi;i++)wet[i]++
    }
    for(const h of heads)Grid.intervals(map,h,run)
    if(raster)Object.assign(raster,map)
    let total=0,dry=0,double=0,off=0,dots=[],peak=0,hot=0,singleFull=0,preferred=0
    // A concave pocket can be entirely inside a footprint. Include the
    // wet exterior cells as well as the edges of the sectors and strips.
    const marginReport=measureEdge?O.measure(p,heads):null
    const nearest=measureEdge?O.meter(p):null
    for(let i=0;i<mask.length;i++){
      if(mask[i]){
        total++
        if(!wet[i]){
          dry++
          if(fine&&dots.length<2000)dots.push([x0+i%nx*step,y0+Math.floor(i/nx)*step])
        }
        if(wet[i]>=2)double++
        if(wet[i]===1&&full[i])singleFull++
        if(wet[i]===2||wet[i]===3)preferred++
        if(wet[i]>peak)peak=wet[i]
        if(wet[i]>=8)hot++
      }else if(wet[i]){
        off++
        if(measureEdge){
          const x=x0+i%nx*step,y=y0+Math.floor(i/nx)*step
          if(voids.length&&inside([x,y],p))continue
          const d=nearest(x,y)
          if(d>.50||d>marginReport.peak+E){
            for(let id=0;id<heads.length;id++){
              if(d<=marginReport.perHead[id]+E||!sector(heads[id],[x,y]))continue
              marginReport.perHead[id]=d
              if(d>marginReport.peak+E){
                marginReport.peak=d
                const point={id}
                nearest(x,y,point)
                marginReport.point=point
              }
            }
          }
        }
      }
    }
    return {total,area:voids.length?total*a:Math.abs(area(p)),dry:dry*a,spill:off*a,marginReport,
      single:total?100*(total-dry-double)/total:0,singleFull:total?100*singleFull/total:0,
      preferred:total?100*preferred/total:0,excess:total?100*(double-preferred)/total:0,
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
  function limb(p,blocked,alignBanks=false){
    for(let i=0;i<p.length;i++){
      const left=p[i],right=next(p,i),w=dist(left,right)
      if(w<1.08||w>2.2+E)continue
      // A few centimetres of error on a short cap can rotate its
      // normal several metres across a long arm. Prefer the normal,
      // but also try the continuous bank as a guide, keeping both edges.
      const prev=p[(i+p.length-1)%p.length],after=p[(i+2)%p.length]
      const a=alignBanks?(dist(left,prev)>dist(right,after)?angle(left,prev):angle(right,after))-90:angle(left,right)
      const project=q=>rot(sub(q,left),-a*rad)
      const flat=p.map(project),end=flat[(i+2)%p.length],begin=flat[(i+p.length-1)%p.length],cap=flat[(i+1)%p.length]
      if(Math.abs(cap[1])>.22||cap[0]<.95*w||Math.abs(begin[0])>.55||Math.abs(end[0]-cap[0])>.55)continue
      let depth=Math.min(begin[1],end[1])
      if(depth<5)continue
      const leftAt=x=>lerp(left,prev,x/begin[1])
      const rightAt=x=>lerp(right,after,x/end[1])
      let first=2,last=p.length,from=null
      const width=Math.max(w,dist(leftAt(depth),rightAt(depth)))
      if(width<=1.5+E&&p.length>=7){
        const shortLeft=begin[1]<end[1]
        const step=flat[(i+(shortLeft?p.length-2:3))%p.length],far=flat[(i+(shortLeft?p.length-3:4))%p.length]
        const x=shortLeft?0:w
        const along=shortLeft?end[1]:begin[1]
        if(Math.abs(step[1]-depth)<(alignBanks?.22:.1)&&far[1]>depth+2&&far[1]<along-E&&
           Math.abs(far[0]-step[0])<.15&&Math.abs(step[0]-x)<.6&&Math.abs(far[0]-x)+w<=2+E){
          depth=far[1];from=!shortLeft
          if(shortLeft)last-=3;else first+=3
        }
      }
      if(width>2.2+E)continue
      const length=depth-.7,head=strip([[0,0],[length,0],[length,width],[0,width]],[],2.21,true)
      if(!head)continue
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
          const slot=j?'SS-530':onLeft?'LCS-515':'RCS-515'
          head.heads.push({...stripHead('MP',slot,q,along,onLeft?-1:1),bank:true})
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
  function stripBanks(q,blocked,family){
    const sets=[]
    for(let k=0;k<4;k++){
      const a=q[k],b=next(q,k),c=q[(k+2)%4],d=q[(k+3)%4],len=dist(a,b)
      const bearing=angle(a,b),u=mul(sub(b,a),1/len)
      const depth=v=>u[0]*(v[1]-a[1])-u[1]*(v[0]-a[0])
      const width=Math.max(depth(c),depth(d))
      const min=Math.min(depth(c),depth(d))
      // A connector may be nearly twice the strip width. Irrigate along
      // both banks and audit the actual shortfalls between opposite ends.
      if(min>1.45&&min<2.5-E&&width<=2.65&&len>=3.375&&len<=6.75&&dist(c,d)>=3.375&&dist(c,d)<=6.75){
        const heads=[],links=[]
        for(const [v,w] of [[a,b],[c,d]]){
          const bearing=angle(v,w),scale=family==='MP'?Math.min(1,dist(v,w)/4.5):1
          const first=stripHead(family,'RCS-515',v,bearing,1,scale)
          const last=stripHead(family,'LCS-515',w,bearing+180,-1,scale)
          links.push([heads.length,heads.length+1])
          heads.push({...first,bank:true},{...last,bank:true})
        }
        if(heads.every(h=>!blocked.some(v=>intersects(h,v))))sets.push({heads,links,style:'Полосы по краям',bad:0,flags:[],partial:true})
      }
      // A wider rectangular wing can keep MP1000 on the two far
      // corners. Along its sides, test strips facing the short end.
      // A centre strip may extend over the seam into another lawn panel.
      if(family==='MP'&&min>=2.5-E&&width<=3+E&&len>=4.5&&len<=7.5&&
         Math.abs(dist(a,b)-dist(c,d))<.02&&Math.abs(dist(a,d)-width)<.02){
        const pair=[a,d].map((v,j)=>fit({p:v,start:mod(bearing-(j?90:0)),arc:90,role:'Угол'},4.5,'ShortMP',blocked,4.3,width))
        if(pair.every(Boolean))for(const center of [0,1]){
          const heads=pair.map(h=>({...h}))
          for(const [j,v] of [a,d].entries()){
            const mid=j===center
            // Place the side strip where the corner can irrigate it.
            // Size its footprint for the width left by the opposite strip.
            const scale=mid?Math.min(1,Math.max(.75,(width-1.5)/1.5)):1
            heads[j].need=mid?heads[j].r:len
            const q=add(v,mul(u,heads[j].need))
            const slot=mid?'SS-530':j?'RCS-515':'LCS-515'
            heads.push({...stripHead('MP',slot,q,bearing+180,j?1:-1,scale),bank:true})
          }
          if(heads.every(h=>!blocked.some(v=>intersects(h,v))))sets.push({heads,links:[[0,1],[0,2],[1,3]],style:'Полосы и углы',bad:0,flags:[],partial:true,bridge:true})
        }
      }
      if(width>1.5+E||len<2.7||len<2*width||min<.35)continue
      for(const row of C.strips.filter(s=>s.series===family)){
        if(row.w+E<width)continue
        const n=ceil(len/row.l)
        if(n>36)continue
        const heads=[],links=[]
        for(let j=0;j<=n;j++){
          const slot=j===0?'RCS-515':j===n?'LCS-515':'SS-530'
          const scale=family==='MP'&&n===1?Math.min(1,Math.max(.75,width/row.w,len/row.l)):1
          const h=stripHead(family,slot,lerp(a,b,j/n),bearing+(j===n?180:0),j===n?-1:1,scale)
          heads.push({...h,bank:true})
          if(j)links.push([j-1,j])
        }
        if(heads.every(h=>!blocked.some(v=>intersects(h,v))))sets.push({heads,links,style:'Полоса',bad:0,flags:[]})
      }
    }
    return sets
  }

  function partOptions(q,blocked,family){
    const choices=[],seen=new Set(),grids=new Set()
    const width=Math.max(dist(q[0],q[1]),dist(q[2],q[3]))
    const height=Math.max(dist(q[1],q[2]),dist(q[3],q[0]))
    function save(m){
      if(!m||m.bad||m.flags.length||!m.heads.length)return
      const sig=m.heads.map(h=>[...h.p,h.r,h.start,h.arc,h.bar,h.sku].join(',')).join('/')
      if(seen.has(sig))return
      seen.add(sig)
      const audit=auditLinks(m)
      if(audit.missing||audit.unpaired||audit.near||m.broken.length&&!m.partial)return
      const s=sample(q,[],m.heads,false)
      if(s.coverage<95)return
      const regimes=new Set(m.heads.map(h=>h.series+h.bar))
      const rank=m.heads.length+25*s.spill/Math.max(s.area,4)+.4*(regimes.size-1)+audit.deficit+m.broken.length*.25
      choices.push({m,rank})
    }
    for(const m of stripBanks(q,blocked,family))save(m)
    const smallest=(ceil(width/10.7)+1)*(ceil(height/10.7)+1)
    for(const target of family==='Static'?[3.7,3,2.4,1.8,1.2]:[10.7,9.1,6.7,6.1,5.8,4.5,4.1,3.1,3,2.6,2.25,2.05]){
      const nx=ceil(width/target),ny=ceil(height/target),id=nx+'x'+ny
      if(grids.has(id)||(nx+1)*(ny+1)>Math.min(100,4*smallest))continue
      grids.add(id)
      const m=quad(q,target)
      if(!m)continue
      save(nozzles(m,family,blocked,10.7))
      if(family==='Static'||Math.min(width,height)>4.3&&Math.max(width,height)<1.15*Math.min(width,height)){
        const tuned=nozzles(m,family,blocked,family==='Static'?3.7:10.7,edgeDistances(m,q))
        save({...tuned,partial:true})
      }
    }
    choices.sort((a,b)=>a.rank-b.rank)
    const selected=[],layouts=new Set()
    for(const opt of choices){
      const h=opt.m.heads[0]
      const key=opt.m.bridge?'bridge'+h.start+opt.m.heads[2].sku:h.box?'bank'+h.start+':'+opt.m.heads.length:'grid'+opt.m.heads.length+!!opt.m.partial
      if(layouts.has(key))continue
      layouts.add(key)
      selected.push(opt)
      if(selected.length>=7)break
    }
    return selected
  }
  // If two panels share a corner, a single real nozzle must cover the
  // union of the two cones and reach the original neighbours on both sides.
  function mergeCorner(a,b,blocked){
    if(a.box||b.box||a.series!==b.series)return null
    const ab=mod(b.start-a.start),ba=mod(a.start-b.start)
    const x=Math.max(a.arc,ab+b.arc),y=Math.max(b.arc,ba+a.arc)
    let arc=Math.min(x,y,360)
    if(Math.abs(arc-Math.round(arc))<1e-6)arc=Math.round(arc)
    const pos={p:a.p,start:x<=y?a.start:b.start,arc,role:arc>185?'Выемка':'Край'}
    const h=fit(pos,Math.max(a.need,b.need),a.series,blocked,10.7)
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
  function multipart(p,blocked,consider,family='MP'){
    const cache=new Map(),layouts=Parts.partitions(p)
    for(const parts of layouts){
      let beam=[{m:{heads:[],links:[]},rank:0}]
      for(const q of parts){
        const key=Parts.key(q)
        if(!cache.has(key))cache.set(key,partOptions(q,blocked,family))
        const pairs=[]
        for(const a of beam)for(const b of cache.get(key)){
          const m=combine(a.m,b.m,blocked)
          if(m&&m.heads.length<=cap)pairs.push({m,rank:a.rank+b.rank})
        }
        beam=pairs.sort((a,b)=>a.rank-b.rank).slice(0,10)
        if(!beam.length)break
      }
      for(const {m} of beam){
        // Link audits belong to the final variant, never mutate a cached panel.
        const copy={...m,heads:m.heads.map(h=>({...h})),parts:parts.length}
        if(copy.heads.some(h=>!contains(h.p,p)))continue
        const a=auditLinks(copy)
        if(a.near||a.missing||a.unpaired)continue
        consider(copy)
      }
    }
  }
  // Inside coverage is capped at 100%. Dry and outside areas have
  // independent budgets, so wetting a path can never compensate a hole.
  function within(s){
    return s.area>0&&s.coverage>=95-E&&s.dry<=s.area*.05+E&&s.spill<=s.area*(s.spillLimit??5)/100+E
  }
  function rating(m,s){
    const area=Math.max(s.area,.01),n=m.heads.length
    const off=100*s.spill/area,dry=100-s.coverage
    const regimes=new Set(m.heads.map(h=>h.series+' '+h.bar)).size
    // Prefer two or three covering sectors. A lone full circle receives
    // an additional penalty. Counts alone are not precipitation rates.
    const crowding=100*s.hot/area*3+Math.max(0,s.peak-7)*1.8
    return n*1.65+5*m.near+4*m.unpaired+3.6*m.missing+30*m.bad+6*m.flags.length+
      m.neither*2.2+m.broken.length*.25+2.8*m.deficit+5*m.gapPenalty+.28*m.largeGaps+
      .34*dry+5*Math.max(0,dry-5)+.53*off+.11*Math.max(0,off-5)+Math.min(9,Math.max(0,off-5)*1.5)+crowding+
      .42*Math.max(0,regimes-1)+.09*new Set(m.heads.map(h=>h.name)).size+
      (m.wings?.54:.17)*s.single+.14*s.singleFull+.025*s.excess+
      .75*m.heads.filter(h=>h.box&&!h.incoming.length).length
  }
  // Identify a short end joining two long edges. Adjacent clicks along a
  // curved side, small steps, and the back of a notch are not a terminal pair.
  function shortEnds(p){
    const ends=[]
    for(let i=0;i<p.length;i++){
      const a=p[i],b=next(p,i),w=dist(a,b)
      if(w<.65||w>3+E)continue
      const before=p[(i+p.length-1)%p.length],after=p[(i+2)%p.length]
      const inward=angle(a,b)+90
      const directions=[angle(a,before),angle(b,after)]
      if(directions.some(x=>Math.abs(mod(x-inward+180)-180)>(w<2-E?52:38)))continue
      const sides=[before,after].map((q,k)=>rot(sub(q,k?b:a),-inward*rad)[0])
      if(Math.min(...sides)<1.05||Math.max(...sides)<2.65)continue
      ends.push({i,a,b,w,directions,depth:Math.min(...sides)})
    }
    return ends
  }
  // Terminate a short protrusion with a pair of corner strips. Cover
  // its wider continuation independently, then measure the uncut polygon.
  function shortWing(p,end,blocked,consider){
    const {i,a,b,w,directions,depth}=end
    if(w>=2-E||depth<1.5||depth>5||p.length<5)return
    const ring=p.slice(i).concat(p.slice(0,i))
    const heads=[stripHead('MP','LCS-515',a,directions[0],-1),stripHead('MP','RCS-515',b,directions[1],1)]
    if(heads.some(h=>blocked.some(v=>intersects(h,v))))return
    const band={heads:heads.map(h=>({...h,bank:true,tip:true})),links:[[0,1]]}
    const d=Math.min(dist(a,ring.at(-1)),dist(b,ring[2]),4.5)
    const cut=(q,v)=>lerp(q,v,d/dist(q,v))
    const rest=[cut(a,ring.at(-1)),cut(b,ring[2])]
    for(const q of ring.slice(2))if(!rest.some(v=>dist(q,v)<.25))rest.push(q)
    if(rest.length<4||G.validate(rest)||area(rest)<6)return
    const simple=simplify(rest,.85)
    if(simple.length!==4||simple.some((q,j)=>mod(angle(q,simple[(j+3)%4])-angle(q,next(simple,j)))>=170))return
    const f=G.frame(simple),q=f.poly.map(f.toWorld)
    for(const step of [9.1,6.1,5.8,4.3,3.1]){
      const m=quad(q,step)
      if(!inLawn(m,p,[]))continue
      const save=limits=>{
        const grid=nozzles(m,'MP',blocked,10.7,limits)
        if(grid.bad)return
        const result=join(band,grid)
        if(!result)return
        // Link each end along its own edge, including a possible shortfall.
        for(let j=0;j<2;j++){
          const h=heads[j],q=rest[j]
          const k=grid.heads.findIndex(g=>dist(g.p,q)<.01&&dist(g.p,h.p)>1)
          if(k>=0)result.links.push([j,k+2])
        }
        result.heads=result.heads.map(h=>({...h}))
        result.style='Полосовые сопла на узком торце'
        consider(result)
      }
      save(null)
      save(edgeDistances(m,q))
      const model=nozzles(m,'MP',blocked,10.7)
      if(!model.bad)save(model.heads.map(h=>sectorDepth(h,p)(.015)))
    }
  }
  function fitEnds(m,ends,blocked){
    if(m.bad||!m.heads.length||m.heads.some(h=>h.series!=='MP'))return null
    const heads=m.heads.map(h=>({...h})),links=m.links.slice()
    let changed=false
    for(const {a,b,w,directions} of ends){
      const ids=[a,b].map(v=>heads.findIndex(h=>dist(h.p,v)<.001))
      if(ids.some(i=>i<0||heads[i].box))continue
      const pair=ids.map((i,k)=>{
        const h=heads[i]
        if(w<2.5-E){
          return {...stripHead('MP',k?'RCS-515':'LCS-515',h.p,directions[k],k?1:-1),bank:true,tip:true}
        }
        const pos={p:h.p,role:h.role,bend:h.bend,start:h.originalStart??h.start,arc:h.originalArc??h.arc}
        const item=fit(pos,h.need,'ShortMP',blocked,4.3,Math.min(h.r,4.3))
        return item&&{...item,originalStart:pos.start,originalArc:pos.arc}
      })
      if(pair.some(h=>!h||blocked.some(q=>intersects(h,q))))continue
      ids.forEach((id,k)=>{heads[id]=pair[k]})
      if(!links.some(e=>ids.every(id=>e.includes(id))))links.push(ids)
      changed=true
    }
    if(!changed)return null
    return {...m,heads,links,style:heads.some(h=>h.tip)?'Полосовые сопла на узком торце':m.style}
  }
  // Static sprays are a separate fallback for a whole small lawn. Never
  // insert a spray into a normal MP layout just to shorten a single throw.
  function smallLayouts(p,voids,blocked,convex,axes,consider){
    const save=m=>{
      if(!m||!m.heads.length)return
      m.style=m.heads.some(h=>h.box)?'Статика с полосовыми соплами':'Статические сопла'
      consider(m)
    }
    if(convex)banks(p,blocked,save,p,'Static')
    const seen=new Set()
    for(const step of [3.7,3,2.4,2.1,1.8,1.5,1.2,.95]){
      const grids=convex?[quad(p,step)]:[...(axes?[orthogonal(p,voids,step)]:[]),irregular(p,voids,step)]
      for(const grid of grids){
        if(!grid||!grid.points.length||grid.points.length>60||!inLawn(grid,p,voids))continue
        const key=grid.points.map(h=>h.p.join(',')).join('/')+'#'+grid.links.join('/')
        if(seen.has(key))continue
        seen.add(key)
        const raw=nozzles(grid,'Static',blocked,3.7)
        save(raw)
        if(raw.bad||raw.heads.length!==grid.points.length)continue
        const depth=raw.heads.map(h=>sectorDepth(h,p))
        for(const excess of [.002,.01,.02,.025,.03,.035,.04])save(nozzles(grid,'Static',blocked,3.7,depth.map(f=>f(excess))))
      }
    }
    if(!convex&&!voids.length)multipart(p,blocked,save,'Static')
  }
  function minWidth(p){
    // Minimum caliper width. A rotated strip can have a very wide bounding box.
    let shortest=Infinity
    for(let i=0;i<p.length;i++){
      const u=sub(next(p,i),p[i]),len=Math.hypot(...u)
      const y=p.map(q=>(u[0]*q[1]-u[1]*q[0])/len)
      shortest=Math.min(shortest,Math.max(...y)-Math.min(...y))
    }
    return shortest
  }
  // A curved layout qualifies on its own merits. Never trade an uncovered
  // nozzle or a wet exclusion for a better match to the fitted ellipse.
  function roundLayout(p,shape,blocked,lessSpill,spillLimit){
    const pool=[]
    function cost(m,s){
      const spill=100*s.spill/s.area
      const flow=m.heads.reduce((v,h)=>v+h.flow,0)
      const regimes=new Set(m.heads.map(h=>h.bar)).size
      // A lone 360° spray at the rim is particularly weak. Spend some
      // of the ordinary spill allowance on sectors that meet it there.
      return (m.heads.length>9?.75*m.heads.length+.095*s.excess:0)+2*(100-s.coverage)+.45*spill+.3*Math.max(0,94-s.overlap)+(!shape.oval?.9*s.singleFull:0)+.24*Math.max(0,spill-5)+
        .1*flow+.8*(regimes-1)+.08*m.broken.length+.08*m.deficit
    }
    function review(m){
      Object.assign(m,auditLinks(m))
      if(m.near||m.bad||m.missing||m.unpaired)return
      // Exact head-to-head reach from the axial heads. The extra spill
      // allowance on an oval never relaxes the distance or angle checks.
      if(m.heads.some(h=>!h.incoming.length||h.arc<360&&!h.incoming.some(i=>m.heads[i].arc===360)))return
      if(m.heads.some(h=>h.arc===360&&h.neighbours.some(j=>!sector(h,m.heads[j].p))))return
      const s=sample(p,[],m.heads,false)
      if(s.coverage<94||s.spill>(spillLimit+1.5)*s.area/100||s.peak>=8)return
      pool.push({m,score:cost(m,s),off:s.spill})
    }
    Round.layouts(p,shape,blocked,fit,review)
    if(!shape.oval&&!pool.length&&shape.b>=5.89&&shape.a<=14.3)
      Round.rings(p,shape,blocked,fit,review)
    const best=[]
    const sorted=pool.sort((u,v)=>u.score-v.score)
    const top=new Set(sorted.slice(0,12))
    // The fewest dry cells can come from several excessive edge sprays.
    // Also inspect the best restrained footprints before discarding them.
    if(shape.oval)for(const v of [...pool].sort((a,b)=>a.off-b.off).slice(0,6))top.add(v)
    // Compare more than one count when the best area score is just
    // above the distance limit at four or more different sprinklers.
    for(const n of [12,15,19])for(const x of sorted.filter(v=>v.m.heads.length===n).slice(0,4))top.add(x)
    for(const {m} of top){
      const s=sample(p,[],m.heads,true)
      s.spillLimit=spillLimit
      // In a symmetric circle six similar rays hit the edge. A setting
      // over 50 cm at each of them cannot be reused in the economy mode.
      const excess=!O.budget(O.measure(p,m.heads)).allowed
      if(within(s)&&s.peak<8)best.push({m,s,score:cost(m,s)+(excess?20:0)})
    }
    if(!best.length)return null
    const first=best.sort((u,v)=>u.score-v.score)[0]
    if(!lessSpill)return first.m
    return best.filter(({s,m})=>s.dry<=first.s.dry+E&&s.spill<=first.s.spill+E&&
      m.broken.length<=first.m.broken.length&&m.neither<=first.m.neither&&
      m.largeGaps<=first.m.largeGaps&&m.deficit<=first.m.deficit+E)
      .sort((u,v)=>u.s.spill-v.s.spill)[0].m
  }
  // Geometry is identical in both modes. A saving is admissible only
  // after the actual footprints meet the per-lawn distance rule and
  // the coverage checks on the fine grid. No quota is shared by lawns.
  function economical(p,voids,blocked,base,first,seeds){
    const limit=base.heads.length
    const empty=m=>m.heads.filter(h=>!h.incoming.length).length
    const minCoverage=Math.max(95,Math.min(99.4,base.coverage-.35))
    const maxSingle=Math.max(4,Math.min(!base.marginAllowed&&base.spillLimit===12?10:voids.length?8.5:7,base.single+2))
    const eligible=(s,slack=0)=>s.coverage+slack>=minCoverage&&s.peak<8&&
      s.single<=maxSingle+slack&&s.singleFull<=Math.max(1.25,base.singleFull+.5)+slack
    const fits=O.budget(base.marginReport).allowed
    const options=[],seen=new Set()
    function add(m,pre,expand=true){
      if(!m||m.bad||!m.heads.length||m.flags.length||m.heads.length>limit||fits&&m.heads.length===limit)return
      const key=m.heads.map(h=>[h.p,h.sku,h.start,h.r,h.arc].join()).join('/')
      if(seen.has(key))return
      seen.add(key)
      if(!pre)pre=sample(p,voids,m.heads,false)
      if(!eligible(pre,1.5)||pre.spill>pre.area*.55)return
      if(m.heads.some(h=>!contains(h.p,p)||blocked.some(v=>intersects(h,v))))return
      const report=O.measure(p,m.heads),rule=O.budget(report)
      if(!rule.allowed){
        if(!expand||rule.ids.length>10||m.heads.some(h=>h.series==='Static'))return
        const ids=rule.ids.filter(i=>report.perHead[i]<=2).sort((i,j)=>report.perHead[j]-report.perHead[i])
        const keep=new Set(ids.slice(0,3))
        add(Adaptive.constrain(m,p,blocked,fit,.5,keep),null,false)
        if(m===first&&ids.length>3){
          // A shorter adjustment can cost an essential neighbour. Also
          // test keeping the three smallest protrusions unchanged.
          add(Adaptive.constrain(m,p,blocked,fit,.5,new Set(ids.slice(-3))),null,false)
        }
        return
      }
      const plan={...m,heads:m.heads.map(h=>({...h}))}
      Object.assign(plan,auditLinks(plan))
      if(plan.round&&plan.heads.some(h=>h.arc!==360&&!h.incoming.some(j=>plan.heads[j].arc===360)))return
      if(plan.near>base.near||plan.unpaired>base.unpaired||plan.missing>base.missing||empty(plan)>empty(base))return
      if(plan.links.length&&plan.broken.length===plan.links.length&&base.links.length>base.broken.length)return
      const rate=s=>6*(100-s.coverage)+.95*s.single+.65*s.singleFull+.09*s.excess+
        .38*100*s.spill/s.area+2.2*report.peak+.32*rule.ids.length+.66*plan.neither+.1*plan.broken.length
      options.push({plan,score:rate(pre),rate})
    }
    if(!fits){
      add(Adaptive.constrain(first,p,blocked,fit,.5))
      add(first)
    }
    for(const v of seeds)add(v.m,v.pre,v.expand)
    options.sort((a,b)=>a.plan.heads.length-b.plan.heads.length||a.score-b.score)
    let chosen=null,value=Infinity
    const maxGaps=Centres.count(base)
    let movedTrials=0
    for(const {plan,rate} of options.slice(0,20)){
      if(chosen&&plan.heads.length>chosen.heads.length)break
      const s=sample(p,voids,plan.heads,true,true)
      if(!eligible(s)||!O.budget(s.marginReport).allowed)continue
      let candidate=plan
      if(Centres.count(plan)>maxGaps){
        if(movedTrials++>=5)continue
        candidate=Centres.improve(p,voids,blocked,plan,s,base.spillLimit,true,fit,sample,auditLinks)
        if(Centres.count(candidate)>maxGaps)continue
      }
      const cost=rate(s)
      if(cost<value){chosen=candidate;value=cost}
    }
    return chosen||first
  }
  function design(poly,exclusions=[],opt={},reversePass=false,guide=0){
    for(const p of [poly,...exclusions.map(s=>s.poly)]){
      const error=G.validate(p)
      if(error)throw Error(error)
    }
    const frame=G.frame(poly,guide)
    if(!frame)return null
    const {poly:p,a,toLocal,toWorld}=frame
    const holes=exclusions.map(s=>{
      const ring=s.poly.map(toLocal)
      return {...s,poly:area(ring)<0?ring:ring.reverse()}
    })
    const voids=holes.map(s=>s.poly).filter(q=>G.overlap(q,p))
    const blocked=holes.filter(s=>s.type!=='path'||!opt.allowPaths).map(s=>s.poly)
    const [l,t,r,b]=bounds(p)
    const convex=!voids.length&&p.length===4&&p.every((q,i)=>mod(angle(q,p[(i+3)%4])-angle(q,next(p,i)))<175)
    const axes=[p,...voids].every(r=>r.every((q,i)=>Math.min(Math.abs(q[0]-next(r,i)[0]),Math.abs(q[1]-next(r,i)[1]))<1e-5))
    const shape=!voids.length&&!axes&&p.length>=8?Round.measure(p):null
    const spillLimit=shape?.oval?12:5
    const ends=shortEnds(p)
    let best=null,bestScore=Infinity
    const tested=new Set(),variants=[]
    const wantBudget=opt.both||opt.budget
    const seeds=[]
    function results(first,adaptive=false){
      const settle=m=>finish(m,p,voids,blocked,convex,a,toWorld,spillLimit)
      function simplify(m,stats,budget){
        return Centres.prune(m,stats,budget,auditLinks,function*(draft){
          const s=settle(draft)
          yield {m:draft,s}
          if(s.coverage<Math.max(95,stats.coverage-2)||s.single>12)return
          const v=Tune.improve(p,voids,blocked,draft,spillLimit,budget,fit,sample,auditLinks,s,true)
          if(v!==draft)yield {m:v,s:settle(v)}
        })
      }
      const baseline=settle(first)
      let tuned=opt.lessSpill&&!first.round?first:Tune.improve(p,voids,blocked,first,spillLimit,false,fit,sample,auditLinks,baseline)
      if(first.round&&opt.lessSpill){
        const lighter=roundLayout(p,shape,blocked,true,spillLimit)
        const a=tuned===first?baseline:sample(p,voids,tuned.heads,true)
        const b=sample(p,voids,lighter.heads,true)
        if(b.dry<=a.dry+E&&b.spill<a.spill-E&&lighter.broken.length<=tuned.broken.length)tuned=lighter
      }
      let regular=tuned===first?baseline:settle(tuned)
      if(!opt.lessSpill&&!regular.within){
        const trim=Tune.trim(p,voids,tuned,regular,spillLimit,auditLinks)
        if(trim!==tuned){tuned=trim;regular=settle(trim)}
      }
      if(!opt.lessSpill&&regular.within&&regular.coverage<99.25){
        const filled=Tune.fill(p,voids,blocked,tuned,regular,spillLimit,false,sample,auditLinks)
        if(filled!==tuned){tuned=filled;regular=settle(filled)}
      }
      const checkedForDry=tuned
      let reference=baseline
      const missing=m=>m.heads.filter(h=>!h.incoming.length).length
      // Only reopen a layout that still has a measurable problem. A
      // short connector with opposing strips can legitimately have no
      // return spray. Pinned tips and traced bends must stay in place.
      if(!opt.lessSpill&&!first.round&&regular.area>0&&
        (!regular.within||regular.bad||regular.circleGaps||regular.coverage<98.1||regular.single>7&&!regular.marginAllowed||regular.heads.some(h=>!h.box&&!h.incoming.length)||
          regular.heads.filter(h=>h.tip&&!h.incoming.length).length>=2)&&
        (!first.heads.some(h=>h.bend)||!first.heads.some(h=>h.role!=='Внутри'&&h.originalArc>=270-E)||regular.single>8||regular.bad)){
        const pinned=first.heads.filter(h=>h.tip)
        const rank=m=>14*(100-m.coverage)+1.4*m.single+1.6*m.singleFull+.13*m.excess+
          m.heads.length*2.35+26*missing(m)+1.5*m.unpaired+1.6*m.neither+.38*m.broken.length+
          13*Math.max(0,m.marginReport.peak-.48)+.45*100*m.spill/m.area+2*m.deficit
        const options=Repair.search(p,voids,blocked,first,baseline,variants,{fit,stripHead,sample,audit:auditLinks,limit:spillLimit})
        let recovery=null,score=Infinity,trims=0
        for(const m of options){
          if(pinned.some(h=>!m.heads.some(g=>g.sku===h.sku&&dist(g.p,h.p)<E)))continue
          const s=settle(m)
          let trial=(!s.within||missing(s)||s.single>4)&&s.spill<.095*s.area?
            Tune.improve(p,voids,blocked,m,spillLimit,false,fit,sample,auditLinks,s):m
          let out=trial===m?s:settle(trial)
          if(!recovery&&!regular.within&&!out.within&&!out.bad&&out.coverage>=95&&
             out.spill<=.075*out.area&&!missing(out)&&trims<4){
            const shorter=Tune.trim(p,voids,trial,out,spillLimit,auditLinks,true)
            if(shorter!==trial){trial=shorter;out=settle(trial)}
            trims++
          }
          if(wantBudget)seeds.push({m:trial})
          if(!out.within||out.bad||missing(out)>missing(regular)||out.peak>=8||
             out.coverage<Math.min(99.5,regular.coverage-.4)||out.single>Math.max(7,regular.single+1)||
             out.near>regular.near||out.marginReport.peak>Math.max(1.05,regular.marginReport.peak+E))continue
          const fillsDry=regular.coverage<98.1&&out.coverage>regular.coverage+1.5&&
            out.single<=regular.single+1&&out.neither<=regular.neither+4&&out.circleGaps<=regular.circleGaps&&
            out.heads.length<=Math.ceil(regular.heads.length*1.35)
          const closesRing=regular.circleGaps&&out.circleGaps<regular.circleGaps&&
            out.single<=Math.max(4,regular.single+1.5)&&out.neither<=regular.neither+3&&out.preferred>=regular.preferred-9&&
            out.heads.length<=Math.ceil(regular.heads.length*1.25)
          if(regular.within&&!fillsDry&&!closesRing&&!regular.bad&&missing(out)>=missing(regular)&&
            !(regular.single>7&&!regular.marginAllowed&&out.single<regular.single-2&&out.marginAllowed&&
              out.heads.length<=regular.heads.length*1.35&&out.circleGaps<=regular.circleGaps))continue
          const cost=rank(out)
          if(cost<score){recovery={trial,out};score=cost}
        }
        // A more complete perimeter may have the right neighbours but
        // spread too far outside the drawing. Try shorter throws and
        // narrower sectors together before reporting an unresolved case.
        if(!recovery&&(!regular.within||regular.single>7&&!regular.marginAllowed)&&!pinned.length&&regular.area>.05&&p.length>=5){
          for(const m of options.filter(v=>!v.bad&&!v.unpaired&&!missing(v)&&v.heads.length<=28).slice(0,4)){
            for(const cap of [.48,.38,.30,.24]){
              let v=Adaptive.constrain(m,p,blocked,fit,cap)
              if(!v)continue
              Object.assign(v,auditLinks(v))
              if(missing(v)||v.near>regular.near||Centres.count(v)>regular.circleGaps)continue
              let out=settle(v)
              if(!out.within){
                const trimmed=Tune.trim(p,voids,v,out,spillLimit,auditLinks)
                if(trimmed!==v){v=trimmed;out=settle(v)}
              }
              if(!out.within||out.peak>=8||out.single>Math.max(7,regular.single+1)||
                out.coverage<Math.max(95,Math.min(99,regular.coverage-.4))||
                out.marginReport.peak>Math.max(.82,regular.marginReport.peak+E))continue
              if(regular.within&&(!out.marginAllowed||out.single>regular.single-2||out.heads.length>Math.ceil(regular.heads.length*1.35)))continue
              const cost=rank(out)
              if(cost<score){recovery={trial:v,out};score=cost}
            }
          }
        }
        if(recovery){
          seeds.push({m:first})
          first=tuned=recovery.trial
          reference=regular=recovery.out
        }
      }
      if(!opt.lessSpill&&missing(tuned)&&!tuned.bad&&regular.area>.05){
        const fed=Tune.feed(p,voids,blocked,tuned,regular,spillLimit,false,fit,stripHead,sample,auditLinks)
        if(fed!==tuned){tuned=fed;regular=settle(tuned)}
        if(missing(tuned)){
          if(wantBudget){
            const shorter=Tune.feed(p,voids,blocked,tuned,regular,spillLimit,true,fit,stripHead,sample,auditLinks)
            if(shorter!==tuned&&!missing(shorter))seeds.push({m:shorter})
          }
          const back=Rows.returnSpray(p,voids,blocked,tuned,regular,fit,stripHead,sample,auditLinks)
          if(back!==tuned){
            const b=settle(back)
            tuned=Tune.improve(p,voids,blocked,back,spillLimit,false,fit,sample,auditLinks,b)
            regular=tuned===back?b:settle(tuned)
          }
        }
        if(missing(tuned)&&regular.within&&tuned.heads.some(h=>h.tip)){
          const options=variants.filter(v=>!v.m.bad&&!v.m.flags.length&&!missing(v.m)&&!v.m.near&&
            v.m.heads.length<=regular.heads.length*1.4&&v.pre.coverage>=98.5&&v.pre.spill<=.055*v.pre.area&&
            v.m.heads[0]?.series===tuned.heads[0].series&&tuned.heads.filter(h=>h.tip).every(h=>
              v.m.heads.some(g=>g.sku===h.sku&&dist(g.p,h.p)<E)))
          for(const {m} of options.slice(0,6)){
            const d=settle(m)
            if(!d.within||d.single>Math.max(regular.single+1,4)||d.coverage<Math.min(99,regular.coverage-.4)||
              d.peak>=8||d.unpaired>regular.unpaired||d.marginReport.peak>Math.max(.82,regular.marginReport.peak+E))continue
            tuned=m;regular=d;break
          }
        }
        if(tuned!==first){
          if(wantBudget)seeds.push({m:first})
          first=tuned;reference=regular
        }
      }
      // Re-evaluate the positions of full-circle sprinklers. The early
      // pass looks at reachable neighbours and exclusion clearance. A
      // larger throw is never counted until the final geometry is checked.
      if(!opt.lessSpill&&!first.round&&Centres.incomplete(tuned)&&!regular.bad&&regular.area>.05){
        const moved=Centres.improve(p,voids,blocked,tuned,regular,spillLimit,false,fit,sample,auditLinks)
        if(moved!==tuned){tuned=moved;regular=settle(tuned)}
        if(Centres.count(tuned)){
          const simpler=simplify(tuned,regular,false)
          if(simpler!==tuned){tuned=simpler;regular=settle(tuned)}
        }
        if(Centres.incomplete(tuned)){
          const v=Centres.complete(p,voids,blocked,tuned,regular,false,fit,auditLinks,Tune.trim,settle)
          if(v!==tuned){tuned=v;regular=settle(v)}
        }
        if(Centres.count(tuned)){
          const pins=tuned.heads.filter(h=>h.tip)
          const rank=m=>14*(100-m.coverage)+1.2*m.single+1.6*m.singleFull+.13*m.excess+
            2.3*m.heads.length+1.4*m.neither+.38*m.broken.length+13*Math.max(0,m.marginReport.peak-.48)+
            .45*100*m.spill/m.area+2*m.deficit+5*Centres.count(m)
          const fallback=variants.filter(v=>!v.m.bad&&!v.m.flags.length&&v.m.heads.length<=regular.heads.length*1.25&&
            v.m.near<=regular.near&&v.m.unpaired<=regular.unpaired&&v.m.missing<=regular.missing&&
            v.m.heads[0]?.series===tuned.heads[0]?.series&&missing(v.m)<=missing(regular)&&
            v.pre.coverage>=97&&v.pre.single<=Math.max(6,regular.single+1)&&v.pre.spill<=.064*v.pre.area&&
            Centres.count(v.m)<Centres.count(tuned)&&pins.every(h=>v.m.heads.some(g=>g.sku===h.sku&&dist(g.p,h.p)<E)))
          for(const {m} of fallback.slice(0,5)){
            const alt=settle(m)
            const v=Tune.improve(p,voids,blocked,m,spillLimit,false,fit,sample,auditLinks,alt)
            const d=v===m?alt:settle(v)
            if(!d.within||d.single>Math.max(5,regular.single+.75)||d.coverage<Math.min(99,regular.coverage-.4)||
              d.peak>=8||d.marginReport.peak>Math.max(.82,regular.marginReport.peak+E)||
              d.neither>regular.neither+1||rank(d)>=rank(regular)-.1)continue
            tuned=v;regular=d
          }
        }
        if(first!==tuned){
          if(wantBudget)seeds.push({m:first})
          first=tuned;reference=regular
        }
      }
      if(!opt.lessSpill&&regular.within){
        const compact=Rows.reduce(p,voids,blocked,tuned,regular,false,fit,sample,auditLinks)
        if(compact!==tuned){
          if(wantBudget)seeds.push({m:first})
          first=tuned=compact
          reference=regular=settle(compact)
        }
      }
      // Probe the opposite sweep only when the first one leaves a dry
      // station or a full-circle shortfall. Mirror the actual footprints
      // back, swap handed nozzles, then measure in this lawn's own frame.
      if(!reversePass&&!opt.lessSpill&&!first.round&&regular.area>.05&&p.length<=40&&
          regular.heads.length<=42&&(missing(regular)||regular.circleGaps||!regular.within||regular.bad)){
        const flip=([x,y])=>[x,-y]
        const other=design(p.map(flip),holes.map(h=>({...h,poly:h.poly.map(flip)})),{allowPaths:opt.allowPaths},true)
        if(other.within&&!other.bad&&other.heads.length&&other.heads.length<=Math.max(regular.heads.length+4,regular.heads.length*1.35)){
          const reverseHead=h=>{
            const g={...h,p:flip(h.p),start:mod(-h.start-h.arc)}
            if(h.originalStart!=null)g.originalStart=mod(-h.originalStart-h.originalArc)
            if(h.box){
              g.box=h.box.map(flip)
              if(!h.sku.includes('SS-530')){
                const row=C.stripModel(h.series,h.sku.includes('LCS')?'RCS-515':'LCS-515')
                g.sku=row.sku;g.name=row.name;g.flow=row.flow
              }
            }
            return g
          }
          const m={heads:other.heads.map(reverseHead),links:other.links,bad:0,style:other.style,flags:other.flags}
          Object.assign(m,auditLinks(m))
          if(m.heads.every(h=>contains(h.p,p)&&!blocked.some(v=>intersects(h,v)))&&
             tuned.heads.filter(h=>h.tip).every(h=>m.heads.some(g=>g.sku===h.sku&&dist(g.p,h.p)<.001))){
            const d=settle(m)
            const quality=x=>18*(100-x.coverage)+1.55*x.single+1.6*x.singleFull+.13*x.excess+
              2.1*x.heads.length+1.4*x.neither+.38*x.broken.length+13*Math.max(0,x.marginReport.peak-.48)+
              .45*100*x.spill/x.area+2*x.deficit+5*Centres.count(x)+25*missing(x)
            if(d.within&&!d.bad&&d.near<=regular.near&&d.missing<=regular.missing&&missing(d)<=missing(regular)&&
              d.neither<=regular.neither+1&&d.broken.length<=regular.broken.length+2&&
              d.coverage>=Math.min(99,regular.coverage-.4)&&d.single<=Math.max(6,regular.single+1)&&
              d.peak<=Math.max(7,regular.peak)&&d.circleGaps<=regular.circleGaps&&
              d.marginReport.peak<=Math.max(.82,regular.marginReport.peak+E)&&
              (!regular.within||regular.bad||missing(d)<missing(regular)||quality(d)<quality(regular)-.1)){
              if(wantBudget)seeds.push({m:first})
              first=tuned=m
              reference=regular=d
            }
          }
        }
      }
      // A tiny change in one vertex can swap two long sides. Try
      // another sweep before accepting an unresolved 360° or an
      // unnecessarily dense grid around a dry island. Recheck the
      // physical heads and their links in the original coordinate frame.
      const crowded=voids.length&&tuned.heads.length>=20&&regular.preferred<72
      if(!reversePass&&!opt.lessSpill&&!first.round&&!regular.bad&&regular.area>.05&&
          p.length>4&&p.length<=40&&regular.heads.length<=42&&(regular.circleGaps||crowded)){
        const before=regular
        const quality=s=>17*(100-s.coverage)+1.55*s.single+.18*s.excess+1.6*s.singleFull+
          2.45*s.heads.length+1.4*s.neither+.38*s.broken.length+13*Math.max(0,s.marginReport.peak-.48)+
          .45*100*s.spill/s.area+2*s.deficit+23*s.circleGaps+3*s.unpaired
        const pins=tuned.heads.filter(h=>h.tip)
        for(let g=1;g<=3;g++){
          const alt=design(p,holes,{allowPaths:opt.allowPaths},true,g)
          if(!alt)break
          if(!alt.within||alt.bad||missing(alt)||alt.near>before.near||alt.unpaired>before.unpaired||
            alt.flags.length||alt.heads[0]?.series!==before.heads[0]?.series||!alt.heads.length||
            alt.heads.length>Math.ceil(before.heads.length*(before.circleGaps?1.5:1))||
            alt.heads.some(h=>!contains(h.p,p)||blocked.some(q=>intersects(h,q)))||
            pins.some(h=>!alt.heads.some(t=>t.sku===h.sku&&dist(t.p,h.p)<.001)))continue
          const m={heads:alt.heads.map(h=>({...h})),links:alt.links,bad:0,style:alt.style,flags:alt.flags}
          Object.assign(m,auditLinks(m))
          const s=settle(m)
          if(wantBudget)seeds.push({m})
          if(!s.within||missing(s)||s.circleGaps||s.coverage<Math.max(95,before.coverage-.4)||
            s.single>Math.max(4,before.single+1)||s.preferred<before.preferred-3||s.peak>=8||
            s.marginReport.peak>Math.max(1.45,before.marginReport.peak)+E||s.neither>before.neither+4||
            !before.circleGaps&&(s.heads.length>=before.heads.length||s.preferred<before.preferred+5)||
            !regular.circleGaps&&quality(s)>=quality(regular)-.1)continue
          if(wantBudget)seeds.push({m:first})
          first=tuned=m
          regular=reference=s
          if(!crowded&&s.marginAllowed)break
        }
      }
      if(!opt.lessSpill&&regular.within&&regular.coverage<99.25&&tuned!==checkedForDry){
        const filled=Tune.fill(p,voids,blocked,tuned,regular,spillLimit,false,sample,auditLinks)
        if(filled!==tuned){tuned=filled;regular=settle(filled)}
      }
      if(!wantBudget)return regular
      if(!first.round&&regular.heads.length){
        const smaller=variants.filter(v=>!v.m.bad&&v.m.heads.length>0&&v.m.heads.length<=regular.heads.length&&
          v.pre.coverage>=94&&v.pre.single<=10&&v.pre.spill<.50*v.pre.area)
          .sort((a,b)=>a.cost-b.cost)
        for(const v of smaller.slice(0,26))seeds.push({m:v.m,pre:v.pre,expand:false})
        if(adaptive)Adaptive.layouts(p,ends,blocked,broad,fit,stripHead,m=>seeds.push({m}),regular.heads.length)
      }
      const chosen=regular.heads.length?economical(p,voids,blocked,reference,first,seeds):first
      const improved=chosen===first||opt.lessSpill?chosen:Tune.improve(p,voids,blocked,chosen,spillLimit,true,fit,sample,auditLinks)
      let budget=improved===first?{...regular}:settle(improved)
      let configured=improved===first?tuned:improved
      if(!opt.lessSpill&&missing(configured)){
        const fed=Tune.feed(p,voids,blocked,configured,budget,spillLimit,true,fit,stripHead,sample,auditLinks)
        if(fed!==configured){configured=fed;budget=settle(fed)}
      }
      if(!opt.lessSpill&&!configured.round&&Centres.incomplete(configured)){
        const moved=Centres.improve(p,voids,blocked,configured,budget,spillLimit,true,fit,sample,auditLinks)
        if(moved!==configured){configured=moved;budget=settle(moved)}
        const simpler=simplify(configured,budget,true)
        if(simpler!==configured){configured=simpler;budget=settle(simpler)}
        const v=Centres.complete(p,voids,blocked,configured,budget,true,fit,auditLinks,Tune.trim,settle)
        if(v!==configured){configured=v;budget=settle(v)}
      }
      if(!opt.lessSpill&&budget.marginAllowed&&budget.coverage>=95){
        const compact=Rows.reduce(p,voids,blocked,configured,budget,true,fit,sample,auditLinks)
        if(compact!==configured){configured=compact;budget=settle(compact)}
      }
      // When the source plan already has a large singly-watered patch,
      // the normal economy search rejects it before trying the distance
      // rule. Retain up to three large protrusions and test actual trimmed
      // alternatives. They must improve or preserve the source coverage.
      if(!opt.lessSpill&&budget.area>.05&&!budget.marginAllowed&&tuned.heads.length<=48){
        const ids=regular.beyond.slice().filter(i=>regular.marginReport.perHead[i]<=2+E)
          .sort((i,j)=>regular.marginReport.perHead[j]-regular.marginReport.perHead[i])
        let score=Infinity
        // With four or five candidates the shallowest overrun is not
        // necessarily the safest one to cut. Test all triples.
        const groups=[ids.slice(0,3),[]]
        if(ids.length===4||ids.length===5){
          for(let k=3;k<ids.length;k++)for(let j=1;j<k;j++)
            for(let i=0;i<j;i++)groups.push([ids[i],ids[j],ids[k]])
        }else if(ids.length>5)groups.push(ids.slice(-3))
        for(const keep of groups){
          const m=Adaptive.constrain(tuned,p,blocked,fit,.5,new Set(keep),true)
          if(!m)continue
          Object.assign(m,auditLinks(m))
          if(missing(m)>missing(tuned)||m.near>tuned.near||m.bad)continue
          const d=settle(m)
          if(!d.marginAllowed)continue
          const trial=Tune.improve(p,voids,blocked,m,spillLimit,true,fit,sample,auditLinks,d,true)
          for(const s of trial===m?[d]:[d,settle(trial)]){
            if(!s.marginAllowed||s.coverage<Math.max(95,regular.coverage-.1)||s.single>Math.max(regular.single+.5,4)||
              s.singleFull>regular.singleFull+.15||s.circleGaps>regular.circleGaps||s.peak>Math.max(7,regular.peak)||
              s.peak>=8||s.hot>regular.hot+E||s.neither>regular.neither+Number(s.broken.length<=regular.broken.length)||s.broken.length>regular.broken.length+1)continue
            const cost=14*(100-s.coverage)+1.5*s.single+.2*s.excess+.4*s.spill*100/s.area+s.broken.length
            if(cost<score){score=cost;budget=s;configured=s===d?m:trial}
          }
        }
      }
      if(!opt.lessSpill&&budget.marginAllowed&&budget.coverage<99.25){
        const filled=Tune.fill(p,voids,blocked,configured,budget,spillLimit,true,sample,auditLinks)
        if(filled!==configured){configured=filled;budget=settle(filled)}
      }
      if(configured!==tuned&&regular.marginAllowed&&regular.within&&
        (!budget.marginAllowed||Centres.count(budget)>Centres.count(regular)||budget.heads.filter(h=>!h.incoming.length).length>regular.heads.filter(h=>!h.incoming.length).length||
        budget.coverage<Math.min(99,regular.coverage-.35)))budget={...regular}
      budget.budget=true
      budget.saved=regular.heads.length-budget.heads.length
      budget.warnings=budget.warnings.filter(w=>!w.startsWith('За границей поливается больше'))
      budget.within=budget.marginAllowed&&budget.coverage>=95-E&&budget.area>.05&&!budget.bad
      if(!budget.marginAllowed)budget.warnings.push('Экономный вариант не уложился в лимиты. Показана исходная схема. Нужна ручная проверка.')
      return opt.both?{regular,budget}:budget
    }
    function consider(m){
      if(!m||m.heads.length>cap||m.heads.some(h=>h.box&&(!contains(h.p,p)||blocked.some(v=>intersects(h,v)))))return
      const key=m.heads.map(h=>[h.p.map(x=>x.toFixed(3)),h.r,h.sku,h.bar,h.arc,h.start].join(',')).join('/')+'|'+m.links.join('/')
      if(tested.has(key))return
      tested.add(key)
      Object.assign(m,auditLinks(m))
      const s=sample(p,voids,m.heads,false)
      s.spillLimit=spillLimit
      const cost=rating(m,s)
      variants.push({m,cost,off:s.spill,dry:s.dry,pre:s})
      if(cost<bestScore){best=m;bestScore=cost}
    }
    let band=convex&&strip(p,blocked)
    if(band)consider(band)
    const extent=Math.max(r-l,b-t)
    if(extent>400||Math.abs(area(p))>18000)throw Error('Проверьте масштаб. Разделите крупный газон на части до 400 м и 1,8 га.')
    if(shape){
      const rounded=roundLayout(p,shape,blocked,false,spillLimit)
      if(rounded)return results(rounded)
    }
    const width=minWidth(p)
    const broad=width>=18.2-E&&area(p)>=320
    const wide=broad||width>11+E&&extent>=18&&area(p)>=extent*11
    const limbs=[]
    if(!convex&&!voids.length&&p.length>4){
      const simple=limb(p,blocked),aligned=limb(p,blocked,true)
      if(simple)limbs.push(simple)
      if(aligned&&(!simple||aligned.rest.length!==simple.rest.length||aligned.head.heads.length!==simple.head.heads.length))
        limbs.push(aligned)
    }
    const levels=convex?[10.7,9.1,6.7,6.1,5.8,4.5,4.1,3.0]:[10.7,9.1,8.65,8.1,7.65,7,6.7,6.1,5.8,5.3,4.75,4.5,4.1,3.75,3.35,3.0]
    if(Math.min(r-l,b-t)<=3.2||!convex&&Math.abs(area(p))<170)levels.push(2.6,2.25,2.05)
    if(!band||bestScore>45||band.flags.length||band.heads.some(h=>h.width>width*1.05)){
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
      // Only a large, open lawn can justify a rotor grid. A long boundary
      // alone, a sharp bend or one oversized interval never switches a head.
      if(wide){
        const seen=new Set()
        for(const step of [14.3,13.4,12.5,11.6,10.65,10,9.1,8.2]){
          const m=convex?quad(p,step):axes?orthogonal(p,voids,step):irregular(p,voids,step)
          if(!m||!m.points.length||m.points.length>cap)continue
          const key=m.points.map(h=>h.p.map(v=>v.toFixed(3)).join(',')).join('/')
          if(seen.has(key))continue
          seen.add(key)
          const rotors=nozzles(m,'Rotor',blocked,14.3)
          if(!rotors.bad&&rotors.heads.length&&rotors.heads.every(h=>h.need>=6.8)&&(broad||rotors.heads.some(h=>h.need>11+E))){
            rotors.style='Роторы по углам, сторонам и внутри'
            consider(rotors)
          }
        }
      }
      for(let target of levels){
        if(Math.abs(area(p))/(target*target)>cap)continue
        const candidates=convex?[quad(p,target)]:[...(axes?[orthogonal(p,voids,target)]:[]),irregular(p,voids,target)]
        if(!convex&&!axes){
          const moved=balance(candidates[0],p,voids,target*.95)
          if(moved)candidates.push(moved)
        }
        for(const {rest,head} of limbs){
          for(let ring of [rest,simplify(rest,.6),simplify(rest,1.1),simplify(rest,1.6)]){
            const sub=irregular(ring,[],target,rest)
            if(inLawn(sub,p,voids)){
              consider(join(head,nozzles(sub,'MP',blocked,target)))
              consider(join(head,nozzles(sub,'MP',blocked,10.7)))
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
          consider(nozzles(m,'MP',blocked,10.7))
          if(!convex&&target<10.7)consider(nozzles(m,'MP',blocked,target))
        }
      }
    }
    if(!convex&&!voids.length)multipart(p,blocked,consider)
    if(!voids.length&&axes&&p.length===8){
      const parts=Parts.partitions(p)
      Taper.wings(parts,blocked,consider,{stripHead,quad,nozzles,edgeDistances,join})
      Taper.bridge(parts,blocked,consider,{quad,strip,stripHead,fit,nozzles,edgeDistances,sample,audit:auditLinks})
    }
    if(convex&&width<2.5-E)for(const m of stripBanks(p,blocked,'MP'))if(m.partial&&!m.bridge)consider(m)
    // Refit a short list of distinct arrangements around bends and
    // recesses. A second proposal restores the least extra reach needed
    // to keep an incoming stream. Recheck both after catalogue fitting.
    if(!convex&&variants.length){
      // Compare native radial layouts before strip substitutions.
      const pool=variants.filter(v=>v.m.heads.length>0&&v.m.heads.length<=100&&
        v.m.heads.every(h=>h.series==='MP')&&v.off>v.pre.area*.025&&v.pre.coverage>=93&&(!v.m.heads.some(h=>h.box)||v.m.bankSize)).sort((a,b)=>a.cost-b.cost)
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
          // Preserve a real bend's outgoing reach when reducing other throws.
          if(usable.some((h,i)=>h.bend&&h.r>limits[i]+E)){
            const keep=limits.map((v,i)=>usable[i].bend?Math.max(v,usable[i].r):v)
            const trial=nozzles(base,'MP',blocked,10.7,keep)
            consider(count?join(bank,trial):trial)
          }
          let result=nozzles(base,'MP',blocked,10.7,limits)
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
            const g=fit(pos,h.need,h.series,blocked,14.3,aim)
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
        if(layouts.size>=4)break
      }
    }
    // A gap in both directions is more costly than a modestly longer
    // throw on just one side. Test each side against the actual lawn.
    const repair=variants.filter(v=>v.m.neither>0&&!v.m.bad&&v.pre.coverage>=93&&v.m.heads.length<45&&
      v.m.heads.every(h=>!h.box&&h.series==='MP')).sort((a,b)=>a.cost-b.cost)
    const repaired=new Set()
    for(const {m} of repair){
      const id=m.heads.map(h=>h.p.map(v=>v.toFixed(2)).join(',')).join('/')
      if(repaired.has(id))continue
      repaired.add(id)
      const heads=m.heads.map(h=>({...h}))
      let changed=false
      for(const [i,j] of m.broken){
        if(sector(heads[i],heads[j].p)||sector(heads[j],heads[i].p))continue
        let best=null,loss=Infinity
        for(const [a,b] of [[i,j],[j,i]]){
          const h=heads[a],q=heads[b].p,d=dist(h.p,q)
          if(d<h.r-E||d>10.7)continue
          const pos={p:h.p,role:h.role,bend:h.bend,start:h.originalStart??h.start,arc:h.originalArc??h.arc}
          const option=fit(pos,h.need,'MP',blocked,10.7,d)
          if(!option||!sector(option,q)||option.arc!==h.arc)continue
          const spill=sample(p,voids,[option],false).spill
          const score=spill+.03*(option.r-h.r)
          if(score<loss){best=[a,{...option,originalArc:pos.arc,originalStart:pos.start}];loss=score}
        }
        if(best){heads[best[0]]=best[1];changed=true}
      }
      if(changed)consider({...m,heads})
      if(repaired.size>=6)break
    }
    if(!voids.length&&!band)for(const e of ends.slice(0,4))shortWing(p,e,blocked,consider)
    if(ends.length&&!band){
      const eligible=variants.filter(v=>v.pre.coverage>=90&&!v.m.bad)
      const pool=[...eligible.sort((a,b)=>a.cost-b.cost).slice(0,20),
        ...eligible.sort((a,b)=>a.off-b.off).slice(0,10)]
      const positions=new Set()
      for(const {m} of pool){
        const id=m.heads.map(h=>[h.p.map(v=>v.toFixed(2)),h.r,h.arc].join(',')).join('/')
        if(positions.has(id))continue
        const option=fitEnds(m,ends,blocked)
        if(option){
          consider(option)
          positions.add(id)
        }
      }
    }
    // A long rectangular lawn is different from the tip of a taper.
    // Two full banks of opposing MP strips reach 3 m between them.
    // Only try them if ordinary MP sectors miss the area target.
    if(!band&&convex&&axes&&width>=2.5-E&&width<=3+E&&extent>=2*width-E&&
       !variants.some(v=>!v.m.bad&&!v.m.missing&&within(v.pre)&&v.off<.03*v.pre.area)){
      const twin=strip(p,blocked,3.01)
      if(twin){
        const s=sample(p,voids,twin.heads,true)
        if(within(s)&&s.single<6){band=twin;consider(band)}
      }
    }
    // A long taper has room for repeated strip pairs. A short tip
    // stays under the normal end treatment unless that fails.
    if(!band&&convex&&!axes&&!variants.some(v=>!v.m.bad&&!v.m.missing&&within(v.pre)&&v.off<.03*v.pre.area)){
      Taper.layouts(p,blocked,consider,{quad,edgeDistances,fit,stripHead})
    }
    // When the span falls between two catalogue ranges, compare a
    // short throw across the lawn with a longer one along its edge.
    if(convex&&axes&&width>=3.075-E&&width<=10.7+E&&extent<=1.36*width&&
       !variants.some(v=>!v.m.bad&&within(v.pre))){
      const m=quad(p,0,[0,1],1)
      for(const slack of [0,.03,.06,.12,.19,.28]){
        const d=width+slack
        consider(nozzles(m,'MP',blocked,10.7,m.points.map(()=>d)))
        if(extent-width<.35)consider(nozzles(m,'MP',blocked,width<4.58?4.3:6.4))
      }
    }
    // If the whole lawn is too small, compare static solutions with MP
    // first. A long regular strip that already fits remains a strip.
    const small=width<2.5-E&&extent<=16||width<3.7&&area(p)<=24&&(!axes||p.length>4||width<3.075&&extent<6.75)
    // A taper can be wide at one end but too narrow on average for MP.
    // Try a separate spray layout only where the MP candidates struggle.
    const narrowTaper=!axes&&width<=5&&extent<=15&&area(p)<=43&&area(p)/extent<3&&
      !variants.some(v=>v.pre.coverage>=95&&!v.m.bad&&!v.m.missing&&v.off<.055*v.pre.area)
    const noReach=convex&&axes&&small&&width>1.5&&width<2.5-E&&extent<6.75&&
      !variants.some(v=>!v.m.bad&&within(v.pre)&&v.m.heads.every(h=>h.incoming.length))
    if(noReach||(small||narrowTaper)&&!variants.some(v=>!v.m.bad&&!v.m.near&&within(v.pre))){
      smallLayouts(p,voids,blocked,convex,axes,consider)
      if(noReach)for(const v of variants)if(v.m.heads.every(h=>!h.incoming.length))v.cost+=20
    }
    // Matched terminal models take priority when viable. Keep other
    // options if either corner would violate a protected area or leave
    // the lawn dry. The 2.0–2.5 m gap has no forced choice.
    if(ends.length&&!band){
      for(const end of ends){
        if(end.w>=2-E&&end.w<2.5-E)continue
        const preferred=variants.filter(v=>v.pre.coverage>=95&&!v.m.bad&&[end.a,end.b].every(q=>
          v.m.heads.some(h=>dist(h.p,q)<.001&&(end.w<2-E?h.tip:h.name==='MP-1000'))))
        if(!preferred.length)continue
        const bestOff=Math.min(...preferred.map(v=>v.off))
        // Two long almost parallel banks can accept strips all the
        // way. Avoid forcing corner sectors if they flood the entire run.
        if(convex&&extent>=7&&bestOff>.05*area(p)&&variants.some(v=>v.pre.coverage>=98&&v.off<.02*v.pre.area&&
          !v.m.bad&&!v.m.near&&v.m.heads.every(h=>h.box&&h.incoming.length)))continue
        if(bestOff>Math.max(.12*area(p),Math.min(...variants.filter(v=>v.pre.coverage>=95&&!v.m.bad).map(v=>v.off))+.04*area(p)))continue
        const keep=new Set(preferred)
        // Do not discard a return strip when forcing two MP1000s
        // breaks more pairs and more than doubles the external area.
        for(const v of variants)if(v.m.turn&&v.pre.coverage>=99&&within(v.pre)&&
          v.off*2<bestOff&&preferred.every(u=>u.m.broken.length>v.m.broken.length||u.off>.10*u.pre.area))keep.add(v)
        for(let i=variants.length-1;i>=0;i--)if(!keep.has(variants[i])&&variants[i].m.heads[0]?.series==='MP')variants.splice(i,1)
      }
    }
    // Use a finer grid to rank the shortlist. Final acceptance is
    // checked by integrating the true footprint areas in finish().
    if(variants.length){
      const sorted=variants.sort((a,b)=>a.cost-b.cost)
      const shortlist=new Set(sorted.slice(0,7))
      sorted.filter(v=>v.pre.coverage>=94&&v.off<=.065*v.pre.area).slice(0,4).forEach(v=>shortlist.add(v))
      const lowest=[...sorted].filter(v=>v.pre.coverage>=95&&!v.m.bad).sort((a,b)=>a.off-b.off)
      lowest.slice(0,3).forEach(v=>shortlist.add(v))
      function refine(v){
        if(v.fine)return
        v.fine=sample(p,voids,v.m.heads,true)
        v.fine.spillLimit=spillLimit
        v.final=rating(v.m,v.fine)+(noReach&&v.m.heads.every(h=>!h.incoming.length)?20:0)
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
      const preferred=ranked.find(v=>v.pass)
      const first=preferred&&ranked[0].fine.spill>.10*ranked[0].fine.area&&preferred.m.heads.length<=Math.ceil(1.35*ranked[0].m.heads.length)?preferred:ranked[0]
      best=first.m
      if(opt.lessSpill){
        // On a long rectangle place the first interior sprinkler one
        // lawn width from the end. Distribute the middle intervals evenly.
        // The original winner remains the reference for all quality checks.
        if(convex&&axes&&first.fine.spill>E&&width>0&&extent>2*width+E){
          const nx=ceil(extent/width)
          if(nx<cap/2){
            const u=width/extent
            const steps=[0,...Array.from({length:nx-1},(_,i)=>u+(1-2*u)*i/(nx-2)),1]
            const size=variants.length
            const grid=quad(p,0,steps,1)
            if(grid&&inLawn(grid,p,voids))consider(nozzles(grid,first.m.heads[0]?.series||'MP',blocked,14.3))
            // consider() also tracks a provisional winner for the initial
            // search. Only the validated alternatives may change this one.
            best=first.m
            if(variants.length>size)lowest.unshift(variants.at(-1))
          }
        }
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
    const adaptive=best&&!voids.length&&p.length>=6&&p.length<=60&&width>5&&extent<=65&&area(p)>54&&best.heads.length>=8&&
       (best.broken.length||best.missing||best.bad||best.near||best.heads.some(h=>h.box&&!h.incoming.length))
    if(adaptive){
      const pool=[]
      const base=best
      const baseStats=sample(p,[],base.heads,true)
      const unserved=m=>m.heads.filter(h=>!h.incoming.length).length
      function evaluate(m,exact=false){
        Object.assign(m,auditLinks(m))
        if(m!==base&&(m.near>base.near||m.missing>base.missing||m.bad||m.unpaired||m.flags.length||
           m.heads.some(h=>!contains(h.p,p)||blocked.some(q=>intersects(h,q)))))return
        const s=m===base?baseStats:sample(p,[],m.heads,exact)
        if(wantBudget&&!exact)seeds.push({m,pre:s})
        const spill=s.spill*100/s.area
        if(m!==base&&(s.coverage<(exact?95:94)||s.peak>=8||s.single>Math.max(6,baseStats.single+.75)||
          exact&&within(baseStats)&&!within(s)))return
        const peak=O.measure(p,m.heads).peak
        const score=m.heads.length*2.55+7*unserved(m)+9*m.near+1.55*m.neither+.32*m.broken.length+
          8*(100-s.coverage)+.88*s.single+.45*s.singleFull+.105*s.excess+.25*spill+Math.max(0,spill-4.7)+60*Math.max(0,peak-.5)
        if(exact)return {m,score,s}
        pool.push({m,score,peak})
      }
      evaluate(best)
      Adaptive.layouts(p,ends,blocked,broad,fit,stripHead,evaluate)
      for(const {m} of pool.filter(v=>v.peak>.5&&v.m!==base).sort((a,b)=>a.score-b.score).slice(0,5)){
        const alt=Adaptive.constrain(m,p,blocked,fit,.50)
        if(alt)evaluate(alt)
      }
      const top=pool.filter(v=>v.m!==base).sort((a,b)=>a.score-b.score).slice(0,6)
      const finalists=[evaluate(base,true),...top.map(v=>evaluate(v.m,true)).filter(Boolean)].sort((a,b)=>a.score-b.score)
      const first=finalists[0]
      best=first.m
      if(opt.lessSpill){
        const lighter=finalists.filter(v=>v.s.spill<first.s.spill&&v.s.dry<=first.s.dry&&v.m.broken.length<=best.broken.length&&
          v.m.neither<=best.neither&&v.m.near<=best.near&&unserved(v.m)<=unserved(best)&&v.m.heads.length<=Math.ceil(best.heads.length*1.35))
        if(lighter.length)best=lighter.sort((a,b)=>a.s.spill-b.s.spill)[0].m
      }
    }
    if(!best)best={heads:[],links:[],broken:[],near:0,unpaired:0,missing:0,bad:1,flags:[],style:'Без расстановки'}
    return results(best,adaptive)
  }
  function finish(best,p,voids,blocked,convex,a,toWorld,spillLimit){
    const report=sample(p,voids,best.heads,true,true)
    // The grid remains useful for rapid search and dry-spot markers.
    // Recompute the final areas from line and arc intersections, including
    // the union of exclusions. A fractional pixel cannot decide acceptance.
    Object.assign(report,Accurate.sections(p,voids,best.heads))
    if(!report.dry)report.dots=[]
    const far=report.marginReport.point
    const allowance=O.budget(report.marginReport)
    report.marginAllowed=allowance.allowed
    report.beyond=allowance.ids
    if(far){far.p=toWorld(far.p);far.edge=toWorld(far.edge)}
    const warnings=new Set(best.flags)
    if(best.heads.some(h=>h.arc===270&&h.originalArc>bendLimit+E))warnings.add('Угол выемки больше 275°. Проверьте непокрытый сектор у границы.')
    if(!best.heads.length)warnings.add('Нет подходящей расстановки. Проверьте масштаб и границы.')
    if(best.bad)warnings.add('Для части позиций нет подходящих сопел с учётом ограничений.')
    best.stripMissing=best.heads.filter(h=>h.box&&!h.incoming.length).length
    if(best.stripMissing)warnings.add('До части полосовых сопел не доходит вода от соседей. Проверьте эти позиции на плане.')
    if(best.heads.some(h=>!h.box&&h.arc>=30&&h.arc<=60&&!h.incoming.length))warnings.add('В острый угол не попадает вода от соседей. Проверьте край газона.')
    if(best.missing)warnings.add('Без входящего полива — '+best.missing+'.')
    report.circleGaps=Centres.count(best)
    if(report.circleGaps)warnings.add('Круговые дождеватели не достают до части соседей. Проверьте направления на плане.')
    if(best.largeGaps)warnings.add('Проверьте пары с недолётом больше 5% или соседом вне сектора. Таких пар — '+best.largeGaps+'.')
    if(best.near)warnings.add('Проверьте слишком близкие пары — '+best.near+'.')
    if(best.unpaired)warnings.add('Недостаточно соседей у '+best.unpaired+' позиций.')
    report.spillLimit=spillLimit
    report.within=within(report)
    if(report.area&&report.coverage<95-E)warnings.add('Без полива осталось больше 5% площади газона.')
    if(report.spill>report.area*spillLimit/100+E&&report.area>.05)warnings.add('За границей поливается больше '+spillLimit+'% площади газона. Проверьте контур и защищённые места.')
    if(report.hot>0)warnings.add('На части газона перекрываются 8 и более секторов. Проверьте расстояния.')
    if(best.round&&report.dry>0&&!best.largeGaps)warnings.add('На закруглении остались сухие участки. Проверьте красные точки вдоль границы.')
    if(!convex&&!best.round&&best.style!=='Сетка по контуру')warnings.add('Сложный контур. Проверьте поперечный шаг и сектор каждого угла.')
    if(report.area<.05)warnings.add('Газон исключён полностью или слишком мал.')
    if(best.heads.some(h=>blocked.some(v=>intersects(h,v))))throw Error('Есть пересечение с защищённой областью.')
    const world=(h,i)=>({...h,overrun:report.marginReport.perHead[i],p:toWorld(h.p),start:mod(h.start+a),box:h.box?.map(toWorld),
      originalStart:h.originalStart==null?undefined:mod(h.originalStart+a),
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
