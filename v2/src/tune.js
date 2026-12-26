// Adjust one physical setting at a time. Candidate radii are fitted to
// actual catalogue rows. A result is accepted only after an independent
// measurement of the complete layout and re-audit of its original links.
const TuneSpray=(()=>{
  const G=typeof require==='function'?require('./geometry.js'):Geo
  const O=typeof require==='function'?require('./overrun.js'):Overrun
  const C=typeof require==='function'?require('./catalog.js'):Catalog
  const Accurate=typeof require==='function'?require('./area.js'):SprayArea
  const Grid=typeof require==='function'?require('./grid.js'):SprayGrid
  const {E,mod,angle,dist,intersects,sector}=G
  const missed=m=>m.heads.reduce((n,h)=>n+!h.incoming.length,0)
  const spill=s=>s.area?100*s.spill/s.area:0
  const delta=a=>mod(a+180)-180
  // Prefix sums on the independent coverage map allow us to compare
  // many angles without drawing every sector of the lawn from scratch.
  function support(map,total){
    const {nx,ny,mask,wet,full,step,x0,y0}=map
    const weight=new Float64Array(nx*ny+1),outside=new Int32Array(nx*ny+1)
    const unit=100/total
    function apply(h,k){
      Grid.intervals(map,h,(row,lo,hi)=>{
        for(let i=row+lo;i<=row+hi;i++)wet[i]+=k
      })
    }
    function prepare(h,max){
      const x=(h.p[0]-x0)/step,y=(h.p[1]-y0)/step,r=max/step+2
      const x1=Math.max(0,Math.floor(x-r)),x2=Math.min(nx-1,Math.ceil(x+r))
      const y1=Math.max(0,Math.floor(y-r)),y2=Math.min(ny-1,Math.ceil(y+r))
      for(let j=y1;j<=y2;j++){
        const s=j*nx
        let w=0,o=0
        weight[s+x1]=outside[s+x1]=0
        for(let i=x1;i<=x2;i++){
          const k=s+i,n=wet[k]
          if(!mask[k]){if(!n)o++}
          else if(!n)w-=18
          else if(n===1)w-=full[k]?2.85:1.75
          else if(n>2)w+=n===3?.24:n===4?.62:n<7?1.6:8
          weight[k+1]=w;outside[k+1]=o
        }
      }
    }
    function value(h){
      let w=0,o=0
      Grid.intervals(map,h,(row,lo,hi)=>{
        if(lo>hi)return
        w+=weight[row+hi+1]-weight[row+lo]
        o+=outside[row+hi+1]-outside[row+lo]
      })
      return {cost:w*unit,out:o*step*step}
    }
    return {apply,prepare,value}
  }
  function options(h,targets,fit,wide,trim,precise=false){
    const angles=[],radii=new Set([h.r]),unique=new Set()
    const {arc,start}=h
    const min=h.series==='Static'?15:h.series==='MP'?45:40
    const max=h.series==='Static'?350:h.series==='MP'?270:355
    function add(a,b){
      const w=b-a
      if(w<min-E||w>max+E||Math.abs(a)>115||Math.abs(b-arc)>115)return
      const id=Math.round(a*100)+','+Math.round(b*100)
      if(!unique.has(id)){unique.add(id);angles.push([mod(start+a),w])}
    }
    add(0,arc)
    if(h.originalArc&&h.originalStart!=null){
      const a=delta(h.originalStart-start)
      add(a,a+h.originalArc)
    }
    for(const k of precise?[.25,.5,.75,1,1.25,1.5,2,4,9,16]:[1.5,4,9,16]){
      add(k,arc);add(0,arc-k);add(k,arc-k)
      add(-k,arc);add(0,arc+k);add(-k,arc+k)
    }
    for(const {a,d,required,link} of targets){
      if(!required&&!link)continue
      radii.add(Math.ceil((d-E)*100)/100)
      if(!required&&a>5&&a<arc-5)continue
      const t=delta(a-arc*.5)+arc*.5
      if(t<arc*.5){
        add(t,arc);add(t,t+arc)
        if(required)for(const w of [min,90,120,150,180,210,270])add(t,t+w)
      }else{
        add(0,t);add(t-arc,t)
        if(required)for(const w of [min,90,120,150,180,210,270])add(t-w,t)
      }
    }
    if(h.min)radii.add(h.min)
    for(const k of [.96,.9,1.05,1.13])radii.add(Math.round(h.r*k*100)/100)
    if(trim)for(const k of [.75,.8,.85])radii.add(Math.round(h.r*k*100)/100)
    if(h.nominal)radii.add(h.nominal)
    const seen=new Set(),rows=new Map(),res=[]
    const short=h.name==='MP-1000'&&h.need<=3+E
    for(const [a,w] of angles){
      for(const r of radii){
        if(!r||r>wide+E)continue
        const id=w+'|'+r
        if(!rows.has(id))rows.set(id,fit({p:h.p,role:h.role,start:0,arc:w},h.need,short?'ShortMP':h.series,[],wide,r))
        const g=rows.get(id)
        if(!g||g.arc-w>4||g.arc>=360||g.r<.66*h.r||g.r>wide+E)continue
        const start=mod(g.start+a),key=[Math.round(start*1000),Math.round(g.arc*1000),g.r].join()
        if(seen.has(key))continue
        seen.add(key)
        res.push({...g,p:h.p,start,originalStart:h.originalStart,originalArc:h.originalArc,bend:h.bend})
      }
    }
    return res
  }
  function improve(p,holes,blocked,base,limit,budget,fit,sample,audit,known,replacing=false){
    if(!base||base.heads.length<3||base.heads.length>68||base.heads.every(h=>h.box))return base
    const first=known||sample(p,holes,base.heads,true,true)
    if(first.area<.1||first.coverage<60)return base
    // A reduced layout can expose a pocket between the edge sprays.
    // Aim at the pocket as well as at the physical stations. These
    // extra bearings create settings only, never neighbour links.
    const probes=[]
    if(replacing&&first.dry>0){
      const dots=sample(p,holes,base.heads,true).dots
      for(const q of dots){
        if(!probes.some(v=>dist(v,q)<.38))probes.push(q)
        if(probes.length>=15)break
      }
    }
    const currentMiss=missed(base),margin=first.marginReport
    const isRound=!!base.round
    const over=spill(first)>limit+E
    const problems=currentMiss||first.single>5||first.singleFull>1||first.coverage<99||over||first.hot||base.neither
    if(!replacing&&!problems&&(!base.broken.length||first.coverage>99.99))return base
    if(!replacing&&!over&&!currentMiss&&first.coverage>99.9&&first.single<3&&first.peak<8)return base
    if(!replacing&&base.heads.some(h=>h.bend)&&!currentMiss&&!holes.length&&first.single<8)return base
    if(isRound&&limit===5)return base
    const m={...base,heads:base.heads.map(h=>({...h}))}
    const heads=m.heads
    const maxR=h=>h.series==='Static'?3.7:h.series==='Rotor'?14.3:10.7
    const maxThrow=h=>Math.max(h.r,Math.min(maxR(h),Math.max(h.r+2.1,h.r*1.35)))
    const map={extent:Math.max(...heads.map(h=>h.box?h.r:maxThrow(h)))}
    const init=sample(p,holes,heads,true,false,map)
    if(!init.total)return base
    const metric=support(map,init.total)
    let off=init.spill,changed=false
    const depths=margin.perHead.slice()
    const percent=x=>100*x/init.area
    const spillGoal=budget?spill(first)+.5:limit
    const penalty=x=>.76*percent(x)+11*Math.max(0,percent(x)-spillGoal+.10)
    // For an uncovered acute corner we also test a modest local overrun.
    // The total spill target and the protected perimeter remain mandatory.
    const maxReach=budget?Math.min(2,Math.max(.5,margin.peak+.05)):Math.max(currentMiss?.85:.5,margin.peak)
    const priorities=()=>{
      const missed=heads.map((h,i)=>h.incoming.length?-1:i).filter(j=>j>=0)
      function score(h,i){
        const d=missed.reduce((n,k)=>n+(k!==i&&dist(h.p,heads[k].p)<=h.r+1.5?1:0),0)
        return d*100+depths[i]*5+h.neighbours.filter(k=>!heads[k].incoming.includes(i)).length
      }
      return heads.map((h,i)=>({i,val:score(h,i)})).sort((a,b)=>b.val-a.val)
    }
    for(let pass=0;pass<(currentMiss||over?3:2);pass++){
      let improved=false
      for(const {i} of priorities()){
        const h=heads[i]
        if(h.box||h.bend||h.arc>=359.999||h.originalArc>270+E||!h.neighbours.length)continue
        const wide=maxThrow(h)
        const targets=[]
        for(const [j,g] of heads.entries()){
          const d=dist(h.p,g.p)
          if(i===j||d>wide+E)continue
          const link=h.neighbours.includes(j),required=!g.incoming.some(k=>k!==i)
          if(!link&&!required)continue
          targets.push({j,d,a:mod(angle(h.p,g.p)-h.start),required,link,back:h.incoming.includes(j),had:g.incoming.includes(i)})
        }
        const fixes=targets.some(t=>t.required&&!t.had)
        if(over&&!budget&&!fixes&&first.single<3&&first.coverage>99.7&&(depths[i]<.01||percent(off)<=spillGoal-.10))continue
        if(pass&&!fixes&&depths[i]<.01&&first.single<3&&first.coverage>99.7)continue
        const tooFar=depths[i]>.5+E,others=depths.filter(d=>d>.5+E).length-Number(tooFar)
        const maxLocal=budget?(others>=3?.5:maxReach):Math.max(.5,depths[i])
        const reachCost=g=>{
          let c=0
          for(const t of targets){
            if(sector(g,heads[t.j].p))continue
            if(t.required){
              if(t.had)return Infinity
              c+=25
            }
            if(t.link&&t.back&&t.had&&!fixes&&(!over||base.heads.some(v=>v.box)))return Infinity
            if(t.link)c+=(t.back?1.6:2.1)+1.55*Math.max(0,1-g.r/t.d)
            if(t.had&&t.link&&!t.back&&!fixes&&over&&!budget)c+=5
          }
          return c
        }
        metric.apply(h,-1);metric.prepare(h,wide)
        const before=metric.value(h),baseOff=off-before.out
        const beforeCost=before.cost+penalty(off)+reachCost(h)
        const proposals=[]
        let bearings=targets
        if(replacing){
          const marks=probes.map(q=>({a:mod(angle(h.p,q)-h.start),d:dist(h.p,q)+.06,link:true}))
            .filter(z=>z.d<=wide&&Math.abs(delta(z.a-h.arc/2))<h.arc/2+25)
          bearings=targets.concat(marks.slice(0,6))
        }
        for(const g of options(h,bearings,fit,wide,over,replacing)){
          if(isRound&&h.name!==g.name)continue
          const reach=reachCost(g)
          if(!Number.isFinite(reach))continue
          const v=metric.value(g)
          const cost=v.cost+penalty(baseOff+v.out)+reach+.07*(h.bar!==g.bar)+.025*Math.abs(h.r-g.r)+.001*Math.abs(h.arc-g.arc)
          if(cost<beforeCost-.025)proposals.push({g,cost,out:v.out})
        }
        proposals.sort((a,b)=>a.cost-b.cost)
        let winner=null,score=beforeCost
        for(const z of proposals.slice(0,fixes?70:24)){
          if(z.cost>=score-.015)break
          const {g}=z
          if(blocked.some(q=>intersects(g,q)))continue
          const depth=O.measure(p,[g]).peak
          // Only a newly served position may justify an extra 35 cm.
          const rescue=!budget&&depth>maxLocal+E
          if(rescue&&(!fixes||depth>maxReach+E||!targets.some(t=>t.required&&!t.had&&sector(g,heads[t.j].p))))continue
          if(budget&&depth>maxLocal+E)continue
          const value=z.cost+Math.max(0,depth-depths[i])*(budget?1.4:2.6)+(rescue?8+10*(depth-maxLocal):0)
          if(value<score-.015){winner={...z,depth};score=value}
        }
        if(winner){
          heads[i]=winner.g;depths[i]=winner.depth
          off=baseOff+winner.out;changed=improved=true
          Object.assign(m,audit(m))
        }
        metric.apply(heads[i],1)
      }
      if(!improved)break
    }
    if(!changed||m.near>base.near||m.unpaired>base.unpaired||m.missing>base.missing||missed(m)>currentMiss)return base
    if(isRound&&heads.some(h=>h.arc!==360&&!h.incoming.some(j=>heads[j].arc===360)))return base
    if(m.broken.length>base.broken.length&&(!over||base.heads.some(h=>h.box)))return base
    if(m.neither>base.neither&&missed(m)>=currentMiss)return base
    const s=sample(p,holes,heads,true,true)
    if(m.broken.length>base.broken.length&&(spill(s)>limit||m.broken.length>base.broken.length+2))return base
    if(missed(m)>=currentMiss&&(s.marginReport.peak>Math.max(.5,margin.peak+.001)+E||
       !replacing&&(spill(s)>spill(first)+(isRound?1.5:.7)||s.preferred<first.preferred-1&&first.coverage>99)))return base
    if(s.coverage<Math.min(95,first.coverage)-E||s.coverage<first.coverage-.14||
      s.single>first.single+(over||missed(m)<currentMiss?1:.36)||s.singleFull>first.singleFull+.15||
      s.hot>first.hot+E||s.peak>=8&&s.peak>first.peak)return base
    if(budget?!O.budget(s.marginReport).allowed:spill(s)>Math.max(limit,spill(first))+E||
       s.marginReport.peak>maxReach+E)return base
    const rank=(z,b)=>18*(100-z.coverage)+1.65*z.single+1.65*z.singleFull+.2*z.excess+
      (budget?.35:.6)*spill(z)+.9*z.marginReport.peak+13*missed(b)+.7*b.neither+1.2*b.broken.length+
      1.3*b.deficit+1.1*b.largeGaps+(!budget?9*Math.max(0,spill(z)-limit):0)
    return rank(s,m)<rank(first,base)-.02?m:base
  }
  // A full-layout refinement can reject a small, individually useful
  // correction together with another bad change. Check the remaining dry
  // positions independently, after fitting and before adding equipment.
  function feed(p,holes,blocked,base,stats,limit,budget,fit,stripHead,sample,audit){
    if(!base.heads.length||base.round||base.bad||base.heads.length>48||!missed(base)||!stats.area)return base
    const ceiling=budget?2:Math.max(.82,stats.marginReport.peak)
    const cap=h=>h.series==='Static'?3.7:h.series==='MP'?10.7:14.3
    let best=base,current=stats
    const rank=(m,s)=>12*(100-s.coverage)+1.4*s.single+1.6*s.singleFull+.15*s.excess+
      .75*spill(s)+3*s.marginReport.peak+2*m.neither+.5*m.broken.length+m.deficit+22*missed(m)
    for(let pass=0;pass<2;pass++){
      let improved=false
      for(let j=0;j<best.heads.length;j++){
        const target=best.heads[j]
        if(target.incoming.length)continue
        let min=Infinity,chosen=null
        const seen=new Set()
        function check(i,g){
          if(!g||!sector(g,target.p))return
          const key=[i,g.name,g.start,g.arc,g.r].join('|')
          if(seen.has(key))return
          seen.add(key)
          if(blocked.some(q=>intersects(g,q)))return
          if(O.measure(p,[g]).peak>ceiling+E)return
          const heads=best.heads.map((h,k)=>k===i?{...g}:{...h})
          const m={...best,heads}
          Object.assign(m,audit(m))
          if(missed(m)>=missed(best)||m.near>best.near||m.missing>best.missing||m.neither>best.neither||
            m.unpaired>best.unpaired||m.broken.length>best.broken.length+1)return
          const s=sample(p,holes,heads,true,true)
          if(s.marginReport.peak>ceiling+E||s.peak>Math.max(7,current.peak)||s.hot>current.hot+E||
            s.coverage<Math.max(Math.min(95,stats.coverage),stats.coverage-.4)-E||s.single>Math.max(stats.single+1,4)||
            s.singleFull>stats.singleFull+.4||
            (budget?!O.budget(s.marginReport).allowed:spill(s)>Math.max(limit,spill(stats))+E))return
          const score=rank(m,s)
          if(score<min){min=score;chosen={m,s}}
        }
        for(const [i,h] of best.heads.entries()){
          if(i===j||h.arc===360||h.bend)continue
          const d=dist(h.p,target.p),a=angle(h.p,target.p)
          if(h.box){
            // A corner strip can turn slightly to reach the opposite
            // corner. Do not rotate along a long bank or cross a dry bed.
            if(!h.tip||!target.tip||!h.neighbours.includes(j)||d>h.width+E||Math.abs(delta(a-h.start))>35)continue
            const left=h.sku.includes('LCS'),side=left?-1:1
            const g=stripHead(h.series,left?'LCS-515':'RCS-515',h.p,a-side*90,side,h.factor)
            check(i,{...h,...g})
            continue
          }
          if(d>Math.min(cap(h),1.5*h.r)+E)continue
          const u=delta(a-h.start-h.arc*.5)+h.arc*.5
          if(u< -24||u>h.arc+24)continue
          const series=h.name==='MP-1000'&&h.need<=3+E?'ShortMP':h.series
          const trial=(start,arc)=>{
            const pos={p:h.p,role:h.role,start:mod(start),arc}
            const g=fit(pos,h.need,series,[],cap(h),Math.max(h.r,d))
            if(g&&g.arc<360&&g.arc-arc<4)check(i,{...h,...g,originalArc:h.originalArc,originalStart:h.originalStart})
          }
          trial(h.start,h.arc)
          if(u<0||u>h.arc)trial(h.start+Math.min(0,u),Math.max(h.arc,u)-Math.min(0,u))
          for(const trim of [0,4,12,25,40]){
            const w=h.arc-trim
            if(w<40)break
            trial(u<h.arc/2?a:a-w,w)
          }
        }
        if(chosen){best=chosen.m;current=chosen.s;improved=true}
      }
      if(!improved)break
    }
    return best
  }
  // Resolve a near miss of the *area* limit after measuring the actual
  // arcs. Only take subsets of existing sprays and keep all supplied
  // stations fed. The last fallback may change the MP nozzle family
  // within the same pressure and disclose any lost directional link. The
  // trim cannot increase overrun or introduce a protected intersection.
  function trim(p,holes,base,stats,limit,audit,relief=false){
    const target=limit-.025
    if(!stats.area||stats.coverage<95||base.bad||base.heads.length>48||
      spill(stats)<=limit+E||spill(stats)>limit+(relief?2.5:1.5))return base
    let best=base,report=stats
    const cap=stats.single+4,coverage=Math.max(95,stats.coverage-.4)
    for(let pass=0;pass<(spill(stats)>limit+.4?4:2);pass++){
      let next=null,minCost=Infinity
      for(const [i,h] of best.heads.entries()){
        if(h.bend||stats.marginReport.perHead[i]<.001)continue
        const movable=relief&&h.role==='Край'&&!h.tip&&!h.bend&&h.arc>90&&h.arc<270
        const fixed=best.heads.filter((g,j)=>i!==j&&sector(h,g.p)&&
          (!movable||!best.heads.some((v,k)=>k!==i&&k!==j&&sector(v,g.p)))).map(g=>g.p)
        const floor=h.box?0:Math.max(h.min,...fixed.map(q=>dist(h.p,q)))
        function check(g){
          if(fixed.some(q=>!sector(g,q)))return
          const lost=movable?h.neighbours.filter(j=>sector(h,best.heads[j].p)&&!sector(g,best.heads[j].p)).length:0
          if(lost>1)return
          const heads=best.heads.slice()
          heads[i]=g
          const s=Accurate.sections(p,holes,heads),off=spill(s)
          if(off>spill(report)-.001||s.coverage<coverage||s.single>cap||s.singleFull>stats.singleFull+.75)return
          const cost=14*(stats.coverage-s.coverage)+1.2*s.single+1.8*s.singleFull+.1*s.excess+
            90*Math.max(0,off-target)+.09*off+.22*(h.r-g.r)+.004*(h.arc-g.arc)+3*lost
          if(cost<minCost){next={heads,s};minCost=cost}
        }
        // A strip shortens and narrows together. Scale all corners
        // about the actual sprinkler, retaining both halves of an SS.
        if(h.box){
          if(h.series!=='MP'||!(h.factor>.75+E))continue
          const row=C.strips.find(s=>s.series===h.series)
          if(!row)continue
          const along=h.box[0],end=h.box[1],u=G.mul(G.sub(end,along),1/dist(end,along))
          let min=.75
          for(const q of fixed){
            const [a,b]=G.sub(q,h.p)
            min=Math.max(min,Math.abs(a*u[0]+b*u[1])/row.l,Math.abs(b*u[0]-a*u[1])/row.w)
          }
          for(const factor of new Set([min,.8,.85,.9,.95,h.factor-.02])){
            if(factor<.75||factor>h.factor-E)continue
            const scale=factor/h.factor
            check({...h,factor,width:row.w*factor,r:row.l*factor,length:row.l*factor*(h.sku.includes('SS-530')?2:1),
              box:h.box.map(q=>G.lerp(h.p,q,scale))})
          }
          continue
        }
        if(floor<h.r-E){
          const bottom=Math.ceil((floor-E)*100)/100
          for(const d of new Set([.01,.03,.06,.12,.25,h.r-bottom])){
            const r=Math.round(100*(h.r-d))/100
            if(r>=floor-E&&r<h.r-E)check({...h,r})
          }
        }
        if(h.arc===360)continue
        // In the last pass a smaller sector can require a different
        // catalogue insert. Never substitute a designated terminal pair.
        if(relief&&h.series==='MP'&&!h.tip&&h.r<=4.3&&(movable||h.need>3)&&h.arc>=90){
          for(const arc of [45,50,55,60,65,70,75,80,85]){
            const row=C.options(arc,h.series).find(v=>v.name==='MP-CORNER'&&v.bar===h.bar&&v.min<=h.r+E&&v.nominal>=h.r-E)
            if(!row)continue
            for(const shift of [0,h.arc-arc,(h.arc-arc)/2])check({...h,...row,arc,start:mod(h.start+shift)})
          }
        }
        for(const cut of [.5,1,2,4,8,12,20,36,55,70,80,82.5,85,90]){
          const arc=h.arc-cut
          const row=C.options(arc,h.series).find(v=>v.sku===h.sku&&v.bar===h.bar&&v.min<=h.r+E&&v.nominal>=h.r-E)
          if(!row)continue
          for(const shift of [0,cut,cut/2])check({...h,...row,arc,start:mod(h.start+shift)})
        }
      }
      if(!next)break
      report=next.s
      best={...base,heads:next.heads}
      if(spill(report)<=limit+E){
        best.heads=best.heads.map(h=>({...h}))
        Object.assign(best,audit(best))
        return best
      }
    }
    return base
  }
  // A small percentage of dry lawn can still include a pocket in the
  // middle. Try supersets of existing sectors, favouring uncovered
  // points away from the contour. No wet point or previous contact may be sacrificed.
  function fill(p,holes,blocked,base,first,limit,budget,sample,audit){
    if(!first.area||base.bad||base.round||first.coverage>=99.25||first.coverage<92||
      base.heads.length>48||first.peak>=8||!base.heads.some(h=>!h.box&&h.arc<270))return base
    const cap=Math.min(14.3,1.8+Math.max(...base.heads.map(h=>h.r)))
    const map={extent:Math.max(cap,...base.heads.map(h=>h.r))}
    const init=sample(p,holes,base.heads,true,false,map)
    if(!init.dots.length)return base
    const measure=support(map,init.total)
    const m={...base,heads:base.heads.map(h=>({...h}))}
    const heads=m.heads,depths=first.marginReport.perHead.slice(),margin=budget?2:.5
    const dots=init.dots.filter((q,i,a)=>i%Math.ceil(a.length/240)===0)
    const edges=[p,...holes].map(O.meter)
    const core=dots.filter(q=>edges.every(m=>m(...q)>.45))
    let stats=first,changed=false
    const maxOff=budget?Math.max(spill(first)+3,limit):limit
    for(let pass=0;pass<5&&stats.coverage<99.97;pass++){
      const dry=dots.filter(q=>!heads.some(h=>sector(h,q)))
      if(!dry.length)break
      const middle=core.filter(q=>!heads.some(h=>sector(h,q)))
      const options=[]
      for(const [i,h] of heads.entries()){
        if(h.box||h.bend||h.arc>=270||h.originalArc>270+E||h.tip)continue
        const reach=Math.min(h.series==='Rotor'?14.3:h.series==='Static'?3.7:10.7,h.r+1.8)
        const targets=[]
        for(const q of dry){
          const d=dist(q,h.p),u=delta(angle(h.p,q)-h.start-h.arc/2)+h.arc/2
          if(d<=reach+E&&u>=-22&&u<=h.arc+22)targets.push({d,u})
        }
        if(!targets.length)continue
        const rows=[]
        const radii=[0,.03,.1,.2,.3,.4,.5,.6,.75,1,1.5].map(v=>Math.min(reach,h.r+v))
        if(middle.length){
          const toEdge=Math.max(...middle.map(q=>dist(q,h.p)))+map.step*.7
          if(toEdge>h.r&&toEdge<reach){radii.push(toEdge);radii.sort((a,b)=>a-b)}
        }
        for(const cut of [0,.5,1,2,4,8,12,16,22]){
          const arc=h.arc+cut
          if(arc>270)break
          const row=C.options(arc,h.series).filter(v=>v.nominal>=h.r-E&&v.min<=reach+E&&
            (!(h.name==='MP-1000'&&h.need<=3+E)||v.name==='MP-1000')&&
            !(arc>=90&&v.name==='MP-CORNER'))
          if(!row.length)continue
          for(const shift of cut?[0,cut/2,cut]:[0]){
            const a=mod(h.start-shift),counts=new Set()
            for(const r of radii){
              const d=Math.ceil((r-E)*100)/100
              if(d>reach+E||cut===0&&d<=h.r+E)continue
              const model=row.find(v=>v.nominal>=d-E&&v.min<=d+E)
              if(!model)continue
              let n=0
              for(const t of targets)if(t.u>=-shift-E&&t.u<=arc-shift+E&&t.d<=d+E)n++
              if(!n||counts.has(n))continue
              counts.add(n)
              rows.push({g:{...h,...model,r:d,arc,start:a},n})
            }
          }
        }
        if(!rows.length)continue
        measure.apply(h,-1);measure.prepare(h,reach)
        const before=measure.value(h)
        for(const {g,n} of rows){
          const v=measure.value(g)
          const spillDelta=100*(v.out-before.out)/stats.area
          if(spill(stats)+spillDelta>maxOff+.35)continue
          const central=middle.length?middle.filter(q=>sector(g,q)).length/middle.length:0
          options.push({i,g,central,score:v.cost-before.cost+1.8*spillDelta-3*n/dry.length-24*central})
        }
        measure.apply(h,1)
      }
      options.sort((a,b)=>a.score-b.score)
      let best=null,rank=.02,checked=0
      const taken=new Map()
      for(const {g,i,central} of options){
        if((taken.get(i)||0)>=10)continue
        if(blocked.some(q=>intersects(g,q)))continue
        const d=O.measure(p,[g]).peak
        if(d>Math.max(depths[i],margin,central?Math.min(.85,first.marginReport.peak):0)+E)continue
        if(budget&&d>.5+E&&depths.filter((v,j)=>j!==i&&v>.5+E).length>=3)continue
        if(checked++>=28)break
        const old=heads[i]
        heads[i]=g
        const s=Accurate.sections(p,holes,heads)
        heads[i]=old
        if(s.coverage<=stats.coverage+.005||spill(s)>maxOff+E||s.peak>=8||
           s.single>first.single+Math.min(1.95,1.5+.15*(s.coverage-first.coverage))||s.singleFull>first.singleFull+.01)continue
        taken.set(i,(taken.get(i)||0)+1)
        const gain=24*central+14*(s.coverage-stats.coverage)+1.4*(stats.single-s.single)+.18*(stats.excess-s.excess)-
          (budget?.85:1.55)*(spill(s)-spill(stats))-.8*Math.max(0,d-depths[i])-.12*(g.bar!==old.bar)
        if(gain>rank){rank=gain;best={i,g,s,d}}
      }
      if(!best)break
      const {i,g,s,d}=best
      measure.apply(heads[i],-1);measure.apply(g,1)
      heads[i]=g;stats=s;depths[i]=d;changed=true
    }
    if(!changed)return base
    Object.assign(m,audit(m))
    if(m.near>base.near||m.broken.length>base.broken.length||missed(m)>missed(base)||
       stats.coverage-first.coverage<.045||stats.single>first.single+1.95)return base
    const s=sample(p,holes,heads,true,true)
    if(budget?!O.budget(s.marginReport).allowed:s.marginReport.peak>Math.max(.5,first.marginReport.peak)+E)return base
    return m
  }
  return {improve,feed,trim,fill}
})()
if(typeof module!=='undefined')module.exports=TuneSpray
