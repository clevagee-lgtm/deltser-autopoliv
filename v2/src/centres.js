// A 360° sprinkler can be close to the right radius and still miss a
// station. Work in metres and test the original polygon and dry islands.
const CircleReach=(()=>{
  const G=typeof require==='function'?require('./geometry.js'):Geo
  const Accurate=typeof require==='function'?require('./area.js'):SprayArea
  const C=typeof require==='function'?require('./catalog.js'):Catalog
  const O=typeof require==='function'?require('./overrun.js'):Overrun
  const {E,dist,mod,angle,sector,strict,intersects,lerp,sub,add,rot,rad}=G
  const miss=(h,heads)=>h.arc===360?h.neighbours.filter(j=>!sector(h,heads[j].p)).length:0
  const count=m=>m.heads.reduce((n,h)=>n+miss(h,m.heads),0)
  const deficit=(h,heads)=>miss(h,heads)+(h.arc===360&&h.role==='Внутри'?Math.max(0,3-h.neighbours.length):0)
  const incomplete=m=>m.heads.reduce((n,h)=>n+deficit(h,m.heads),0)
  const left=m=>m.heads.filter(h=>!h.incoming.length).length
  const percent=s=>s.area?100*s.spill/s.area:0
  // The circumcentre is a candidate, never a new boundary or a target
  // throw. Collinear triples and distant centres are discarded.
  function centre(a,b,c){
    const [x,y]=sub(b,a),[u,v]=sub(c,a),h=2*(x*v-y*u)
    if(Math.abs(h)<1e-6)return
    const l=x*x+y*y,r=u*u+v*v
    return add(a,[(l*v-r*y)/h,(x*r-u*l)/h])
  }
  function proposals(m,i,p,holes,blocked,fit,allow,budget,extended=false){
    const {heads}=m,h=heads[i],q=h.p
    const cap=h.series==='Rotor'?14.3:h.series==='Static'?3.7:9.1
    const movement=extended?Math.min(5.5,h.r*.65):Math.min(3.2,h.r*.33)
    const points=[q],candidates=[],seen=new Set()
    const nearby=heads.flatMap((g,j)=>i===j||g.box?[]:[{g,j,d:dist(q,g.p)}])
      .filter(v=>v.d<=cap+movement+E).sort((a,b)=>a.d-b.d)
    if(nearby.length<3)return []
    const rim=nearby.filter(v=>v.g.arc!==360).slice(0,8)
    for(let a=0;a<rim.length;a++)for(let b=0;b<a;b++)for(let c=0;c<b;c++){
      const v=centre(rim[a].g.p,rim[b].g.p,rim[c].g.p)
      if(!v||dist(v,q)>movement*1.35)continue
      points.push(v,lerp(q,v,.55))
      // At a protected corner the circumradius rarely falls on a
      // whole centimetre. Move along the same ray by the rounding
      // allowance, then require tangency and both remaining contacts.
      if(extended&&blocked.length){
        for(const k of [a,b,c]){
          const u=rim[k].g.p
          if(!blocked.some(x=>G.boundary(u,x)))continue
          const d=dist(u,v)
          if(d<E)continue
          const to=Math.ceil((d-E)*100)/100
          for(const extra of [0,.01,.05,.1,.25])points.push(lerp(u,v,(to+extra)/d))
        }
      }
    }
    for(const f of extended?[.08,.16,.3,.45,.6,.8,.96]:[.12,.32,.6,.96])for(let a=0;a<360;a+=extended?15:30)
      points.push(add(q,rot([movement*f,0],a*rad)))
    // A station on a protected edge can only be reached by tangency.
    // Quantising the throw after moving the centre would almost always
    // either enter the bed or stop short. Place the centre on the chosen
    // radius first, then test the complete footprint against every hole.
    if(blocked.length){
      for(const j of h.neighbours){
        const t=heads[j].p
        if(!blocked.some(v=>G.boundary(t,v)))continue
        const direct=angle(t,q),r0=dist(t,q)
        const radii=new Set([h.r,r0,...h.neighbours.map(k=>dist(q,heads[k].p))])
        for(const z of C.options(360,h.series)){
          if(z.nominal>=r0-movement&&z.min<=r0+movement){
            radii.add(z.min);radii.add(z.nominal)
          }
        }
        for(const r of radii){
          const range=Math.ceil((r-E)*100)/100
          if(Math.abs(range-r0)>movement+E)continue
          for(const d of [0,1,-1,3,-3,6,-6,10,-10,15,-15]){
            points.push(add(t,rot([range,0],(direct+d)*rad)))
          }
        }
      }
    }
    const nearest=O.meter(p),fixed=h.neighbours.filter(j=>heads[j].arc===360)
    for(const pos of points){
      const offset=dist(pos,q)
      const id=pos.map(v=>v.toFixed(3)).join('/')
      if(seen.has(id)||offset>movement||!strict(pos,p)||holes.some(x=>strict(pos,x)))continue
      seen.add(id)
      const clear=nearest(...pos)
      if(clear+allow<.85)continue
      if(!nearby.some(({g})=>sector(g,pos)))continue
      if(fixed.some(j=>sector(heads[j],q)&&!sector(heads[j],pos)))continue
      const pool=nearby.map(v=>({...v,d:dist(v.g.p,pos),a:mod(angle(pos,v.g.p))})).sort((a,b)=>a.d-b.d)
      const choices=[h.neighbours]
      // When the station moves, try a fresh radial neighbourhood as
      // well. Preserve all interior links, cover at least three stations
      // around the new point, and never drop targets on an unchanged plan.
      if(offset>.06){
        const selected=fixed.slice()
        for(const v of pool){
          if(v.g.arc===360||v.d>clear+allow+E||v.d>cap+E)continue
          if(selected.some(j=>Math.abs(mod(angle(pos,heads[j].p)-v.a+180)-180)<45))continue
          if([.25,.5,.75].some(t=>!G.contains(lerp(pos,v.g.p,t),p)))continue
          selected.push(v.j)
          if(selected.length>=3){
            const angles=selected.map(j=>mod(angle(pos,heads[j].p))).sort((a,b)=>a-b)
            if(angles.every((a,k)=>mod(angles[(k+1)%angles.length]-a)<215))choices.push(selected.slice())
          }
          if(selected.length>=5)break
        }
      }
      for(const targets of choices){
        if(targets.length<3)continue
        const reach=Math.max(...targets.map(j=>dist(pos,heads[j].p)))
        if(reach>Math.min(clear+allow,cap)+E)continue
        const same=targets===h.neighbours
        const need=Math.max(reach,h.r-Math.min(.18*h.r,offset))
        for(const request of new Set([need,reach])){
          const g=fit({p:pos,role:h.role,start:0,arc:360},reach,h.series,[],cap,request)
          if(!g||g.r<reach-E||g.r>clear+allow+E||g.r<.72*h.r)continue
          if(nearby.some(v=>v.g.incoming.length===1&&v.g.incoming[0]===i&&!sector(g,v.g.p)))continue
          if(blocked.some(x=>intersects(g,x)))continue
          const spill=Math.max(0,g.r-clear)
          const mutual=targets.filter(j=>sector(heads[j],pos)).length
          const broken=targets.length-mutual
          const lost=h.neighbours.filter(j=>!targets.includes(j)).length
          const value=(same?0:1.75)+1.2*lost+.5*offset+Math.abs(g.r-h.r)*.36+
            (budget?3:6)*spill+.4*broken-.7*mutual
          candidates.push({g,targets,value,same})
        }
      }
    }
    candidates.sort((a,b)=>a.value-b.value)
    const picks=[]
    for(const v of candidates){
      if(picks.some(x=>x.g.r===v.g.r&&dist(x.g.p,v.g.p)<.035&&x.targets.length===v.targets.length))continue
      picks.push(v)
      if(picks.length>=(extended?64:blocked.length?12:7))break
    }
    return picks
  }
  function improve(p,holes,blocked,base,first,limit,budget,fit,sample,audit){
    if(base.round||!first.area||base.bad||!count(base)||base.heads.length>68)return base
    const indices=base.heads.flatMap((h,i)=>h.role==='Внутри'&&miss(h,base.heads)?[i]:[])
    if(!indices.length||indices.length>12)return base
    let best=base,stats=first
    const acceptable=s=>s.coverage>=Math.min(first.coverage-.26,99.5)-E&&
      s.coverage>=Math.min(first.coverage,95)-E&&s.single<=first.single+.8&&
      s.singleFull<=first.singleFull+.4&&s.peak<=Math.max(7,first.peak)&&
      s.hot<=first.hot+E&&s.preferred>=first.preferred-4-Math.min(1.5,4*Math.max(0,first.singleFull-s.singleFull))&&
      (budget||percent(s)<=Math.max(limit,percent(first))+E)
    const maxDepth=budget?2:Math.max(.82,first.marginReport.peak)
    // Moving a station can make a neighbouring centre feasible in the
    // next sweep. Every accepted move strictly reduces missed targets.
    for(let pass=0;pass<3;pass++){
      const before=best
      for(const i of indices){
        const old=miss(best.heads[i],best.heads)
        if(!old)continue
        const extra=budget?stats.marginReport.perHead.filter((v,j)=>j!==i&&v>.5+E).length:0
        const choices=proposals(best,i,p,holes,blocked,fit,extra>=3?.5:maxDepth,budget)
        let chosen=null,value=Infinity
        for(const {g,targets,same,value:cost} of choices){
          const heads=best.heads.map((h,j)=>j===i?{...g}:{...h})
          const links=same?best.links:best.links.filter(([u,v])=>u!==i&&v!==i).concat(targets.map(j=>[i,j]))
          const m={...best,heads,links}
          Object.assign(m,audit(m))
          if(m.near>best.near||m.unpaired>best.unpaired||m.missing>best.missing||left(m)>left(best)||
            m.neither>best.neither||m.broken.length>best.broken.length||count(m)>count(best)-old)continue
          const s=sample(p,holes,heads,true)
          if(!acceptable(s))continue
          const dep=O.measure(p,[g]).peak
          if(dep>maxDepth+E)continue
          const perHead=stats.marginReport.perHead.slice()
          perHead[i]=dep
          s.marginReport={perHead,peak:Math.max(...perHead)}
          if(budget&&!O.budget(s.marginReport).allowed)continue
          const rank=cost+10*(100-s.coverage)+1.6*s.single+.18*s.excess+.4*percent(s)+m.broken.length+.7*m.deficit
          if(rank<value){value=rank;chosen={m,s}}
        }
        if(chosen){best=chosen.m;stats=chosen.s}
      }
      if(before===best||!count(best))break
    }
    if(best===base)return base
    const final=sample(p,holes,best.heads,true,true)
    if(!acceptable(final)||final.marginReport.peak>maxDepth+E||budget&&!O.budget(final.marginReport).allowed)return base
    return best
  }
  // A full circle that misses its assigned stations may be unnecessary.
  // Remove the physical sprinkler, never just a failed link. Re-measure
  // all remaining footprints, require incoming water for every head and
  // keep every existing connection between retained stations.
  function prune(base,first,budget,audit,refine){
    if(base.round||base.bad||base.flags.length||base.heads.length>48||
      !first.area||first.coverage<95||!count(base)||left(base)||base.unpaired)return base
    const omit=base.heads.flatMap((h,i)=>h.role==='Внутри'&&miss(h,base.heads)?[i]:[])
    if(!omit.length||omit.length>6)return base
    const tests=omit.length===1?[omit]:[omit,...omit.map(i=>[i])]
    // On a large drawing a very thin uncovered edge can be offset by
    // substantially better overlap. Bound that trade in both m² and %.
    const extraDry=Math.min(1,Math.max(.1,first.area*.0015))
    let best=base,score=Infinity
    for(const drop of tests){
      const ids=[],heads=[]
      base.heads.forEach((h,i)=>{
        if(!drop.includes(i)){ids[i]=heads.length;heads.push({...h})}
      })
      const links=base.links.filter(([i,j])=>ids[i]!=null&&ids[j]!=null).map(([i,j])=>[ids[i],ids[j]])
      const draft={...base,heads,links}
      Object.assign(draft,audit(draft))
      if(draft.unpaired||left(draft)||count(draft)>=count(base))continue
      for(const {m,s} of refine(draft)){
        if(s.coverage<Math.max(95,first.coverage-.15)-E||s.dry>first.dry+extraDry||
          s.dry>first.dry+.1&&(s.preferred<first.preferred+3.5||s.single>Math.max(3,first.single+1))||
          s.single>Math.min(5.5,Math.max(s.preferred>=first.preferred+10&&s.dry<=first.dry?4.7:3.2,first.single+2.25))||s.singleFull>first.singleFull+.22||
          s.preferred<first.preferred+.35||s.peak>Math.max(7,first.peak)||s.hot>first.hot+E||
          (budget?!s.marginAllowed:!s.within)||s.marginReport.peak>Math.max(.5,first.marginReport.peak)+E||
          m.near>base.near||m.neither>base.neither||m.broken.length>base.broken.length||left(m)||count(m)>=count(base))continue
        const quality=6*count(m)+m.heads.length+1.4*s.single+2*s.singleFull+.12*s.excess+
          18*(100-s.coverage)+.27*percent(s)+.8*m.neither+.36*m.broken.length
        if(quality<score){best=m;score=quality}
      }
    }
    return best
  }
  // When the inner circle needs more room, try it together with modest
  // reductions at the perimeter. The position is changed before any
  // neighbour is reassigned. Keep every link between the other stations.
  function complete(p,holes,blocked,base,first,budget,fit,audit,trim,settle){
    if(base.round||base.bad||base.heads.length>48||!incomplete(base)||left(base)||first.area<1)return base
    let best=base,stats=first
    const indices=best.heads.flatMap((h,i)=>h.role==='Внутри'&&deficit(h,best.heads)?[i]:[])
    if(indices.length>6)return base
    for(const i of indices){
      const need=deficit(best.heads[i],best.heads)
      if(!need)continue
      const allow=budget?2:Math.min(1.6,Math.max(1.15,first.marginReport.peak))
      const choices=proposals(best,i,p,holes,blocked,fit,allow,budget,true)
      const ranked=[]
      for(const {g,targets,value,same} of choices){
        const heads=best.heads.map((h,j)=>i===j?{...g}:{...h})
        const links=same?best.links:best.links.filter(e=>!e.includes(i)).concat(targets.map(j=>[i,j]))
        const m={...best,heads,links}
        Object.assign(m,audit(m))
        if(m.near>best.near||m.unpaired>best.unpaired||left(m)||m.neither>best.neither+1||
          m.broken.length>best.broken.length+1||incomplete(m)>incomplete(best)-need)continue
        const s=Accurate.sections(p,holes,heads),off=percent(s)
        if(s.coverage<Math.max(95,stats.coverage-.4)||s.single>Math.max(4,stats.single+1.6)||
           s.peak>=8||s.singleFull>stats.singleFull+.5||s.preferred<stats.preferred-11||
           !budget&&off>first.spillLimit+2.5)continue
        const cost=14*(100-s.coverage)+1.4*s.single+2*s.singleFull+.16*s.excess+1.3*m.neither+
          .55*m.broken.length+.3*value+.33*off+(budget?0:12*Math.max(0,off-first.spillLimit))
        ranked.push({cost,m})
      }
      let trims=0
      for(const item of ranked.sort((a,b)=>a.cost-b.cost).slice(0,10)){
        let m=item.m,s=settle(m)
        if(!budget&&!s.within&&trims++<3){
          const v=trim(p,holes,m,s,first.spillLimit,audit,true)
          if(v!==m){m=v;s=settle(v)}
        }
        if(budget?!s.marginAllowed:!s.within)continue
        if(s.coverage<Math.max(95,first.coverage-.38)||s.marginReport.peak>allow+E||
           s.single>Math.max(4,first.single+1.6)||s.singleFull>first.singleFull+.5||
           s.preferred<first.preferred-11||m.neither>first.neither+1||
           m.broken.length>first.broken.length+1||incomplete(m)>incomplete(best)-need||left(m))continue
        best=m;stats=s;break
      }
    }
    return best
  }
  return {improve,count,incomplete,prune,complete}
})()
if(typeof module!=='undefined')module.exports=CircleReach
