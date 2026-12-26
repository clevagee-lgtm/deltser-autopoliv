// Reduce a row only after re-spacing it between its fixed endpoints.
// Preserve lateral links to other rows and never cut across a corner.
const EdgeRows=(()=>{
  const G=typeof require==='function'?require('./geometry.js'):Geo
  const O=typeof require==='function'?require('./overrun.js'):Overrun
  const {E,dist,lerp,intersects,sector,next}=G
  const unfed=m=>m.heads.filter(h=>!h.incoming.length).length
  function runs(p,heads){
    const choices=[]
    for(const [k,a] of p.entries()){
      const b=next(p,k)
      if(dist(a,b)<4)continue
      const row=heads.flatMap((h,i)=>h.arc!==360&&!h.box&&!h.tip&&!h.bend&&G.dseg(h.p,a,b)<1e-5?[i]:[])
        .sort((i,j)=>dist(a,heads[i].p)-dist(a,heads[j].p))
      for(let i=0;i<row.length-1;i++){
        for(let j=i+1;j<row.length&&j-i<=7;j++){
          const last=heads[row[j-1]],h=heads[row[j]]
          if(!last.neighbours.includes(row[j])||last.series!==h.series)break
          const length=dist(heads[row[i]].p,h.p),pitch=length/(j-i-1)
          if(j-i>=2&&pitch<=(h.series==='Static'?3.7:h.series==='MP'?9.1:14.3)+E)
            choices.push({ids:row.slice(i,j+1),pitch})
          if(h.arc<128||h.arc>190||h.neighbours.length!==2)break
        }
      }
    }
    return choices
  }
  function change(m,{ids,pitch},blocked,fit,audit,grow){
    const {heads,links}=m,a=heads[ids[0]],b=heads[ids.at(-1)]
    const n=ids.length-2,removed=ids[n]
    const positions=new Map()
    for(let k=0;k<=n;k++){
      const i=k===n?ids.at(-1):ids[k],h=heads[i]
      const end=!k||k===n
      const q=end?h.p:lerp(a.p,b.p,k/n)
      if(end&&!grow){positions.set(i,h);continue}
      const cap=h.series==='MP'?10.7:h.series==='Rotor'?14.3:3.7
      const need=Math.max(pitch,end?h.need||0:0)
      const aim=end?Math.max(h.r,pitch):Math.max(pitch,Math.min(pitch*1.1,h.r))
      if(h.name==='MP-1000'&&h.need<=3+E&&end&&aim>4.3+E)return
      const g=fit({p:q,role:h.role,start:h.start,arc:h.arc},need,h.series,blocked,cap,aim)
      if(!g||g.arc!==h.arc||g.r<pitch-E&&!end||blocked.some(v=>intersects(g,v)))return
      positions.set(i,{...h,...g,originalStart:h.originalStart,originalArc:h.originalArc})
    }
    const index=i=>i>removed?i-1:i
    const list=heads.flatMap((h,i)=>i===removed?[]:[{...positions.get(i)||h}])
    const pairs=links.filter(v=>!v.includes(removed)).map(v=>v.map(index))
    const link=[index(ids[n-1]),index(ids.at(-1))]
    if(!pairs.some(v=>v.includes(link[0])&&v.includes(link[1])))pairs.push(link)
    const result={...m,heads:list,links:pairs}
    Object.assign(result,audit(result))
    if(result.near>m.near||result.unpaired>m.unpaired||result.missing>m.missing||unfed(result)>unfed(m)||
      result.neither>m.neither||result.broken.length>m.broken.length||result.largeGaps>m.largeGaps+1)return
    if(list.some(h=>h.arc===360&&h.neighbours.some(j=>!sector(h,list[j].p))))return
    return result
  }
  function reduce(p,holes,blocked,base,first,budget,fit,sample,audit){
    if(base.round||base.bad||base.flags.length||base.heads.length<7||base.heads.length>44||
      p.length>40||p.length<=4&&!holes.length||!first.area||first.coverage<95||!base.broken.length)return base
    const valid=s=>s.coverage>=Math.max(95,first.coverage-(budget?.18:.08))-E&&
      s.dry<=first.dry+(budget?.25:.12)+E&&s.single<=Math.max(2.5,first.single+(budget?1.5:.65))+E&&
      s.singleFull<=first.singleFull+.18&&s.preferred>=first.preferred-(budget?2.2:1.2)&&
      s.peak<=Math.max(7,first.peak)&&s.hot<=first.hot+E&&
      (budget?O.budget(s.marginReport).allowed:s.spill<=.05*s.area+E&&s.marginReport.peak<=Math.max(.5,first.marginReport.peak)+E)
    const off=s=>100*s.spill/s.area
    const cost=(m,s)=>14*(100-s.coverage)+1.4*s.single+1.6*s.singleFull+.12*s.excess+.71*m.broken.length+
      1.2*m.neither+.64*m.deficit+.27*m.largeGaps+(budget?.25:.65)*off(s)
    let current=base
    for(let pass=0;pass<4;pass++){
      const options=[],seen=new Set()
      for(const row of runs(p,current.heads)){
        for(const grow of [true,false]){
          const m=change(current,row,blocked,fit,audit,grow)
          if(!m)continue
          const key=m.heads.map(h=>h.p.join()+','+h.r).join('/')
          if(seen.has(key))continue
          seen.add(key)
          const s=sample(p,holes,m.heads,false)
          if(s.coverage<Math.max(94,first.coverage-1)||s.single>Math.max(4,first.single+2.6)||!budget&&off(s)>6)continue
          options.push({m,score:cost(m,s)})
        }
      }
      let next=null,best=cost(base,first)+(budget?3.5:1.7)
      for(const {m} of options.sort((a,b)=>a.score-b.score).slice(0,7)){
        const s=sample(p,holes,m.heads,true,true)
        if(!valid(s))continue
        const score=cost(m,s)+(budget?.7:2.4)*Math.max(0,s.marginReport.peak-first.marginReport.peak)
        if(score<best){best=score;next=m}
      }
      if(!next)break
      current=next
    }
    return current
  }
  // A corner strip can water back along a narrowing side where a
  // sector cannot be extended without flooding the opposite edge.
  // Keep the tip itself and every real corner fixed on the drawing.
  function returnSpray(p,holes,blocked,base,first,fit,stripHead,sample,audit){
    if(holes.length||!unfed(base)||base.round||base.bad||base.heads.length>36||
      base.heads.some(h=>h.series!=='MP')||!first.area)return base
    const trials=[]
    for(const [j,g] of base.heads.entries()){
      if(g.incoming.length||!(g.tip||!g.box&&g.arc<=65))continue
      for(const i of g.neighbours){
        const h=base.heads[i]
        if(h.tip||h.box||h.arc===360||!h.incoming.length)continue
        const k=p.findIndex((a,k)=>G.dseg(g.p,a,next(p,k))<E&&G.dseg(h.p,a,next(p,k))<E)
        if(k<0)continue
        const fixedCorner=h.bend||p.some(x=>dist(x,h.p)<.025)
        const d=dist(g.p,h.p),a=p[k],b=next(p,k)
        const side=dist(b,g.p)<dist(b,h.p)?1:-1
        const bearing=G.angle(h.p,g.p)
        const c=h.neighbours.find(l=>l!==j&&G.dseg(base.heads[l].p,a,b)<E&&
          dist(g.p,base.heads[l].p)>d+.5)
        const f=c==null?null:base.heads[c],span=f?dist(g.p,f.p):0
        function tryIt(s,other){
          const heads=base.heads.map((v,l)=>l===i?other||s:{...v})
          if(heads.some(v=>!G.contains(v.p,p))||blocked.some(v=>intersects(s,v)||other&&intersects(other,v)))return
          let links=base.links
          if(other){
            const id=heads.length
            links=links.filter(pair=>!pair.includes(i)||!pair.includes(j)).concat([[j,id],[id,i]])
            heads.push(s)
          }
          const m={...base,heads,links}
          Object.assign(m,audit(m))
          if(m.near>base.near||m.unpaired>base.unpaired||m.missing>base.missing||unfed(m)>=unfed(base)||
            m.neither>base.neither||!heads[j].incoming.length)return
          const t=sample(p,holes,heads,false)
          if(t.coverage<Math.max(94,first.coverage-1)||t.single>Math.max(7.5,first.single+1)||t.spill>.06*t.area||t.peak>7)return
          const rank=12*(100-t.coverage)+1.55*t.single+.13*t.excess+
            (other?2:0)+t.spill*100/t.area+1.4*m.neither+.36*m.broken.length+20*unfed(m)
          trials.push({m,rank})
        }
        for(const r of [3.375,3.55,3.75,4,4.2,4.5]){
          const q=lerp(g.p,h.p,r/d)
          if(G.dseg(q,a,b)>E)continue
          const s={...stripHead('MP',side>0?'RCS-515':'LCS-515',q,bearing,side,r/4.5),bank:true}
          // A true corner must stay in place. If there is enough room,
          // return along the same edge with one intermediate strip.
          if(g.tip&&d-r>=.35&&sector(g,q)&&sector(h,q))tryIt({...s},{...h})
          if(fixedCorner)continue
          if(Math.abs(r-d)<.85)tryIt(s)
          if(!f||span-r<5.4||span-r>9||!g.tip)continue
          for(const ratio of [.5,.55,.6,.65]){
            const length=(span-r)*ratio
            const pos=lerp(f.p,g.p,length/span)
            const limit=Math.max(length,span-r-length)
            if(limit>4.5)continue
            const item=fit({p:pos,role:'Край',arc:180,start:side===1?bearing:bearing+180},limit,'MP',blocked,10.7)
            if(item)tryIt({...s},item)
          }
        }
      }
    }
    for(const {m} of trials.sort((a,b)=>a.rank-b.rank).slice(0,12)){
      const s=sample(p,holes,m.heads,true,true)
      if(s.coverage>=Math.max(95,first.coverage-.2)&&s.single<=Math.max(6.5,first.single+.5)&&
        s.singleFull<=first.singleFull+.2&&(s.preferred>=first.preferred-9||
          !unfed(m)&&s.peak<=5&&s.preferred>=Math.max(65,first.preferred-12)&&s.dry<=first.dry+.025)&&s.peak<=7&&
        s.spill<=.05*s.area+E&&s.marginReport.peak<=Math.max(.82,first.marginReport.peak)+E)return m
    }
    return base
  }
  return {reduce,returnSpray}
})()
if(typeof module!=='undefined')module.exports=EdgeRows
