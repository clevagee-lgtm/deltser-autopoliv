const test=require('node:test')
const assert=require('node:assert/strict')
const I=require('../src/engine'),G=require('../src/geometry')
const taper=(length,small,large)=>[[0,0],[length,0],[length,large],[0,small]]
function compare(p,x=[],min=98){
  const pair=I.design(p,x,{both:true})
  for(const d of [pair.regular,pair.budget]){
    assert.ok(d.within&&!d.bad&&!d.near&&d.coverage>=min)
    assert.ok(d.budget?d.marginReport.peak<=2+G.E&&d.beyond.length<=3:d.spill<=d.area*.05+G.E)
    for(const [i,h] of d.heads.entries()){
      assert.equal(h.series,'MP')
      assert.ok(G.contains(h.p,p))
      assert.ok(x.every(v=>!G.intersects(h,v.poly)))
      assert.deepEqual(h.incoming,d.heads.flatMap((v,j)=>j!==i&&G.sector(v,h.p)?[j]:[]))
      assert.ok(h.incoming.length)
      if(!h.box)continue
      assert.equal(h.bar,2.8)
      assert.ok(h.factor>=.75-G.E&&h.factor<=1+G.E)
      assert.ok(Math.abs(Math.abs(G.area(h.box))-h.length*h.width)<1e-5)
      assert.ok(Math.abs(h.width*3-h.r)<G.E)
      assert.ok(Math.abs(h.length-h.r*(h.sku==='MP-SS-530'?2:1))<G.E)
    }
  }
  return pair
}
test('long taper changes from strips to sectors on the actual outline under reflection',()=>{
  for(const sign of [-1,1]){
    const p=taper(24,1.55,4.2).map(([x,y])=>G.add([47,25],G.rot([x*sign,y],.33)))
    const {regular:d,budget:b}=compare(p)
    assert.ok(d.heads.some(h=>h.sku==='MP-RCS-515')&&d.heads.some(h=>h.sku==='MP-LCS-515'))
    assert.ok(d.heads.some(h=>h.sku==='MP-SS-530')&&d.heads.some(h=>h.name==='MP-1000'))
    assert.ok(b.heads.length<=d.heads.length&&d.heads.length<=16)
    assert.ok(d.marginReport.peak<.5)
  }
})
test('a short cap drawn at an angle does not deflect the entire strip',()=>{
  const p=[[0,0],[28,0],[27.91,2.04],[5,1.9],[5,2.45],[4.5,2.5],[4.5,7],[0,7]]
  const {regular:d}=compare(p)
  assert.ok(d.heads.some(h=>h.box)&&d.heads.some(h=>!h.box))
  assert.ok(d.marginReport.peak<.5)
})
test('paired strips follow the actual, slightly non-parallel long edges',()=>{
  const p=[[0,0],[16,0],[15.94,2.77],[.04,2.83]]
  const {regular:d}=compare(p)
  assert.ok(d.coverage>99.8&&d.spill<.01*d.area)
  assert.ok(d.heads.every(h=>h.box)&&d.heads.some(h=>h.factor<1))
})
test('short and long connectors spray into the narrow arm without an isolated strip',()=>{
  for(const [x,y] of [[9,4.2],[14,3.8]]){
    const p=[[0,0],[5,0],[5,y],[x,y],[x,0],[x+2.5,0],[x+2.5,5],[0,5]]
    const {regular:d}=compare(p)
    assert.equal(d.dry,0)
    assert.ok(d.overlap>=95&&d.broken.length<=1)
    assert.ok(d.heads.some(h=>h.name==='MP-1000')&&d.heads.some(h=>h.sku==='MP-SS-530'))
  }
})
test('an offset on a narrow bank keeps the full and reduced strip footprints',()=>{
  const p=[[0,0],[25,0],[24.97,11.5],[19.4,11.5],[19.4,10],[17.5,10],[17.5,7.3],[17,7.3],[17,1.8],[11,1.8],[11,1.36],[-.07,1.4]]
  const {regular:d}=compare(p)
  assert.ok(d.heads.some(h=>h.box&&h.factor<1)&&d.heads.some(h=>h.box&&h.factor===1))
})
test('paired strips stay aligned when both edges are within the strip range',()=>{
  const {regular:d}=compare(taper(18,1.28,2.9))
  assert.ok(d.heads.every(h=>h.box))
  assert.ok(d.preferred>65)
})
test('the long arms of a U share a wide end without co-located sprinklers',()=>{
  const p=[[0,0],[10.5,0],[10.5,8.6],[0,8.6],[0,7.3],[6.2,7.3],[6.2,1.3],[0,1.3]]
  const {regular:d}=compare(p)
  assert.ok(d.heads.some(h=>h.box)&&d.heads.some(h=>!h.box))
  assert.ok(d.single<3&&d.marginReport.peak<.5)
})
test('a narrow connector between two broad ends uses true side strips',()=>{
  const p=[[0,0],[30,0],[30,5.1],[27.16,5.1],[27.16,2.02],[6.4,2.02],[6.4,5.1],[0,5.1]]
  const {regular:d}=compare(p)
  assert.ok(d.heads.filter(h=>h.sku==='MP-SS-530').length>=6)
  assert.ok(d.marginReport.peak<.5)
})
test('no strip or enlarged sector may enter an external exclusion',()=>{
  const p=taper(24,1.55,4.2),fence=[[2,-.01],[22,-.01],[22,-2],[2,-2]]
  const pair=I.design(p,[{type:'dry',poly:fence}],{both:true})
  for(const d of Object.values(pair)){
    assert.ok(d.heads.length&&d.coverage>=95)
    assert.ok(d.heads.every(h=>!G.intersects(h,fence)))
  }
})
