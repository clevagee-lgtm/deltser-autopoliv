const test=require('node:test'),assert=require('node:assert/strict')
const G=require('../src/geometry'),I=require('../src/engine'),O=require('../src/overrun'),C=require('../src/catalog')
const rect=(w,h)=>[[0,0],[w,0],[w,h],[0,h]]
const close=(a,b,tol=.001)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b)
test('outside distance is measured from the closest edge in metres, not from the site area',()=>{
  for(const w of [3,30]){
    const p=rect(w,w),one={p:[1,w/2],r:1.2,start:160,arc:40}
    const s=I.sample(p,[],[one],true,true),repeat=I.sample(p,[],[one,one],true,true)
    close(s.marginReport.peak,.2)
    close(s.spill,repeat.spill)
    close(G.dist(s.marginReport.point.p,s.marginReport.point.edge),.2)
    close(repeat.marginReport.peak,s.marginReport.peak)
  }
  const d=I.sample(rect(30,30),[],[{p:[3,16],r:4,start:140,arc:80}],true,true)
  close(d.marginReport.peak,1)
  assert.ok(d.spill/d.area<.05)
})
test('strip corners, a half-metre threshold, and rotation keep true Euclidean distances',()=>{
  const t=.47,spin=q=>G.add([21,-10],G.rot(q,t))
  const box=[[-.3,-.4],[1,-.4],[1,1],[-.3,1]].map(spin)
  const p=rect(3,3).map(spin)
  const {peak,point}=O.measure(p,[{box,p:box[2]}])
  close(peak,.5)
  close(G.dist(point.edge,spin([0,0])),0)
  const s=I.sample(rect(3,3),[],[{p:[1.5,1.5],r:1.5,start:0,arc:360}],true,true)
  close(s.marginReport.peak,0)
  assert.equal(s.marginReport.point,null)
})
test('the 1 / 2–3 / 4+ areas partition a lawn and isolate a lone full circle',()=>{
  const p=rect(5,5),ring={p:[2.5,2.5],r:4,start:0,arc:360}
  for(let n=1;n<=5;n++){
    const d=I.sample(p,[],Array(n).fill(ring),true)
    close(d.single,n===1?100:0)
    close(d.singleFull,d.single)
    close(d.preferred,n===2||n===3?100:0)
    close(d.single+d.preferred+d.excess,d.coverage)
    close(d.preferred+d.excess,d.overlap)
  }
  const half=I.sample(p,[],[{...ring,arc:180}],true)
  close(half.singleFull,0)
  close(half.single,50,1)
})
// Synthetic sloping lawn with two different widths and a shallow return.
const outline=[[0,0],[17,0],[17,7],[13,8],[10,8],[8,6],[5,6],[0,2.2]]
test('irregular perimeter uses distinct throws, actual catalogue rows and audited neighbours',()=>{
  for(const a of [0,.57]){
    let p=outline.map(q=>G.add(G.rot(q,a),[3,17]))
    if(a)p=p.slice(2).concat(p.slice(0,2)).reverse()
    const d=I.design(p)
    assert.ok(d.within&&d.single<6&&d.preferred>60)
    assert.ok(d.heads.length<=13)
    assert.ok(Math.max(...d.heads.map(h=>h.r))>5)
    assert.ok(Math.min(...d.heads.map(h=>h.r))<4.31)
    for(const [i,h] of d.heads.entries()){
      assert.ok(h.series==='MP'&&G.contains(h.p,p))
      assert.ok(C.options(h.arc,h.series).some(row=>row.sku===h.sku&&row.bar===h.bar&&row.flow===h.flow&&h.r>=row.min-G.E&&h.r<=row.nominal+G.E))
      assert.deepEqual(h.incoming,d.heads.flatMap((g,j)=>i!==j&&G.sector(g,h.p)?[j]:[]))
    }
    const mark=d.marginReport.point
    if(mark)close(G.dist(mark.edge,mark.p),d.marginReport.peak)
  }
})
test('a protected patch beyond the boundary is still forbidden even at a short distance',()=>{
  const patch=[[3,-.01],[5,-.01],[5,-.25],[3,-.25]]
  const pair=I.design(outline,[{type:'dry',poly:patch}],{both:true})
  for(const d of Object.values(pair)){
    assert.ok(d.heads.length>0)
    assert.ok(d.heads.every(h=>!G.intersects(h,patch)))
  }
})
test('the per-lawn allowance includes 2 m, never a fourth position or an overlong ray',()=>{
  const rule=perHead=>O.budget({peak:Math.max(...perHead),perHead})
  assert.deepEqual(rule([.5,.2,.51,1,2,.5]),{allowed:true,ids:[2,3,4]})
  assert.equal(rule([.51,.6,.7,.8]).allowed,false)
  assert.equal(rule([2.001]).allowed,false)
  assert.equal(rule([1.95,1.95,1.95]).allowed,true)
  assert.equal(rule([1.1,1.2,1.3]).allowed,true)
  const p=rect(3,3),corner={p:[0,0],r:1.5,start:0,arc:360}
  assert.deepEqual(O.budget(O.measure(p,[corner])),{allowed:true,ids:[0]})
  assert.equal(O.budget(O.measure(p,Array(4).fill(corner))).allowed,false)
})
test('two alternatives reduce count only if coverage and per-nozzle limits are met',()=>{
  const p=rect(14,3.5),{regular,budget}=I.design(p,[],{both:true})
  assert.equal(regular.heads.length,10)
  assert.equal(budget.heads.length,8)
  assert.equal(budget.saved,2)
  assert.ok(budget.within&&budget.coverage>99&&budget.single<4&&budget.preferred>75)
  assert.ok(budget.marginAllowed&&budget.beyond.length<=3&&budget.marginReport.peak<=2)
  assert.deepEqual(budget.heads,I.design(p,[],{budget:true}).heads)
  assert.deepEqual(regular.heads,I.design(p).heads)
  const square=I.design(rect(10,10),[],{both:true})
  assert.equal(square.budget.saved,0)
  assert.deepEqual(square.regular.heads,square.budget.heads)
  assert.ok(square.budget.heads.every(h=>h.sku==='MP-3500-90'))
})
test('a lawn can need four moderate overruns in regular mode but not in budget mode',()=>{
  const {regular,budget}=I.design(rect(23,8.3),[],{both:true})
  assert.equal(regular.beyond.length,4)
  assert.equal(regular.marginAllowed,false)
  assert.ok(budget.within&&budget.beyond.length<=3&&budget.marginReport.peak<=2)
  assert.ok(budget.coverage>=99&&budget.heads.length<regular.heads.length)
})
