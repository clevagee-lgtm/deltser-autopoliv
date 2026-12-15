const test=require('node:test'),assert=require('node:assert/strict')
const I=require('../src/engine'),G=require('../src/geometry'),C=require('../src/catalog')
const rect=(w,h)=>[[0,0],[w,0],[w,h],[0,h]]
const wedge=[[0,0],[15.75,-.062],[15.656,7.673],[.062,2.889]]
test('widening lawn: two banks, increasing throw, independent allowances',()=>{
  for(const a of [0,.2,Math.PI/2,4.9]){
    const p=wedge.map(v=>G.rot(v,a))
    if(a>1)p.reverse()
    const d=I.design(p)
    assert.ok(d.heads.length<=10,'count '+d.heads.length)
    assert.ok(d.coverage>=95&&d.spill/d.area<=.05&&d.within)
    assert.ok(d.heads.every(h=>h.role!=='Внутри'&&h.bar>=2.8&&h.bar<=3))
    assert.ok(Math.max(...d.heads.map(h=>h.r))>=7)
    assert.ok(Math.min(...d.heads.map(h=>h.r))<3.5)
    assert.ok(!d.near&&!d.missing&&!d.bad&&d.peak<10)
    assert.ok(d.links.length>=d.heads.length)
    assert.equal(d.neither,0)
  }
})
test('two opposing strip runs serve a long wing wider than a single strip',()=>{
  const p=[[0,0],[27,0],[27,2],[5,2],[5,7],[0,7]]
  const d=I.design(p),strip=d.heads.filter(h=>h.box)
  assert.ok(d.within&&d.heads.length<=20&&!d.bad&&!d.missing)
  assert.ok(strip.length>4&&[0,2].every(y=>strip.some(h=>Math.abs(h.p[1]-y)<1e-6)))
  for(const h of strip){
    assert.equal(h.bar,2.8)
    assert.equal(h.length,h.sku==='MP-SS-530'?9:4.5)
    assert.ok(Math.abs(Math.abs(G.area(h.box))-h.length*h.width)<1e-6)
    assert.ok(G.contains(h.p,p))
  }
})
test('a no-water polygon crossing the edge never creates an external perimeter',()=>{
  const p=[[0,0],[18,0],[18,6],[8,6],[8,10],[0,10]]
  const block=[[14,4],[16,3],[19,5],[17,8]]
  const d=I.design(p,[{type:'dry',poly:block}])
  assert.ok(d.heads.length&&d.heads.every(h=>G.contains(h.p,p)&&!G.intersects(h,block)))
})
test('tolerance never cancels a dry spot against excess water',()=>{
  assert.equal(I.within({area:100,dry:5,spill:5,coverage:95}),true)
  assert.equal(I.within({area:100,dry:5.1,spill:5,coverage:94.9}),false)
  assert.equal(I.within({area:100,dry:5,spill:5.1,coverage:95}),false)
  assert.equal(I.within({area:0,dry:0,spill:0,coverage:0}),false)
})
test('a corner a degree off square can use an ordinary 90° nozzle',()=>{
  const p=[[0,0],[4,0],[4,4],[.07,4]]
  const d=I.design(p),h=d.heads.find(h=>G.dist(h.p,p[0])<1e-6)
  assert.equal(h.arc,90);assert.equal(h.sku,'MP-1000-90');assert.ok(d.within)
})
test('20 m square: nine rotors at 3 bar with sector-specific nozzles',()=>{
  const d=I.design(rect(20,20))
  assert.equal(d.heads.length,9)
  assert.ok(d.heads.every(h=>h.series==='Rotor'&&h.bar===3&&h.r===10&&h.r>=h.min&&h.r<=h.nominal))
  assert.equal(d.links.length,12);assert.equal(d.broken.length,0)
  assert.equal(new Set(d.heads.map(h=>h.sku)).size,3)
  assert.ok(d.heads.find(h=>h.arc===360).flow>d.heads.find(h=>h.arc===180).flow)
  assert.equal(d.spill,0);assert.equal(d.dry,0)
})
test('MP1000 has two pressure rows and real adjustment limits',()=>{
  const row=(name,bar,arc,f)=>C.options(arc,f).find(h=>h.bar===bar&&h.name===name)
  assert.ok(Math.abs(row('MP-1000',2.8,180,'MP').min-3.075)<1e-6)
  assert.equal(row('MP-1000',2.1,90,'MP'),undefined)
  assert.equal(row('MP-1000',3,90,'MP').nominal,4.3)
  assert.equal(row('MP-2000',3,180,'MP').flow,3.22)
  assert.equal(C.options(270,'MP800').length,0)
})
test('count intense overlap separately from harmless double and triple coverage',()=>{
  const ring=rect(5,5),h={p:[0,0],start:0,arc:90,r:3}
  const read=n=>I.sample(ring,[],Array(n).fill(h),true)
  assert.equal(read(3).hot,0);assert.equal(read(10).peak,10);assert.ok(read(10).hot>6)
})
test('a protected sliver outside a taper remains completely dry',()=>{
  let block=[[3,-.12],[13,-.12],[13,-.085],[3,-.085]]
  for(let opt of [{},{lessSpill:true}]){
    const d=I.design(wedge,[{poly:block,type:'dry'}],opt)
    assert.ok(d.heads.length&&d.heads.every(h=>!G.intersects(h,block)))
  }
})
test('a small extra click gives the same two banks and permits modest dry area',()=>{
  for(const dy of [-.09,-.04,.02,.05,.09]){
    const p=[wedge[0],[7,dy-.028],...wedge.slice(1)],d=I.design(p)
    assert.equal(d.heads.length,8)
    assert.ok(d.within&&d.neither===0&&d.peak<8)
    if(dy<-.05)assert.ok(d.coverage<100&&d.dry>0)
    for(const h of d.heads)assert.ok(G.contains(h.p,p)||p.some((v,k)=>G.dseg(h.p,v,G.next(p,k))<1e-6))
  }
})
