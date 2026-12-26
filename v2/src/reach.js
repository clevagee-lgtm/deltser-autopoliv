// Variable-pitch layouts on irregular lawns. Work in the same metric frame
// as the main solver. Input is the traced perimeter, never reference heads.
const AdaptiveLawn=(()=>{
  const G=typeof require==='function'?require('./geometry.js'):Geo
  const O=typeof require==='function'?require('./overrun.js'):Overrun
  const {E,rad,angle,dist,mod,next,lerp,sector,contains,intersects,bounds}=G
  const delta=a=>mod(a+180)-180
  const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x))
  const prev=(p,i)=>p[(i+p.length-1)%p.length]

  // A large tangent disc on the broad part of a lawn should not dictate
  // the pitch at the tip. Estimate the local width from nearby clearances.
  function survey(p){
    const [l,t,r,b]=bounds(p),step=Math.max(.21,Math.max(r-l,b-t)/52)
    const discs=[],clearance=O.meter(p)
    for(let x=l+step/2;x<r;x+=step)for(let y=t+step/2;y<b;y+=step){
      const q=[x,y]
      if(!G.insideXY(x,y,p))continue
      const c=clearance(x,y)
      if(c>=1)discs.push({p:q,c})
    }
    discs.sort((a,b)=>b.c-a.c)
    const cores=[]
    for(const d of discs)if(cores.every(v=>dist(v.p,d.p)>v.c*.44))cores.push(d)
    function width(q){
      let w=0
      for(const d of cores){
        if(2*d.c<w)break
        w=Math.max(w,2*d.c-.9*Math.max(0,dist(q,d.p)-d.c))
      }
      return w
    }
    return {discs,width}
  }

  // Fix corners first. Integrate 1/pitch along the actual boundary between
  // two corners and divide this integral, not the chord, into equal parts.
  function chains(p,ends,field,turn,limit){
    const corners=[]
    for(let i=0;i<p.length;i++){
      const q=p[i],a=prev(p,i),b=next(p,i)
      const change=delta(angle(q,b)-angle(a,q))
      const end=ends.find(e=>e.i===i||(e.i+1)%p.length===i)
      if(!end&&Math.abs(change)<turn)continue
      if(!end&&dist(q,a)<.65&&Math.abs(change)<Math.abs(delta(angle(a,q)-angle(prev(p,(i+p.length-1)%p.length),a))))continue
      if(!end&&dist(q,b)<.65&&Math.abs(change)<=Math.abs(delta(angle(b,next(p,(i+1)%p.length))-angle(q,b))))continue
      corners.push(i)
    }
    if(corners.length<2)return []
    return corners.map((i,k)=>{
      const points=[{p:p[i],step:0}],last=next(corners,k)
      let sum=0
      for(let j=i;j!==last;j=(j+1)%p.length){
        const a=p[j],b=next(p,j),d=dist(a,b),n=Math.ceil(d/.45)
        for(let t=1;t<=n;t++){
          const local=field.width(lerp(a,b,(t-.5)/n))
          const pitch=clamp(local*.9,3.15,limit)
          sum+=d/n/pitch
          points.push({p:lerp(a,b,t/n),step:sum})
        }
      }
      return {i,points,sum}
    })
  }
  function distribute(chains,scale,ends,limit){
    const ring=[]
    for(const {i,points,sum} of chains){
      const count=Math.max(1,Math.ceil(dist(points[0].p,points.at(-1).p)/limit-E),Math.round(sum/scale))
      ring.push({p:points[0].p,vertex:i})
      for(let j=1;j<count;j++){
        const t=j*sum/count,k=points.findIndex(v=>v.step>=t)
        const a=points[k-1],b=points[k]
        ring.push({p:lerp(a.p,b.p,(t-a.step)/(b.step-a.step))})
      }
    }
    // A corner strip already covers the last few metres. Avoid putting a
    // radial nozzle in that narrow patch; move the station to the shoulder.
    for(const end of ends)if(end.w<2-E){
      for(const [q,side] of [[end.a,-1],[end.b,1]]){
        const j=ring.findIndex(h=>dist(h.p,q)<E)
        if(j<0)continue
        const id=(j+side+ring.length)%ring.length
        let h=ring[id]
        if(h.vertex!=null||dist(h.p,q)>4.15)continue
        let far=ring[(id+side+ring.length)%ring.length]
        if(far.vertex==null&&dist(far.p,q)<6.35){
          ring.splice(id,1)
          h=far
          far=ring[(ring.indexOf(h)+side+ring.length)%ring.length]
        }
        const path=chains.find(c=>dist(side<0?c.points.at(-1).p:c.points[0].p,q)<E)
        if(!path)continue
        const list=side<0?path.points.slice().reverse():path.points
        const index=list.findIndex(w=>dist(w.p,q)>4.49)
        if(index>0&&dist(list[index].p,far.p)>2.6)h.p=lerp(list[index-1].p,list[index].p,
          (4.49-dist(list[index-1].p,q))/(dist(list[index].p,q)-dist(list[index-1].p,q)))
      }
    }
    return ring
  }

  function centres(ring,field,limit){
    const chosen=[],floor=limit>11?5.3:3.25
    for(let i=0;i<6;i++){
      let best=null,score=0
      for(const d of field.discs){
        if(d.c<floor)break
        if(chosen.some(q=>dist(q.p,d.p)<Math.min(limit,1.7*d.c)))continue
        let near=Infinity
        for(const q of ring)near=Math.min(near,dist(q.p,d.p))
        const value=Math.min(near,1.25*d.c)+.52*d.c
        if(value>score){score=value;best=d}
      }
      if(!best)break
      chosen.push(best)
    }
    return chosen
  }
  function directions(ring,p,i){
    const h=ring[i],q=h.p,after=next(ring,i).p,before=prev(ring,i).p
    const s=angle(q,after),end=angle(q,before)
    let j=h.vertex
    if(j==null)j=p.findIndex((a,j)=>G.dseg(q,a,next(p,j))<E)
    const a=j<0?s:angle(q,next(p,j)),b=j<0?end:angle(q,h.vertex==null?p[j]:prev(p,j))
    return {s,e:s+mod(end-s),a:s+delta(a-s),b:s+mod(end-s)+delta(b-end)}
  }
  function layout(ring,inner,p,ends,family,fit,stripHead,blocked){
    const heads=[],links=[],max=family==='Rotor'?14.3:10.7
    for(let i=0;i<ring.length;i++){
      const h=ring[i],q=h.p,d=directions(ring,p,i),a=prev(ring,i).p,b=next(ring,i).p
      const need=Math.max(dist(q,a),dist(q,b)),arc=d.b-d.a
      const end=ends.find(e=>h.vertex!=null&&(e.i===h.vertex||(e.i+1)%p.length===h.vertex))
      const first=end&&end.i===h.vertex
      if(end&&end.w<2-E){
        if(family!=='MP')return
        const side=first?-1:1,normal=angle(end.a,end.b)+90
        const along=angle(q,first?a:b)
        // Keep the opposite corner within the strip when the end is
        // narrower than its width. Shorten only the perpendicular strip.
        const across=end.w<=1.5&&side*delta(along-normal)<0
        const dir=normal+(across?0:clamp(delta(along-normal),-18,18))
        const factor=across?clamp((end.w+.06)/1.5,.75,1):1
        const g=stripHead('MP',first?'LCS-515':'RCS-515',q,dir,side,factor)
        if(blocked.some(poly=>intersects(g,poly)))return
        heads.push({...g,tip:true,bank:true})
      }else{
        const short=end&&end.w>=2.5-E,role=arc>185?'Выемка':arc<175?'Угол':'Край'
        const orig={p:q,start:d.s,arc:clamp(d.e-d.s,family==='Rotor'?40:45,270),role}
        if(arc>275||arc<38)return
        const g=fit(orig,need,short?'ShortMP':family,blocked,max)
        if(!g)return
        heads.push({...g,originalStart:mod(d.a),originalArc:arc})
        h.d=d;h.short=short
      }
      links.push([i,(i+1)%ring.length])
    }
    for(const v of inner){
      const k=heads.length
      const near=ring.map((h,i)=>({i,d:dist(v.p,h.p),a:angle(v.p,h.p)}))
        .filter(({i,d})=>!heads[i].box&&d<=v.c*1.55&&[.25,.5,.75].every(t=>contains(lerp(v.p,ring[i].p,t),p)))
        .sort((a,b)=>a.d-b.d)
      const selected=[]
      for(const w of near){
        if(selected.every(z=>Math.abs(delta(w.a-z.a))>=53))selected.push(w)
        if(selected.length>=4)break
      }
      if(selected.length<3)return
      const need=Math.max(...selected.map(w=>w.d))
      const h=fit({p:v.p,start:0,arc:360,role:'Внутри'},need,family,blocked,max,v.c)
      if(!h)return
      heads.push(h)
      for(const w of selected)links.push([k,w.i])
    }
    return {heads,links,bad:0,flags:[],style:'От углов с переменным шагом'}
  }

  // During the search remove just one sprinkler from a coarse count map.
  // Prefix sums per scanline then give the marginal value of any trial
  // sector, including the union of spill outside the lawn. The final
  // measurements are independent and use the engine's ordinary fine grid.
  function grid(p,limit,budget){
    const [l,t,r,b]=bounds(p)
    const step=Math.max(.095,Math.sqrt(Math.abs(G.area(p))/8300),(Math.max(r-l,b-t)+2*limit)/340)
    const x0=l-limit-step/3,y0=t-limit-step/3
    const nx=Math.ceil((r-l+2*limit)/step)+2,ny=Math.ceil((b-t+2*limit)/step)+2
    const size=nx*ny,wet=new Int16Array(size),full=new Int16Array(size),mask=new Uint8Array(size)
    const weight=new Float64Array(size),extra=new Int32Array(size),depth=new Float32Array(size)
    const nearest=O.meter(p)
    let total=0,off=0
    for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
      if(G.insideXY(x0+i*step,y0+j*step,p)){mask[j*nx+i]=1;total++}
      else{
        const distance=nearest(x0+i*step,y0+j*step)
        depth[j*nx+i]=budget?Math.max(0,distance-.28)+8*Math.max(0,distance-.46)**2+2000*Math.max(0,distance-1.75)**2:
          Math.max(0,distance-.2)+2000*Math.max(0,distance-.37)**2+(distance>.48?90:0)
      }
    }
    const unit=100/total
    // Intersect the disk with two radial half planes. A reflex sector
    // takes the union instead of the intersection.
    // Each adjustment cycle reuses the same physical trial sectors.
    // Store their scanlines in a single buffer for this layout. A trial
    // stores only two offsets and never escapes into a saved project.
    let lines=new Uint32Array(65536),used=0
    function scan(h,change){
      const x=(h.p[0]-x0)/step,y=(h.p[1]-y0)/step,r=h.r/step
      const a=h.start*rad,b=(h.start+h.arc)*rad
      const u=Math.cos(a),v=Math.sin(a),w=Math.cos(b),z=Math.sin(b)
      let row
      function span(lo,hi){
        if(lo>hi)return
        if(change){
          for(let k=row+lo;k<=row+hi;k++){
            if(!mask[k]&&wet[k]===(change>0?0:1))off+=change
            wet[k]+=change
            if(h.arc===360)full[k]+=change
          }
        }else{
          if(used===lines.length){
            const more=new Uint32Array(lines.length*2)
            more.set(lines);lines=more
          }
          lines[used++]=row+lo
          lines[used++]=row+hi+1
        }
      }
      for(let j=Math.ceil(y-r);j<=y+r;j++){
        row=j*nx
        const dy=j-y,dx=Math.sqrt(Math.max(0,r*r-dy*dy)),lo=Math.ceil(x-dx),hi=Math.floor(x+dx)
        if(h.arc===360){span(lo,hi);continue}
        let a1=lo,a2=hi,b1=lo,b2=hi
        if(v>E)a2=Math.min(hi,Math.floor(x+dy*u/v+E))
        else if(v< -E)a1=Math.max(lo,Math.ceil(x+dy*u/v-E))
        else if(u*dy< -E)a2=lo-1
        if(z>E)b1=Math.max(lo,Math.ceil(x+dy*w/z-E))
        else if(z< -E)b2=Math.min(hi,Math.floor(x+dy*w/z+E))
        else if(w*dy>E)b2=lo-1
        if(h.arc<=180)span(Math.max(a1,b1),Math.min(a2,b2))
        else if(a2<b1||b2<a1){span(a1,a2);span(b1,b2)}
        else span(Math.min(a1,b1),Math.max(a2,b2))
      }
    }
    function project(heads){
      const ids=new Uint32Array(heads.length+1)
      for(let i=0;i<heads.length;i++){
        ids[i]=used;scan(heads[i],0)
      }
      ids[heads.length]=used
      return ids
    }
    function read(ids,i){
      let value=0,e=0
      for(let j=ids[i];j<ids[i+1];j+=2){
        const l=lines[j],r=lines[j+1]
        value+=weight[r]-weight[l]
        e+=extra[r]-extra[l]
      }
      return {value:value*unit,off:(e+off)*unit}
    }
    function put(h,change){
      if(!h.box){scan(h,change);return}
      const [a,b,c,d]=bounds(h.box)
      for(let j=Math.ceil((b-y0)/step);j<=(d-y0)/step;j++)for(let i=Math.ceil((a-x0)/step);i<=(c-x0)/step;i++){
        const k=j*nx+i
        if(!G.insideXY(x0+i*step,y0+j*step,h.box)&&!G.boundary([x0+i*step,y0+j*step],h.box))continue
        if(!mask[k]&&wet[k]===(change>0?0:1))off+=change
        wet[k]+=change
      }
    }
    function prepare(h,radius){
      const x=(h.p[0]-x0)/step,y=(h.p[1]-y0)/step,r=radius/step
      const left=Math.floor(x-r),right=Math.floor(x+r)
      for(let j=Math.ceil(y-r);j<=y+r;j++){
        let value=0,e=0
        const base=j*nx
        weight[base+left]=extra[base+left]=0
        for(let i=left;i<=right;i++){
          const k=base+i,n=wet[k]
          if(!mask[k]){if(!n){e++;value+=depth[k]}}
          else if(!n)value+=h.arc===360?-21:-23
          else if(n===1)value+=full[k]?-4.1:-2.1
          else value+=n===2?-.07:n===3?.32:n===4?.96:n===5?2:5
          weight[k+1]=value;extra[k+1]=e
        }
      }
    }
    return {put,prepare,project,read,reset(){wet.fill(0);full.fill(0);off=0;used=0}}
  }

  function bearings(d){
    if(!d)return [[0,360]]
    const {a,b,s,e}=d,options=[]
    const add=(x,y)=>{
      if(y-x>=40&&y-x<=279&&!options.some(([start,arc])=>Math.abs(start-x)<.4&&Math.abs(start+arc-y)<.4))
        options.push([x,Math.min(270,y-x)])
    }
    add(a,b);add(s,e);add(s,b);add(a,e)
    add((s+a)/2,(e+b)/2)
    for(const t of [2,5,10,18]){
      add(a+t,b);add(a,b-t);add(a+t,b-t)
      add(s+t,e);add(s,e-t)
      if(t<=10){add(s-t,e);add(s,e+t)}
    }
    if(b-a<110){
      for(const x of [a,b-90,s,e-90,(a+b-90)/2])add(x,x+90)
    }
    if(b-a>120&&b-a<235){
      for(const w of [90,110,135,155]){
        if(w>=b-a-12)continue
        add(a,a+w);add(b-w,b)
        add(s,s+w);add(e-w,e)
      }
    }
    return options
  }
  function adjust(m,ring,map,blocked,fit,limit,shield,cycles){
    const {heads,links}=m
    map.reset()
    heads.forEach(h=>map.put(h,1))
    const plans=heads.map((h,i)=>{
      if(h.box)return
      const neighbours=links.flatMap(([a,b])=>i===a?[b]:i===b?[a]:[])
      const d=ring[i]?.d,short=ring[i]?.short,rotor=h.series==='Rotor'
      const max=short?4.3:rotor?14.3:h.arc===360?9.1:10.7
      const radii=new Set([h.r])
      const close=heads.map((g,j)=>({j,r:dist(h.p,g.p),a:mod(angle(h.p,g.p)),linked:neighbours.includes(j)}))
        .filter(v=>v.j!==i&&v.r<=max+1.2).sort((a,b)=>a.r-b.r)
      const need=Math.max(...neighbours.map(j=>dist(h.p,heads[j].p)))
      h.need=need
      for(const v of close.slice(0,6))radii.add(Math.ceil((v.r-E)*100)/100)
      for(const r of rotor?[3.5,4.5,5.5,6.5,7.1,8.1,8.6,9.4,10.2,11.2,12.3,13.1,14.3]:
        [3.08,3.5,4.1,4.3,4.6,5,5.4,5.8,6.1,6.4,6.83,7.6,8.4,9.1,9.8,10.7])if(r<=max&&r<=Math.max(need*1.32,6.1))radii.add(r)
      const trials=[h],keys=new Set(),cache=new Map()
      for(const [start,arc] of bearings(d)){
        if(!rotor&&arc<45)continue
        for(const r of radii){
          if(r>max+E)continue
          const id=arc+'|'+r
          if(!cache.has(id))cache.set(id,fit({p:h.p,role:h.role,start:0,arc},need,short?'ShortMP':h.series,[],max,r))
          const picked=cache.get(id)
          if(!picked||picked.arc===360&&d||picked.arc-arc>12)continue
          const g={...picked,start:mod(picked.start+start)}
          const key=g.r+'|'+g.start+'|'+g.arc
          if(keys.has(key)||blocked.some(q=>intersects(g,q)))continue
          keys.add(key)
          g.originalArc=h.originalArc;g.originalStart=h.originalStart
          trials.push(g)
        }
      }
      const rows=map.project(trials)
      const missed=trials.map(g=>{
        const out=[]
        for(let k=0;k<close.length;k++){
          const {r,a,linked}=close[k],az=mod(a-g.start)
          if(g.r<r-E||az>g.arc+E&&az<360-E)out.push(k)
        }
        return out
      })
      return {i,close,max:Math.max(...trials.map(g=>g.r)),trials,rows,missed}
    }).filter(Boolean).sort((a,b)=>Number(ring[b.i]?.vertex!=null)-Number(ring[a.i]?.vertex!=null)||heads[b.i].need-heads[a.i].need)
    for(let pass=0;pass<cycles;pass++){
      let changed=false
      for(const {i,close,max,trials,rows,missed} of plans){
        const h=heads[i]
        map.put(h,-1);map.prepare(h,max)
        const targets=close.map(({j,r,a,linked})=>({r,a,linked,back:sector(heads[j],h.p),
          alone:!heads.some((u,k)=>k!==j&&k!==i&&sector(u,heads[j].p))}))
        let best=h,min=Infinity
        for(let k=0;k<trials.length;k++){
          const g=trials[k]
          const {value,off}=map.read(rows,k)
          let cost=value+.24*off+shield*Math.max(0,off-4.35)+.15*(g.bar===3)-.04*g.r
          if(cost>=min)continue
          for(const j of missed[k]){
            const {r,linked,alone,back}=targets[j]
            if(alone)cost+=7
            if(linked)cost+=(back?1.1:1.85)+2.5*Math.max(0,1-g.r/r)
          }
          if(cost<min){best=g;min=cost}
        }
        heads[i]=best;map.put(best,1)
        if(best!==h)changed=true
      }
      if(!changed)break
    }
  }

  function layouts(p,ends,blocked,wide,fit,stripHead,accept,budgetCount=0){
    const field=survey(p),max=field.discs[0]?.c||0
    if(max<3.05||wide&&ends.some(e=>e.w<=3))return
    const family=wide?'Rotor':'MP',limit=wide?14.3:10.7,map=grid(p,limit,!!budgetCount)
    const pitch=wide?11.9:max>=6.3?9.1:6.1
    const seen=new Set()
    for(const turn of [50,34]){
      const parts=chains(p,ends,field,turn,pitch)
      if(parts.length<2)continue
      for(const scale of budgetCount?[1.16,1.32,1.5,1,.88]:[1,1.16,.88,1.32]){
        const ring=distribute(parts,scale,ends,limit)
        if(ring.length<5||ring.length>32||ring.some((q,i)=>dist(q.p,next(ring,i).p)<.35))continue
        const key=ring.map(v=>v.p.map(x=>x.toFixed(2)).join()).join('/')
        if(seen.has(key))continue
        seen.add(key)
        const core=centres(ring,field,pitch)
        for(const n of new Set([Math.max(0,core.length-1),core.length])){
          if(budgetCount&&ring.length+n>=budgetCount)continue
          const m=layout(ring,core.slice(0,n),p,ends,family,fit,stripHead,blocked)
          if(!m)continue
          adjust(m,ring,map,blocked,fit,limit,budgetCount?.3:3,4)
          accept(m)
        }
      }
    }
  }

  // Find safe angular intervals at each throw. The distance to the nearest
  // edge changes by at most the length travelled, so long steps are safe
  // in the middle of a lawn. Follow each ray up to its first margin crossing.
  function profile(p,h,cap){
    const meter=O.meter(p),count=Math.ceil(h.arc*2),rays=new Float64Array(count+1)
    const [x,y]=h.p
    for(let i=0;i<=count;i++){
      const a=(h.start+i*h.arc/count)*rad,dx=Math.cos(a),dy=Math.sin(a)
      let r=cap
      for(;r<h.r+E;){
        const u=x+r*dx,v=y+r*dy,d=meter(u,v)
        const move=cap+(G.inside([u,v],p)?d:-d)
        if(move<-.0001)break
        r+=Math.max(.012,move)
      }
      rays[i]=r>h.r?h.r:Math.max(0,r-.014)
    }
    return r=>{
      const spans=[]
      let start=-1
      for(let i=0;i<=count+1;i++){
        if(i<=count&&rays[i]>=r-E){if(start<0)start=i;continue}
        if(start>=0){
          const arc=(i-1-start)*h.arc/count
          if(arc>=40-E)spans.push([mod(h.start+start*h.arc/count),arc])
          start=-1
        }
      }
      return spans
    }
  }

  function constrain(m,p,blocked,fit,limit,keep=new Set(),lastPass=false){
    const heads=m.heads.slice(),report=O.measure(p,heads)
    let changed=false
    for(const [i,h] of heads.entries()){
      if(h.box||keep.has(i)||report.perHead[i]<=limit+E)continue
      const safe=profile(p,h,limit-.018)
      const rotor=h.series==='Rotor',full=h.arc===360
      const list=new Set([h.r,h.min])
      for(let k=1;k<=15;k++)list.add(Math.floor((h.r-.06*k)*100)/100)
      for(const g of heads)if(h!==g)list.add(Math.ceil((dist(h.p,g.p)-E)*100)/100)
      let best=null,min=Infinity
      for(const r of list){
        if(r>h.r+E||r<h.r*.7||r<1)continue
        for(let [start,arc] of safe(r)){
          const corner=lastPass&&!h.tip&&h.name==='MP-1000'&&h.need>3&&h.arc<=180+E&&arc>=45&&arc<90
          if(full&&arc<360-E||h.arc-arc>90&&!corner||!rotor&&arc<45)continue
          if(arc<90&&h.series==='MP'&&r<=4.3)arc=Math.min(arc,86.99)
          const g=fit({p:h.p,role:h.role,start,arc},h.need,h.series,blocked,rotor?14.3:10.7,r)
          if(!g||g.r>r+E||g.arc>arc+E||g.r>=h.r-E&&g.arc>=h.arc-E)continue
          if(h.name==='MP-1000'&&h.need<=3+E&&g.name!=='MP-1000')continue
          let cost=1-g.r*g.r*g.arc/(h.r*h.r*h.arc)
          if(g.bar!==h.bar)cost+=.025
          for(const [k,v] of heads.entries())if(k!==i&&sector(h,v.p)&&!sector(g,v.p)){
            cost+=.13
            if(!heads.some((u,j)=>j!==i&&j!==k&&sector(u,v.p)))cost+=.75
          }
          if(cost<min){best=g;min=cost}
        }
      }
      if(best&&O.measure(p,[best]).peak<=limit+E){
        heads[i]={...best,originalStart:h.originalStart,originalArc:h.originalArc}
        changed=true
      }
    }
    if(changed)return {...m,heads:heads.map(h=>({...h}))}
  }
  return {layouts,constrain}
})()
if(typeof module!=='undefined')module.exports=AdaptiveLawn
