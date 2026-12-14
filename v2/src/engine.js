const Irrigation=(()=>{
  const G=typeof require==='function'?require('./geometry.js'):Geo
  const C=typeof require==='function'?require('./catalog.js'):Catalog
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
  function quad(p,target){
    const m=nodes(),[a,b,c,d]=p
    const nx=ceil(Math.max(dist(a,b),dist(d,c))/target),ny=ceil(Math.max(dist(b,c),dist(a,d))/target)
    if((nx+1)*(ny+1)>cap)return null
    const at=(i,j)=>lerp(lerp(a,b,i/nx),lerp(d,c,i/nx),j/ny)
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
  function irregular(poly,holes,target){
    const m=nodes()
    for(let ring of [poly,...holes]){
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
  function nozzles(m,series,blocked,softLimit){
    const needs=m.points.map(()=>0)
    m.links.forEach(([i,j])=>{let d=dist(m.points[i].p,m.points[j].p);needs[i]=Math.max(needs[i],d);needs[j]=Math.max(needs[j],d)})
    const heads=[],ids=[],flags=[]
    let bad=m.bad
    for(let i=0;i<m.points.length;i++){
      const pos=m.points[i],need=needs[i]
      if(need<E){bad++;continue}
      let arc=pos.arc
      if(arc<90&&series==='MP'&&arc>=45&&(arc<82||need<4.1))arc=pos.arc
      else if(arc<90)arc=90
      else if(arc>270&&arc<360)arc=360
      let start=mod(pos.start-(arc-pos.arc)/2)
      const options=C.options(arc,series).sort((a,b)=>a.nominal-b.nominal||a.flow-b.flow)
      let best=null,bestScore=Infinity
      for(let item of options){
        if(item.name==='MP-CORNER'&&arc>=90)continue
        const max=Math.min(item.nominal,softLimit)
        if(max<item.min-E)continue
        let r=Math.max(item.min,Math.min(max,Math.ceil((need-1e-7)*100)/100))
        let h={...pos,...item,r,start,arc,need}
        const allowed=h=>!blocked.some(p=>intersects(h,p))
        if(!allowed(h)){
          if(!allowed({...h,r:item.min}))continue
          let lo=item.min,hi=r
          for(let j=0;j<17;j++){const mid=(lo+hi)/2;if(allowed({...h,r:mid}))lo=mid;else hi=mid}
          h.r=Math.floor(lo*100)/100
          if(h.r<item.min-E)continue
        }
        const score=1000*Math.max(0,need-h.r)+Math.max(0,h.r-need)+item.nominal*.003
        if(score<bestScore){bestScore=score;best=h}
      }
      if(!best){bad++;continue}
      if(pos.arc<45||arc-pos.arc>12)flags.push('Угол выходит за диапазон выбранного сопла.')
      ids[i]=heads.length;heads.push(best)
    }
    const links=m.links.map(([i,j])=>[ids[i],ids[j]]).filter(([i,j])=>i!=null&&j!=null)
    return {heads,links,bad,style:m.style,flags}
  }
  function strip(p,blocked){
    if(p.length!==4||Math.abs(p[2][0]-p[1][0])>.025||Math.abs(p[3][0])>.025||Math.abs(p[2][1]-p[3][1])>.025)return null
    const length=p[1][0],width=(p[2][1]+p[3][1])/2
    if(length<4||width>1.8||length/width<2.5)return null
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
      if(i<j&&d<.49*Math.min(h.r,g.r)&&!h.box)near++
    }
    m.broken=[]
    for(let [i,j] of links){
      const h=heads[i],g=heads[j]
      h.neighbours.push(j);g.neighbours.push(i)
      if(!g.incoming.includes(i)||!h.incoming.includes(j))m.broken.push([i,j])
    }
    heads.forEach(h=>{
      if(!h.incoming.length&&!(h.arc>=30&&h.arc<=60||h.box))missing++
      if(!h.box&&h.arc>60&&h.neighbours.length<(h.role==='Внутри'?3:2))unpaired++
    })
    return {missing,near,unpaired}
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
    let total=0,dry=0,double=0,off=0,dots=[]
    for(let i=0;i<mask.length;i++){
      if(mask[i]){
        total++
        if(!wet[i]){
          dry++
          if(fine&&dots.length<2000)dots.push([x0+i%nx*step,y0+Math.floor(i/nx)*step])
        }
        if(wet[i]>=2)double++
      }else if(wet[i])off++
    }
    return {total,area:voids.length?total*a:Math.abs(area(p)),dry:dry*a,spill:off*a,
      coverage:total?100*(total-dry)/total:0,overlap:total?100*double/total:0,dots,step}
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
      if(!pos.along||pos.along.some(i=>i<0))continue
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
      if(w<1.08||w>1.5+E)continue
      const project=q=>rot(sub(q,left),-a*rad)
      const flat=p.map(project),end=flat[(i+2)%p.length],begin=flat[(i+p.length-1)%p.length]
      if(Math.abs(begin[0])>.15||Math.abs(end[0]-w)>.15)continue
      const depth=Math.min(begin[1],end[1])
      if(depth<5)continue
      const leftAt=x=>lerp(left,p[(i+p.length-1)%p.length],x/begin[1])
      const rightAt=x=>lerp(right,p[(i+2)%p.length],x/end[1])
      const width=Math.max(w,dist(leftAt(depth),rightAt(depth)))
      if(width>1.5+E)continue
      const length=depth-.7,head=strip([[0,0],[length,0],[length,width],[0,width]],[])
      if(!head)continue
      const row=C.strips.find(o=>o.bar===head.heads[0].bar)
      head.heads=head.heads.map((h,j,arr)=>{
        const pos=h.p[1]?leftAt(h.p[0]):rightAt(h.p[0])
        // The last side nozzle continues past the cut into the main lawn.
        if(j===arr.length-1){
          h={...h,sku:'MP-SS-530',name:'MP-SS-530',flow:row.side,role:'Середина полосы',length:row.l*2,
            box:h.box.map(([x,y])=>[x===length?x+row.l:x,y])}
        }
        const back=q=>add(pos,rot(sub(q,h.p),(a+90)*rad))
        return {...h,p:pos,box:h.box.map(back),start:mod(h.start+a+90)}
      })
      if(head.heads.some(h=>!contains(h.p,p)||blocked.some(q=>intersects(h,q))))continue
      let rest=[leftAt(depth),rightAt(depth)]
      for(let j=2;j<p.length;j++){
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
    return {...m,style:'Полоса и периметр',heads:[...band.heads,...m.heads],links:[...band.links,...m.links.map(e=>e.map(i=>i+offset))]}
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
      const norm=Math.max(s.area,1),n=m.heads.length
      const cost=n*1.9+8*m.near+7*m.unpaired+19*m.broken.length+50*m.missing+25*m.bad+
        (100-s.coverage)*29+Math.max(0,95-s.overlap)*.25+(convex?96:175)*s.spill/norm+
        (m.heads[0]?.series==='MP800'?1.5:0)+m.flags.length*6
      variants.push({m,cost,off:s.spill,dry:s.dry})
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
      for(let target of levels){
        if(Math.abs(area(p))/(target*target)>cap)continue
        const candidates=convex?[quad(p,target)]:[...(axes?[orthogonal(p,voids,target)]:[]),irregular(p,voids,target)]
        if(limbPair){
          const {rest,head}=limbPair
          for(let ring of [rest,simplify(rest,.6),simplify(rest,1.1),simplify(rest,1.6)]){
            const sub=irregular(ring,[],target)
            if(inLawn(sub,p,voids)){
              for(let family of ['MP','MP800']){
                consider(join(head,nozzles(sub,family,blocked,target)))
                consider(join(head,nozzles(sub,family,blocked,10.7)))
              }
            }
          }
        }
        if(!convex&&!voids.length&&p.length>4&&p.length<55){
          let simple=simplify(p,Math.min(target*.32,1.75))
          if(simple.length<p.length){
            const right=simple.length===4&&simple.every((q,i)=>mod(angle(q,simple[(i+3)%4])-angle(q,next(simple,i)))<165)
            const reduced=right?quad(simple,target):irregular(simple,[],target)
            snapToLawn(reduced,p)
            if(inLawn(reduced,p,voids)){
              reduced.style='Периметр с короткими уступами'
              candidates.push(reduced)
            }
          }
        }
        for(const m of candidates){
        if(!m||m.points.length>cap)continue
        for(const family of ['MP','MP800']){
          if(target>6.7&&family==='MP800'&&Math.min(r-l,b-t)>6.7)continue
          consider(nozzles(m,family,blocked,10.7))
          if(!convex)consider(nozzles(m,family,blocked,target))
          }
        }
      }
    }
    if(opt.lessSpill&&best){
      const base=variants.find(q=>q.m===best)
      const alt=variants.filter(q=>q.m.heads.length<=Math.ceil(best.heads.length*1.35)&&q.dry<=base.dry+E&&q.m.broken.length<=best.broken.length&&q.m.missing<=best.missing&&q.m.near<=best.near&&q.m.bad<=best.bad&&q.off<base.off-E)
        .sort((a,b)=>a.off-b.off||a.cost-b.cost)[0]
      if(alt){
        const old=sample(p,voids,best.heads,true),now=sample(p,voids,alt.m.heads,true)
        if(now.dry<=old.dry+E&&now.spill<old.spill-E)best=alt.m
      }
    }
    if(!best)best={heads:[],links:[],broken:[],near:0,unpaired:0,missing:0,bad:1,flags:[],style:'Без расстановки'}
    const report=sample(p,voids,best.heads,true)
    const warnings=new Set(best.flags)
    if(!best.heads.length)warnings.add('Нет подходящей расстановки. Проверьте масштаб и границы.')
    if(best.bad)warnings.add('Для части позиций нет подходящих сопел с учётом ограничений.')
    if(best.missing)warnings.add('Без входящего полива — '+best.missing+'.')
    if(best.broken.length)warnings.add('Нет взаимного долива у пар — '+best.broken.length+'.')
    if(best.near)warnings.add('Проверьте слишком близкие пары — '+best.near+'.')
    if(best.unpaired)warnings.add('Недостаточно соседей у '+best.unpaired+' позиций.')
    if(report.dry>0)warnings.add('На газоне есть непокрытые участки.')
    if(report.spill<=report.area*.2&&report.spill>Math.max(.08,report.area*.003))warnings.add('Часть полива выходит за контур.')
    if(report.spill>report.area*.2&&report.area>.05)warnings.add('За контуром поливается площадь больше 20% площади газона. Проверьте границы и отметьте места, которые должны остаться сухими.')
    if(!convex&&best.style!=='Сетка по контуру')warnings.add('Сложный контур. Проверьте поперечный шаг и сектор каждого угла.')
    if(report.area<.05)warnings.add('Газон исключён полностью или слишком мал.')
    if(best.heads.some(h=>blocked.some(v=>intersects(h,v))))throw Error('Есть пересечение с защищённой областью.')
    const world=h=>({...h,p:toWorld(h.p),start:mod(h.start+a),box:h.box?.map(toWorld)})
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
  return {design,zones,auditLinks,sample}
})()
if(typeof module!=='undefined')module.exports=Irrigation
