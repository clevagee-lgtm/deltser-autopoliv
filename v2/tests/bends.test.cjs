const test=require('node:test'),assert=require('node:assert/strict')
const I=require('../src/engine'),G=require('../src/geometry')
// Synthetic garden wrapping two sides of a patio. The oblique corner
// on the outer edge lies well off the chord used to estimate spacing.
const bent=[[0,0],[4.5,4.4],[-1.5,6.75],[-1.75,5.5],[-3.25,3.25],[-3.25,1.75],[-2.1,0.75],[-2.1,-2.4],[0.75,-5.6],[4,-5.75],[4.75,-4.75]]
const at=(d,p)=>d.heads.find(h=>G.dist(h.p,p)<1e-5)
const insideTurn=(p,i)=>G.mod(G.angle(p[i],p[(i+p.length-1)%p.length])-G.angle(p[i],G.next(p,i)))
test('a small excess over 270° uses the adjustable model and its actual flow',()=>{
  const d=I.design(bent),h=at(d,bent[0])
  assert.ok(insideTurn(bent,0)>270)
  assert.equal(h.sku,'MP-1000-210')
  assert.equal(h.arc,270)
  assert.equal(h.bar,2.8)
  assert.equal(h.flow,2.39)
  assert.ok(!G.sector(h,[1,0]),'the patio is outside the arc')
  assert.ok(G.sector(h,[-1,0]))
  assert.equal(d.heads.filter(h=>h.arc===360&&h.role!=='Внутри').length,0)
})
test('the intermediate head lands on the true bend, faces along both sides and reaches the next corner',()=>{
  for(const a of [0,.4,2.35]){
    const p=bent.map(q=>G.add(G.rot(q,a),[21,30]))
    const outline=a?[...p.slice(3),...p.slice(0,3)].reverse():p
    const d=I.design(outline),h=at(d,p[7]),next=at(d,p[8])
    assert.ok(h&&next,'retain both corners')
    assert.ok(Math.abs(h.arc-insideTurn(p,7))<1e-5)
    assert.ok(G.sector(h,p[6])&&G.sector(h,p[8]))
    assert.ok(next.incoming.includes(d.heads.indexOf(h)))
    assert.ok(d.heads.every(h=>h.role==='Внутри'||p.some((v,i)=>G.dseg(h.p,v,G.next(p,i))<1e-5)))
    assert.ok(d.coverage>=95&&d.spill/d.area<.20)
    assert.equal(d.missing,0)
    assert.ok(d.heads.length<=11)
    assert.ok(d.warnings.some(x=>x.includes('больше 5% площади газона')))
  }
})
const notch=t=>[[0,0],[8,0],[8,4],[4,4],[4+4*Math.tan(t*G.rad),8],[0,8]]
test('the 5° allowance keeps true sectors and honest links on either side of 270°',()=>{
  for(const delta of [-3,0,.1,2.5,5,9]){
    const p=notch(delta),d=I.design(p),h=at(d,p[3])
    assert.ok(h&&d.coverage>=95)
    if(delta>5){
      assert.equal(h.arc,270)
      assert.equal(h.series,'MP')
      assert.ok(d.warnings.some(s=>s.includes('больше 275°')))
      assert.ok(h.originalArc>275&&h.originalArc<360)
    }else{
      assert.ok(Math.abs(h.arc-Math.min(270,270+delta))<1e-5)
      assert.ok(h.sku.endsWith('-210'))
    }
    for(let [i,g] of d.heads.entries())if(g!==h)
      assert.equal(g.incoming.includes(d.heads.indexOf(h)),G.sector(h,g.p),'reach at '+delta+' to '+i)
    if(delta>0&&delta<=5)assert.ok(d.broken.some(pair=>pair.includes(d.heads.indexOf(h))))
  }
  const q=I.design([[0,0],[8,0],[8,8],[0,8]].map(p=>G.mul(p,2.5)))
  assert.equal(at(q,[10,10]).arc,360)
})
test('an actual exclusion in the notch stays dry under both radius policies',()=>{
  const p=notch(1.7),block=[[4.08,4.06],[8.3,4.06],[8.3,8.6],[4.21,8.6]]
  for(const lessSpill of [false,true]){
    const d=I.design(p,[{poly:block,type:'dry'}],{lessSpill})
    assert.equal(at(d,p[3]).arc,270)
    assert.ok(!d.heads.some(h=>G.intersects(h,block)))
    assert.ok(d.coverage>=95)
  }
})
