const test=require('node:test')
const assert=require('node:assert/strict')
const I=require('../src/engine'),G=require('../src/geometry'),Draw=require('../src/drawing')
const rect=(w,h)=>[[0,0],[w,0],[w,h],[0,h]]
const near=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol,a+' ≠ '+b)

function check(p,exclude=[],min=99){
  const pair=I.design(p,exclude,{both:true})
  for(const d of [pair.regular,pair.budget]){
    assert.ok(d.heads.length&&d.within&&d.coverage>=min)
    assert.ok(d.budget?d.beyond.length<=3&&d.marginReport.peak<=2+G.E:d.spill<=d.spillLimit*d.area/100+G.E)
    for(const [i,h] of d.heads.entries()){
      assert.ok(G.contains(h.p,p))
      assert.ok(!exclude.some(v=>G.intersects(h,v.poly)))
      const source=d.heads.flatMap((g,j)=>i!==j&&G.dist(g.p,h.p)>G.E&&G.sector(g,h.p)?[j]:[])
      assert.deepEqual(h.incoming,source)
      assert.ok(source.length,'a head must be reached by at least one other head')
      if(h.arc===360)for(const j of h.neighbours)assert.ok(G.sector(h,d.heads[j].p))
    }
    const perc=d.preferred+d.single+d.excess
    near(perc,d.coverage,.01)
  }
  return pair
}
test('all fast drawing tools return ordinary vertices, measured in the original plan',()=>{
  const q=Draw.shape('rect',[[5,18],[10,14]])
  near(Math.abs(G.area(q)),20)
  const c=Draw.shape('circle',[[5,3],[8,3]])
  assert.equal(c.length,32)
  for(const p of c)near(G.dist(p,[5,3]),3)
  const oval=[[3,4],[9,12],[4.4,9.2]]
  assert.equal(Draw.validate('oval',oval,20,20),'')
  const s=Draw.shape('oval',oval)
  near(G.dist(s[0],s[16]),10)
  near(G.dist(s[8],s[24]),4)
  near(G.dist(s[8],oval[2]),0)
  assert.ok(Draw.validate('oval',[[1,1],[9,1],[4,6]],20,20))
  assert.ok(Draw.validate('rect',[[1,2],[4,2]],20,20))
  assert.ok(Draw.validate('circle',[[2,2],[5,2]],20,20))
  assert.equal(Draw.hints('rect',[[2,2],[6,10]],.5,String),'2 × 4 м')
})
test('paired strip runs on long narrow lawns use the real corners after rotation and reflection',()=>{
  for(const [w,h,n] of [[13.2,2.5,8],[25,2.8,14]]){
    for(const sign of [1,-1]){
      const p=rect(w,h).map(([x,y])=>G.add([22,16],G.rot([x*sign,y],.49)))
      const {regular}=check(p)
      assert.ok(regular.heads.length<=n&&regular.heads.every(v=>v.box&&v.series==='MP'))
      assert.ok(regular.preferred>75)
      assert.equal(regular.broken.length,0)
      for(const q of p)assert.ok(regular.heads.some(v=>G.dist(q,v.p)<1e-5))
    }
  }
})
test('disk size controls layout, full-circle reach, approved family and distinct pressure',()=>{
  for(const [r,family,n] of [[2.9,'Static',7],[6.3,'MP',15],[11.6,'Rotor',7]]){
    const p=Draw.shape('circle',[[30,30],[30+r,30]])
    const {regular:d}=check(p,[],95)
    assert.ok(d.heads.length<=n&&d.heads.every(h=>h.series===family))
    assert.ok(d.heads.every(h=>family==='Static'?h.bar===2:h.bar===2.8||h.bar===3))
    assert.equal(d.circleGaps,0)
    assert.ok(d.heads.filter(h=>h.arc===360).length>=(r===6.3?4:1))
  }
})
test('a short separate lawn uses static heads while keeping the main lawn on MP',()=>{
  const a=check(rect(5.3,2.1)),b=check(rect(14,7))
  for(const key of ['regular','budget']){
    const s=a[key].heads,m=b[key].heads
    assert.ok(s.every(h=>h.series==='Static'&&h.bar===2))
    assert.ok(m.every(h=>h.series==='MP'))
    const zones=I.zones([...s,...m],80)
    assert.equal(zones.unassigned.length,0)
    assert.ok(zones.items.every(z=>z.ids.every(i=>i<s.length)||z.ids.every(i=>i>=s.length)))
  }
})
test('a shifted dry island is never traded for fewer heads or a longer throw',()=>{
  const p=rect(14,10),hole=rect(3,3).map(v=>G.add(v,[5,3]))
  for(const angle of [0,1.31]){
    const move=v=>G.add([17.32,23.1],G.rot(v,angle))
    const {regular:d,budget:b}=check(p.map(move),[{type:'dry',poly:hole.map(move)}])
    near(d.area,131,1.5)
    assert.ok(d.preferred>75&&b.preferred>75)
    assert.ok(b.heads.length<=d.heads.length)
  }
})
test('a dry strip and a crossing path split the lawn without removing nearby watered corners',()=>{
  const p=rect(16,16)
  const x=[{type:'path',poly:[[7,-1],[9,-1],[9,17],[7,17]]},
    {type:'dry',poly:[[-2,7],[20,7],[20,9],[-2,9]]}]
  const d=check(p,x).regular
  assert.ok(d.dry<.02&&d.marginReport.peak<.03)
  for(const q of p)assert.ok(d.heads.some(v=>G.dist(q,v.p)<1e-5))
})
