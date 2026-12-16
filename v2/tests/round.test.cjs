const test=require('node:test'),assert=require('node:assert/strict')
const I=require('../src/engine'),G=require('../src/geometry'),C=require('../src/catalog')
const oval=(a,b,n=24,t=0)=>Array.from({length:n},(_,i)=>{
  const angle=2*Math.PI*i/n+t
  return [a*Math.cos(angle),b*Math.sin(angle)]
})
const f=v=>Math.round(v*100)
const counts=d=>d.heads.reduce((m,h)=>{m[h.sku]=(m[h.sku]||0)+1;return m},{})
function check(p,d,limit=5){
  assert.ok(d.within&&d.coverage>=95&&d.spill<=limit/100*d.area+G.E)
  assert.ok(!d.bad&&!d.missing&&!d.near&&!d.unpaired)
  for(const [i,h] of d.heads.entries()){
    assert.ok(G.contains(h.p,p))
    assert.ok(h.r<=h.nominal+G.E&&h.r>=h.min-G.E)
    assert.ok(h.arc===360?G.strict(h.p,p):G.boundary(h.p,p))
    assert.ok(h.incoming.length>0)
    const incoming=d.heads.flatMap((g,j)=>i!==j&&G.sector(g,h.p)?[j]:[])
    assert.deepEqual(h.incoming,incoming)
    assert.ok(C.options(h.arc,h.series).some(row=>row.sku===h.sku&&row.bar===h.bar))
  }
  assert.deepEqual(d.broken,d.links.filter(([i,j])=>!d.heads[i].incoming.includes(j)||!d.heads[j].incoming.includes(i)))
}
test('the entire short-range 800 series stays unavailable in all catalogue modes',()=>{
  for(const family of ['MP','Static','Rotor','MP800','MP815','MP820','MP-820','MP-800SR']){
    for(let a=1;a<=360;a++){
      const list=C.options(a,family)
      if(/8/.test(family))assert.equal(list.length,0)
      for(const h of list)assert.doesNotMatch(h.sku,/^MP[ -]?8/i)
    }
  }
  for(const family of ['MP','Static'])for(const slot of ['LCS-515','RCS-515','SS-530']){
    assert.doesNotMatch(C.stripModel(family,slot).name,/^MP[ -]?8/i)
  }
})
test('round lawn with inward chords has six perimeter heads and mutual coverage from the centre',()=>{
  for(const r of [1.5,2.4,3.5,4,5.6,7,9]){
    const p=oval(r,r),d=I.design(p)
    assert.equal(d.heads.length,7,'R='+r)
    check(p,d)
    assert.equal(d.links.length,12)
    assert.equal(d.broken.length,0)
    assert.equal(d.heads.filter(h=>h.arc===360).length,1)
    assert.ok(d.heads.every(h=>h.series===(r<3?'Static':'MP')))
    assert.ok(d.heads.filter(h=>h.arc!==360).every(h=>h.arc>=117&&h.arc<=130))
  }
})
test('an elongated lawn uses one line of full-circle heads, shorter throws at the ends',()=>{
  const p=oval(9,5.5),d=I.design(p)
  assert.deepEqual(counts(d),{'MP-1000-90':4,'MP-2000-90':2,'MP-2000-360':3})
  check(p,d)
  const centres=d.heads.filter(h=>h.arc===360).sort((a,b)=>a.p[0]-b.p[0])
  assert.ok(centres.every(h=>Math.abs(h.p[1])<.06))
  assert.ok(centres[1].r>centres[0].r&&centres[1].r>centres[2].r)
  assert.equal(d.links.length,14)
  assert.ok(d.overlap>=90)
  assert.ok(d.heads.every(h=>h.arc===360||h.incoming.some(i=>d.heads[i].arc===360)))
})
test('sparse and dense traces, start point, winding and rotation keep the oval topology',()=>{
  for(const n of [12,18,32,80]){
    const p=oval(9,5.5,n,.13).map(q=>G.add(G.rot(q,.79),[42,33]))
    if(n!==18)p.reverse()
    p.push(...p.splice(0,3))
    const d=I.design(p)
    assert.equal(d.heads.length,9)
    assert.equal(d.heads.filter(h=>h.arc===360).length,3)
    check(p,d)
    const other=I.design(p,[],{lessSpill:true})
    check(p,other)
    assert.ok(other.spill<=d.spill+G.E&&other.dry<=d.dry+G.E)
  }
})
test('only ellipses allow up to 12% spill and still require 95% coverage',()=>{
  const s={area:100,dry:5,coverage:95,spill:12,spillLimit:12}
  assert.ok(I.within(s))
  assert.ok(!I.within({...s,spill:12.01})&&!I.within({...s,coverage:94.99})&&!I.within({...s,dry:5.01}))
  assert.ok(!I.within({...s,spill:5.01,spillLimit:5}))
  for(const p of [oval(5,5),oval(5.25,5),[[0,0],[11,0],[11,8],[0,8]]]){
    assert.equal(I.design(p).spillLimit,5)
  }
})
test('small ovals preserve exact outgoing reach from both centres while fitting the 12% limit',()=>{
  for(const n of [12,16,24,36,60]){
    const p=oval(4.5,3,n).map(v=>G.rot(v,-.57))
    const d=I.design(p)
    assert.equal(d.spillLimit,12)
    assert.deepEqual(counts(d),{'MP-1000-90':2,'MP-2000-90':2,'MP-1000-360':2})
    check(p,d,12)
    for(const h of d.heads){
      if(h.arc===360)assert.ok(h.neighbours.every(j=>G.sector(h,d.heads[j].p)))
      else assert.ok(h.incoming.some(j=>d.heads[j].arc===360))
    }
  }
})
test('irregular extra clicks on one circular arc do not shift the centre',()=>{
  const p=oval(5,5,16)
  for(let n=0;n<5;n++)p.splice(1,0,G.lerp(p[0],p[1],.5))
  const d=I.design(p)
  check(p,d)
  const h=d.heads.find(h=>h.arc===360)
  assert.ok(h&&f(h.p[0])===0&&f(h.p[1])===0)
})
test('a notch and a dry island cannot be filled by an idealized oval',()=>{
  const p=oval(9,5.5,16),q=p.slice()
  q[2]=[2,1]
  const hole=[[-1,-.8],[1,-.8],[1,.8],[-1,.8]]
  assert.ok(!I.design(q).round)
  const d=I.design(p,[{type:'dry',poly:hole}])
  assert.ok(!d.round&&d.heads.every(h=>!G.intersects(h,hole)))
  const edge=[[8.95,-.1],[9.5,-.1],[9.5,.1],[8.95,.1]]
  assert.ok(I.design(p,[{type:'dry',poly:edge}]).heads.every(h=>!G.intersects(h,edge)))
})
