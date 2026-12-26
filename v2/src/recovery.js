// Fallback for difficult outlines. Compare actual sectors from different
// layouts. Never crop an arc to the lawn or ignore a protected boundary.
const CoverageRepair=(()=>{
  const G=typeof require==='function'?require('./geometry.js'):Geo
  const O=typeof require==='function'?require('./overrun.js'):Overrun
  const Grid=typeof require==='function'?require('./grid.js'):SprayGrid
  const {E,angle,mod,add,sub,mul,dist,next,bounds,lerp,contains,strict,sector,intersects}=G
  const off=s=>100*s.spill/s.area
  const missed=m=>m.heads.reduce((n,h)=>n+!h.incoming.length,0)
  const near=(a,b)=>(a.box||b.box) ? .35 : .49*Math.min(a.r,b.r)
  const hash=h=>[...h.p,h.start,h.arc,h.r,h.width||0].map(x=>Math.round(x*1000)).join('/')

  // Prefix sums of the change in loss caused by adding a head. They let
  // a complete arc or a rotated strip be evaluated in one pass over its rows.
  function field(p,holes,extent,sample){
    const map={extent},s=sample(p,holes,[],false,false,map)
    if(!s.total)return null
    const {nx,ny,mask,wet,full,step,x0,y0}=map,unit=100/s.total
    const weights=new Float32Array(wet.length+1),extra=new Int32Array(wet.length+1)
    const outside=new Float32Array(wet.length),nearest=O.meter(p)
    let out=0
    for(let i=0;i<wet.length;i++){
      if(mask[i])continue
      const x=x0+i%nx*step,y=y0+Math.floor(i/nx)*step
      if(!holes.length||!G.insideXY(x,y,p))outside[i]=nearest(x,y)
    }
    function item(h){
      const spans=[]
      let peak=0,lawn=0,spill=0
      Grid.intervals(map,h,(row,lo,hi)=>{
        if(lo>hi)return
        const a=row+lo,b=row+hi+1
        spans.push(a,b)
        for(let i=a;i<b;i++){
          if(mask[i])lawn++
          else {peak=Math.max(peak,outside[i]);spill++}
        }
      })
      return {h,spans:new Uint32Array(spans),peak,lawn:lawn*unit,spill:spill*unit}
    }
    function paint(node,k){
      const a=node.spans,round=node.h.arc===360
      for(let j=0;j<a.length;j+=2){
        for(let i=a[j];i<a[j+1];i++){
          if(!mask[i])out+=Number(!wet[i])-Number(!(wet[i]+k))
          wet[i]+=k
          if(round)full[i]+=k
        }
      }
    }
    function update(){
      for(let y=0;y<ny;y++){
        let w=0,u=0,i=y*nx
        extra[i]=weights[i]=0
        for(let x=0;x<nx;x++,i++){
          const n=wet[i]
          if(!mask[i]){if(!n)u++}
          else if(!n)w-=42
          else if(n===1)w-=full[i]?5:3
          else if(n===3)w+=.3
          else if(n>3)w+=n===4?.85:n===5?2:n===6?5:21
          weights[i+1]=w;extra[i+1]=u
        }
      }
    }
    function gain(node,limit){
      let sum=0,q=0
      const a=node.spans
      for(let j=0;j<a.length;j+=2){
        const i=a[j],k=a[j+1]
        sum+=weights[k]-weights[i];q+=extra[k]-extra[i]
      }
      return (sum+1.9*q)*unit+12*Math.min(q*unit,Math.max(0,(out+q)*unit-limit))
    }
    return {item,paint,update,gain,step}
  }

  // Sources are the existing corner, row and perimeter solutions, together
  // with safe settings at vertices and at regular intervals on both rims.
  function candidates(p,holes,blocked,base,variants,lib,map,series){
    const {fit,stripHead}=lib
    const pool=[],cached=new Map(),orig=new Set(base.heads.map(hash))
    const max=series==='Static'?3.7:10.7
    const min=series==='Static'?.9:3.075
    function addHead(h,force=false){
      if(!h||h.series!==series||h.arc===360&&(!strict(h.p,p)||h.role!=='Внутри'))return null
      const id=hash(h)
      if(cached.has(id))return cached.get(id)
      cached.set(id,null)
      if(!contains(h.p,p)||holes.some(q=>strict(h.p,q)))return null
      const node=map.item(h)
      if(!force&&(!node.lawn||node.peak>1.92||node.spill>Math.min(12,node.lawn*.65)))return null
      if(blocked.some(q=>intersects(h,q)))return null
      node.anchor=orig.has(id)
      cached.set(id,node);pool.push(node)
      return node
    }
    const original=base.heads.map(h=>addHead(h,true)).filter(Boolean)
    const starts=[]
    for(const v of variants.slice().sort((a,b)=>a.cost-b.cost).slice(0,52)){
      if(v.m.heads.length>Math.max(base.heads.length*2,24)||v.m.flags.length)continue
      const nodes=v.m.heads.map(h=>addHead(h)).filter(Boolean)
      if(nodes.length&&nodes.length===v.m.heads.length&&!v.m.bad&&!v.m.near)starts.push(nodes)
    }
    const [l,t,r,bottom]=bounds(p)
    function rays(q,start,arc,role,asks,corner){
      if(!contains(q,p)||arc<35||arc>315&&!corner)return
      const options=[]
      const width=Math.min(arc,series==='Static'?355:270)
      const low=series==='Static'?30:45
      const add=(a,w)=>{if(w>=low-E&&w<=width+3)options.push([mod(a),w])}
      add(start,width)
      for(const deg of (corner?[4,11,22,35,55]:[6,20,45])){
        add(start+deg,width-deg);add(start,width-deg)
        if(deg<35)add(start+deg,width-2*deg)
      }
      if(holes.length||width>175){
        for(const deg of [45,90,120,180]){
          add(start,deg);add(start+width-deg,deg)
        }
      }
      const radii=[...new Set(asks.filter(x=>x>min-.8&&x<max+.5).map(x=>Math.ceil((x-E)*100)/100))]
      if(!radii.length)radii.push(min)
      for(const [a,w] of options){
        let misses=0
        for(const d of radii){
          const h=fit({p:q,start:a,arc:w,role},d,series,[],max,d)
          if(!h||Math.abs(h.arc-w)>4||h.arc===360)continue
          if(!addHead(h)&&++misses>=3)break
        }
      }
    }
    const spans=series==='Static'?[.9,1.2,1.8,2.4,3,3.7]:[3.08,4.1,4.58,5.8,6.83,8.1]
    const anchors=[]
    for(const ring of [p,...holes]){
      for(let i=0;i<ring.length;i++){
        const a=ring[i],b=next(ring,i),c=ring[(i+ring.length-1)%ring.length]
        const d=dist(a,b),e=dist(a,c),start=angle(a,b),arc=mod(angle(a,c)-start)
        const outer=ring===p
        if(outer&&arc<132&&Math.min(d,e)>=min*.57&&!blocked.some(q=>strict(a,q)))anchors.push(a)
        if(!outer&&ring.length>9&&i%2)continue
        const loc=base.heads.filter(h=>dist(h.p,a)>.5).map(h=>dist(h.p,a)).sort((x,y)=>x-y)
        const aims=[d,e,...loc.slice(0,2),...spans]
        rays(a,start,arc,outer?'Угол':'Выемка',aims,true)
        for(const n of [2,3]){
          if(d/n<min*.74||n===3&&d<min*2.7)continue
          for(let k=1;k<n;k++)rays(lerp(a,b,k/n),start,180,'Край',[d/n,...spans.slice(0,5)],false)
        }
        // Corner strips can face along a short corridor on either side
        // of a bed. The reach and width shrink together by at most 25%.
        if(series==='MP'&&d>2.65){
          for(const k of new Set([.75,1,Math.min(1,Math.max(.75,d/4.5))])){
            addHead(stripHead('MP','RCS-515',a,start,1,k))
            addHead(stripHead('MP','LCS-515',b,start+180,-1,k))
            if(d>=6)addHead(stripHead('MP','SS-530',lerp(a,b,.5),start,1,k))
          }
        }
      }
    }
    if(series==='MP'&&holes.length){
      // Project each protected corner to the outer sides. This also
      // handles a narrow passage even when the main grid has no row there.
      for(const ring of holes){
        const [u,v,w,z]=bounds(ring)
        for(const [a,b] of [[[u,t],[w,t]],[[w,bottom],[u,bottom]],[[l,z],[l,v]],[[r,v],[r,z]]]){
          const d=dist(a,b),start=angle(a,b)
          if(!d)continue
          for(const q of [a,b,lerp(a,b,.5)])if(contains(q,p)&&G.boundary(q,p)){
            for(const k of new Set([.75,1,Math.min(1,Math.max(.75,d/4.5))])){
              addHead(stripHead('MP','RCS-515',q,start,1,k))
              addHead(stripHead('MP','LCS-515',q,start+180,-1,k))
              addHead(stripHead('MP','SS-530',q,start,1,k))
            }
          }
        }
      }
    }
    // Once a spot is chosen, add the exact throw up to its real neighbours.
    // The catalogue fit can switch model, never family or supply range.
    function extend(v,nodes){
      const h=v.h
      if(h.box)return
      const targets=nodes.map(w=>({w,d:dist(h.p,w.h.p)}))
        .filter(t=>t.w!==v&&t.d<=Math.min(max+E,h.r*1.35)&&t.d>=h.r*.61)
        .sort((a,b)=>a.d-b.d).slice(0,6)
      for(const {w,d} of targets){
        const t=mod(angle(h.p,w.h.p)-h.start)
        const left=t>h.arc&&t>(360+h.arc)/2?360-t:0
        const right=t>h.arc&&!left?t-h.arc:0
        if(left+right>36)continue
        const aims=[[h.start-left,h.arc+left+right]]
        if(left+right>E)aims.push([h.start-left+right,h.arc])
        for(const [a,arc] of aims){
          if(arc>270&&arc!==360&&series==='MP')continue
          const g=fit({p:h.p,role:h.role,start:mod(a),arc},d,series,[],max,d)
          if(g&&sector(g,w.h.p))addHead(g)
        }
      }
    }
    return {pool,anchors,original,starts,extend}
  }

  // A new combination gets a fresh neighbour graph. Connect consecutive
  // heads on a boundary, then the closest visible positions across it.
  function topology(p,holes,blocked,nodes,anchors,audit){
    const heads=nodes.map(v=>({...v.h})),links=[],seen=new Set()
    const counts=heads.map(()=>0)
    function link(i,j){
      const key=Math.min(i,j)*1000+Math.max(i,j)
      if(i===j||seen.has(key))return
      for(const [a,b] of [[i,j],[j,i]])if(heads[a].arc===360&&!sector(heads[a],heads[b].p))return
      seen.add(key);links.push([i,j]);counts[i]++;counts[j]++
    }
    function visible(i,j){
      const a=heads[i].p,b=heads[j].p
      for(let k=1;k<10;k++){
        const q=lerp(a,b,k/10)
        if(!contains(q,p)||blocked.some(h=>strict(q,h)))return false
      }
      return true
    }
    for(const ring of [p,...holes]){
      const ids=[]
      heads.forEach((h,i)=>{
        const k=ring.findIndex((a,k)=>G.dseg(h.p,a,next(ring,k))<1e-5)
        if(k!==-1)ids.push({i,key:k+dist(ring[k],h.p)/dist(ring[k],next(ring,k))})
      })
      ids.sort((a,b)=>a.key-b.key)
      ids.forEach(({i},k)=>{
        const j=next(ids,k).i
        if(visible(i,j)&&dist(heads[i].p,heads[j].p)<=1.6*Math.max(heads[i].r,heads[j].r))link(i,j)
      })
    }
    heads.forEach((h,i)=>{
      const ids=heads.map((g,j)=>({j,d:dist(h.p,g.p)})).filter(v=>v.j!==i)
      for(const {j,d} of ids.sort((a,b)=>a.d-b.d)){
        if(counts[i]>=(h.arc===360?3:2))break
        if(d>1.6*Math.max(h.r,heads[j].r))break
        if(visible(i,j))link(i,j)
      }
    })
    for(let i=0;i<heads.length;i++){
      heads[i].need=links.reduce((n,[x,y])=>x===i||y===i?Math.max(n,dist(heads[x].p,heads[y].p)):n,0)
    }
    const bad=anchors.filter(a=>!heads.some(h=>dist(h.p,a)<.36||sector(h,a))).length
    const m={heads,links,bad,flags:[],style:holes.length?'По краям газона и защищённых мест':'Периметр с разными радиусами'}
    Object.assign(m,audit(m))
    return m
  }

  function search(p,holes,blocked,base,stats,variants,lib){
    const {fit,sample,audit,limit}=lib
    if(!base.heads.length||base.round||base.heads.length>32||p.length>40||
       holes.length>5||holes.some(q=>q.length>24)||stats.area<2||stats.area>920)return []
    const series=base.heads[0].series
    if(series==='Rotor'||base.heads.some(h=>h.series!==series))return []
    const map=field(p,holes,series==='Static'?5:10.7,sample)
    if(!map)return []
    const {pool,original,starts,anchors,extend}=candidates(p,holes,blocked,base,variants,lib,map,series)
    if(!pool.length)return []
    const results=[],seen=new Set()
    const pins=original.filter(v=>v.h.tip)
    const maxCount=Math.ceil(base.heads.length*(holes.length?1.8:1.28))+2
    const consider=nodes=>{
      if(!nodes.length||nodes.length>maxCount)return
      if(pins.some(v=>!nodes.includes(v)))return
      const key=nodes.map(v=>hash(v.h)).sort().join('|')
      if(seen.has(key))return
      seen.add(key)
      const m=topology(p,holes,blocked,nodes,anchors,audit)
      if(m.bad||m.near>base.near||m.unpaired>base.unpaired+Number(base.bad>0||off(stats)>limit)||m.missing>base.missing+2||
         missed(m)>missed(base)+2)return
      if(m.heads.some(h=>h.arc===360&&h.neighbours.some(i=>!sector(h,m.heads[i].p))))return
      const s=sample(p,holes,m.heads,false)
      if(s.coverage<Math.min(stats.coverage,95)-1||s.peak>7||s.single>Math.max(9,stats.single+2))return
      const cost=14*(100-s.coverage)+1.4*s.single+1.5*s.singleFull+.13*s.excess+off(s)+
        14*Math.max(0,off(s)-limit)+m.heads.length*2+20*missed(m)+m.broken.length*.5+m.neither*1.7+
        12*Math.max(0,...nodes.map(v=>v.peak-.48))
      results.push({m,cost})
    }
    function run(start,goal,weight,reach,must=32,cap=maxCount,light=false,keepCorners=false){
      const nodes=start.slice()
      const fixed=new Set()
      if(keepCorners)for(const v of pins)if(!nodes.includes(v))nodes.push(v)
      if(keepCorners)for(const v of nodes)if(v.h.tip)fixed.add(v)
      for(const v of nodes)map.paint(v,1)
      function pick(old,anchor){
        map.update()
        const need=nodes.filter((v,i)=>!nodes.some((w,j)=>i!==j&&sector(w.h,v.h.p)))
        const corners=anchors.filter(q=>!nodes.some(v=>dist(v.h.p,q)<.1))
        let best=null,loss=anchor?Infinity:0
        for(const v of pool){
          const h=v.h
          if(anchor&&dist(anchor,h.p)>.1)continue
          if(keepCorners&&h.arc===360)continue
          if(old&&dist(old.h.p,h.p)>Math.max(3,old.h.r*1.15))continue
          let cost=map.gain(v,goal)+weight+.4*v.spill+reach*Math.max(0,v.peak-.42)+
            (h.bar===3?.08:0)-(v.anchor?.16:0)
          if(!anchor&&cost>loss+need.length*must+corners.length*8+8)continue
          let hit=0,mutual=0,clash=false
          for(const w of nodes){
            if(dist(w.h.p,h.p)<near(w.h,h)){clash=true;break}
            if(sector(w.h,h.p)){hit++;if(sector(h,w.h.p))mutual++}
          }
          if(clash)continue
          for(const w of need)if(sector(h,w.h.p))cost-=must
          for(const q of corners)if(dist(q,h.p)<.1)cost-=8
          if(nodes.length&&!hit)cost+=light?17:must*.75
          cost-=Math.min(3,mutual)*(light?.45:must>40?1.8:1.05)
          if(cost<loss){best=v;loss=cost}
        }
        if(best){nodes.push(best);map.paint(best,1)}
        return !!best
      }
      if(!nodes.length||keepCorners)for(const q of anchors){
        if(!nodes.some(v=>dist(v.h.p,q)<.1))pick(null,q)
      }
      for(let pass=0;pass<4;pass++){
        const before=nodes.slice()
        if(!light)for(const v of nodes)extend(v,nodes)
        for(const v of before){
          if(!nodes.includes(v)||fixed.has(v))continue
          const i=nodes.indexOf(v)
          nodes.splice(i,1);map.paint(v,-1)
          pick(v,keepCorners?anchors.find(q=>dist(v.h.p,q)<.1):null)
        }
        while(nodes.length<cap&&pick()){}
        consider(nodes)
        if(before.length===nodes.length&&before.every(v=>nodes.includes(v)))break
      }
      for(const v of nodes)map.paint(v,-1)
    }
    run(original,limit-.55,3.4,11,30,maxCount,true)
    run([],limit-1,4.1,14,30,maxCount,true)
    run(original,limit-.55,3.4,11)
    run([],limit-1,4.1,14)
    const alt=starts.find(a=>a.length<=maxCount&&a.some(v=>!v.anchor))
    if(alt)run(alt,limit-1.6,3,16)
    run(original,limit-1,4.4,22,65,Math.min(maxCount,base.heads.length+1))
    if(!results.some(x=>!missed(x.m)&&!x.m.unpaired&&x.m.neither<=base.neither+1))run([],limit-.9,3.8,24,76)
    if(!results.some(x=>!missed(x.m)&&!x.m.unpaired&&x.m.neither<=base.neither+1&&x.cost<50)){
      run([],limit-1,4,14,55,maxCount,false,true)
      run(original,limit-1.6,3,18,42,maxCount,false,true)
    }
    const selected=[],stamps=new Set()
    for(const {m} of results.sort((a,b)=>a.cost-b.cost)){
      const stamp=m.heads.length+'|'+m.neither+'|'+m.unpaired+'|'+missed(m)+'|'+m.broken.length
      if(stamps.has(stamp))continue
      selected.push(m);stamps.add(stamp)
      if(selected.length===7)break
    }
    return selected
  }
  return {search}
})()
if(typeof module!=='undefined')module.exports=CoverageRepair
