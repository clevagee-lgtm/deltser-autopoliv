const test=require('node:test'),assert=require('node:assert/strict')
const I=require('../src/engine'),G=require('../src/geometry'),C=require('../src/catalog')
// Hand-drawn notch on the demonstration lawn. Units are metres.
const sketch=[[0.642,0.295],[5.277,0.482],[5.325,4.692],[9.004,4.917],[9.372,0.352],[11.451,0.509],[11.483,5.558],[0.843,5.421]]
const notch=[[0,0],[5,0],[5,4.2],[9,4.2],[9,0],[11.5,0],[11.5,5],[0,5]]
function check(d,p,terminal=false,stripMissing=0){
  assert.ok(d.heads.length>0)
  assert.equal(d.broken.length,terminal?1:0)
  if(terminal){
    assert.equal(d.neither,1)
    const ends=d.broken[0].map(i=>d.heads[i])
    assert.ok(ends.some(h=>h.name==='MP-1000')&&ends.some(h=>h.box))
    const missed=d.heads.filter(h=>!h.incoming.length)
    assert.equal(missed.length,stripMissing)
    assert.equal(d.stripMissing,stripMissing)
    assert.ok(missed.every(h=>h.box&&ends.includes(h)))
    assert.equal(d.warnings.some(t=>t.includes('не доходит вода от соседей')),stripMissing>0)
    assert.ok(d.spill<6.5)
  }
  assert.equal(d.bad,0)
  assert.equal(d.unpaired,0)
  assert.equal(d.near,0)
  assert.equal(d.missing,0)
  assert.equal(d.dry,0)
  assert.ok(d.overlap>=(terminal?88:97))
  for(let [i,h] of d.heads.entries()){
    assert.ok(G.contains(h.p,p)||p.some((v,k)=>G.dseg(h.p,v,G.next(p,k))<1e-6))
    assert.ok(h.neighbours.length)
    for(const j of h.neighbours){
      const broken=d.broken.some(e=>e.includes(i)&&e.includes(j))
      assert.equal(G.sector(h,d.heads[j].p)&&G.sector(d.heads[j],h.p),!broken,'both directions audited')
      assert.ok(d.heads[j].neighbours.includes(i))
    }
    assert.ok(!d.heads.slice(i+1).some(g=>G.dist(g.p,h.p)<.35),'no duplicates')
    if(h.box){
      const row=C.strips.find(s=>s.bar===h.bar&&s.series===h.series)
      assert.ok(h.factor>=.75&&h.factor<=1)
      assert.equal(h.width,row.w*h.factor)
      assert.ok(Math.abs(h.length-(h.sku==='MP-SS-530'?2:1)*row.l*h.factor)<1e-6)
    }else{
      assert.ok(h.r>=h.min-G.E&&h.r<=h.nominal+G.E)
      assert.ok(C.options(h.arc,h.series).some(o=>o.sku===h.sku&&o.bar===h.bar&&o.flow===h.flow))
    }
  }
}
function checkNarrow(d,p){
  assert.equal(d.heads.length,10)
  assert.equal(d.bad+d.near+d.missing+d.unpaired,0)
  assert.ok(d.coverage>=99.8&&d.overlap>94&&d.spill<5.6)
  assert.equal(d.links.length,7)
  assert.equal(d.neither,2)
  assert.equal(d.broken.length,2)
  assert.ok(d.heads.every(h=>h.series==='MP'&&h.bar===2.8&&G.contains(h.p,p)))
  for(const [i,j] of d.links){
    const a=d.heads[i],b=d.heads[j]
    const both=G.sector(a,b.p)&&G.sector(b,a.p)
    assert.equal(d.broken.some(([u,v])=>u===i&&v===j),!both)
    if(!both)assert.ok(a.box&&b.box&&G.dist(a.p,b.p)>4.5)
  }
  const strips=d.heads.filter(h=>h.box)
  assert.equal(strips.length,6)
  assert.equal(strips.filter(h=>h.name==='MP-LCS-515').length,3)
  assert.ok(strips.every(h=>h.width>=1.125&&h.length<=4.5&&Math.abs(h.width*3-h.length)<G.E))
}
test('one freehand lawn: broad corners, short connector and two strip runs',()=>{
  const d=I.design(sketch)
  checkNarrow(d,sketch)
  const left=d.heads.filter(h=>!h.box&&h.p[0]<6)
  assert.equal(left.length,4)
  assert.ok(left.every(h=>h.r>4.5))
  const pair=sketch.slice(0,2).map(q=>d.heads.findIndex(h=>G.dist(q,h.p)<.001))
  assert.ok(d.heads[pair[0]].neighbours.includes(pair[1]))
  const zones=I.zones(d.heads,20)
  assert.equal(zones.unassigned.length,0)
  assert.ok(zones.items.every(z=>new Set(z.ids.map(i=>d.heads[i].series+d.heads[i].bar)).size===1))
})
test('extra click on a slightly skew edge retains the mixed plan',()=>{
  const p=[sketch[0],G.add(G.lerp(sketch[0],sketch[1],.5),[0,.032]),...sketch.slice(1)]
  const d=I.design(p)
  checkNarrow(d,p)
})
test('economy mode keeps the same narrow layout if no safer alternative exists',()=>{
  const normal=I.design(sketch),d=I.design(sketch,[],{lessSpill:true})
  checkNarrow(d,sketch)
  assert.equal(d.spill,normal.spill)
  assert.ok(d.heads.length<=Math.ceil(normal.heads.length*1.35))
})
test('2.5 m stepped lawn keeps MP1000 on the end with strips at the junction',()=>{
  const p=[[0,0],[5,0],[5,3],[11,3],[11,5.5],[0,5.5]]
  const d=I.design(p)
  // A smaller throw at the step saves more than half the original 5 m²
  // of overspray. Allow one-way pairs and audit incoming water separately.
  assert.ok(d.heads.length<=13&&d.within&&d.spill<2.5)
  assert.equal(d.bad+d.near+d.missing+d.unpaired,0)
  assert.equal(d.dry,0)
  assert.ok(d.heads.every(h=>G.contains(h.p,p)&&h.incoming.length>0&&h.series==='MP'))
  assert.ok(d.heads.filter(h=>!h.box).every(h=>h.r>=h.min-G.E&&h.r<=h.nominal+G.E))
  assert.equal(d.heads.filter(h=>h.name==='MP-1000'&&Math.abs(h.p[0]-11)<G.E).length,2)
  assert.equal(d.heads.filter(h=>h.box).length,2)
})
test('notch is independent of starting corner, direction and rotation',()=>{
  for(const a of [0,27,89,180,297]){
    let p=notch.map(q=>G.add(G.rot(q,a*G.rad),[24,33]))
    if(a%2)p=[...p.slice(3),...p.slice(0,3)].reverse()
    const d=I.design(p)
    check(d,p,true)
    assert.equal(d.heads.length,10)
    assert.equal(d.heads.filter(h=>h.box).length,4)
    assert.ok(new Set(d.heads.map(h=>h.name)).size>=3)
  }
})
test('long strip between different widths and a narrow waist',()=>{
  for(const p of [[[0,0],[5,0],[5,3.8],[14,3.8],[14,0],[16.5,0],[16.5,5],[0,5]],[[0,0],[5,0],[5,2],[9,2],[9,0.2],[11.5,0.2],[11.5,5.2],[9,5.2],[9,3.2],[5,3.2],[5,5],[0,5]]]){
    const d=I.design(p)
    check(d,p,true,p.length===12?1:0)
    assert.ok(d.heads.length<=11)
    assert.ok(d.heads.filter(h=>h.box).length>=2)
  }
})
test('one radius on a simple lawn does not need extra precipitation rates',()=>{
  for(const w of [12,12.02]){
    const p=[[0,0],[w,0],[w,6],[0,6]]
    const d=I.design(p)
    check(d,p)
    assert.equal(d.heads.length,6)
    assert.equal(new Set(d.heads.map(h=>h.series)).size,1)
  }
})
test('new mixed patterns respect a no-water area and permitted paths',()=>{
  const outside=[[5.1,5.01],[8.9,5.01],[8.9,5.61],[5.1,5.61]]
  for(const type of ['dry','drip','path']){
    const d=I.design(notch,[{type,poly:outside}],{allowPaths:type!=='path'})
    assert.ok(d.heads.length>0)
    assert.ok(!d.heads.some(h=>G.intersects(h,outside)))
  }
})
