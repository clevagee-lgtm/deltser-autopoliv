const assert=require('node:assert/strict'),test=require('node:test')
const I=require('../src/engine'),G=require('../src/geometry'),C=require('../src/catalog')
const rect=(w,h)=>[[0,0],[w,0],[w,h],[0,h]]
const tip=w=>[[0,0],[6,0],[10,2.5-w/2],[10,2.5+w/2],[6,5],[0,5]]
const tiny=[[0,0],[3,0],[2.5,2],[0,1.5]]
const wing=[[0,0],[6.5,0],[6.5,1.5],[2,1.5],[2,2.5],[0,2.5]]
const at=(d,q)=>d.heads.find(h=>G.dist(h.p,q)<1e-5)
function verify(d){
  assert.ok(d.heads.length>0)
  for(const h of d.heads){
    assert.doesNotMatch(h.sku,/MP-?8|MPR|чёрн/i)
    assert.ok(h.series==='Static'?h.bar===2:[2.8,3].includes(h.bar),h.sku+' '+h.bar)
    if(h.box)assert.ok(Math.abs(Math.abs(G.area(h.box))-h.width*h.length)<1e-5)
    else assert.ok(h.r<=h.nominal+G.E&&h.r>=h.min-G.E&&h.r>=.75*h.nominal-G.E)
  }
}
test('only approved catalogue rows are available at any angle',()=>{
  for(const arc of [40,50,90,120,180,210,260,270,360]){
    assert.deepEqual(C.options(arc,'MP800'),[])
    const all=[...C.options(arc,'MP'),...C.options(arc,'Rotor')]
    assert.ok(all.every(h=>[2.8,3].includes(h.bar)&&!/MP-?8|MPR|чёрн/i.test(h.sku)))
  }
  const rotors=C.options(90,'Rotor')
  assert.deepEqual([...new Set(rotors.map(h=>h.name))].sort(),['PGJ','PGP Ultra','PGP-ADJ'])
  assert.ok(rotors.every(h=>/синее|серое|красное/.test(h.sku)))
  assert.ok(rotors.some(h=>h.name==='PGJ'&&h.flow===8&&h.nominal===7.6))
  assert.ok(rotors.some(h=>h.name==='PGP-ADJ'&&h.sku.includes('серое')&&h.nominal===11.3&&h.flow===19.8))
})
test('ordinary lawns including a long narrow one prefer MP over rotors',()=>{
  for(const p of [rect(10,10),rect(16,15),rect(40,8),rect(11,11),rect(12,12)]){
    const d=I.design(p);verify(d)
    assert.ok(d.heads.every(h=>h.series==='MP'))
    assert.ok(d.coverage>=95)
  }
  const d=I.design(rect(40,20))
  verify(d)
  assert.ok(d.within&&d.heads.every(h=>h.series==='Rotor'))
  assert.equal(d.broken.length,0)
})
test('static Pro Adjustable at 200 kPa uses real flow rows and a continuous arc',()=>{
  const rows=C.options(90,'Static')
  assert.deepEqual(rows.map(x=>[x.sku,x.nominal,x.flow,x.bar]),[['4A',1.2,.8,2],['6A',1.8,1.08,2],['8A',2.4,1.09,2],['10A',3,1.84,2],['12A',3.7,2.37,2]])
  for(const arc of [12.3,89,248,302,360])assert.equal(C.options(arc,'Static').length,5)
  assert.equal(C.options(99,'Static')[3].flow,2.46)
  assert.equal(C.options(360,'Static')[4].flow,9.47)
  assert.deepEqual(C.options(361,'Static'),[])
})
test('tiny isolated trapezoids and squares use only static heads with no invented short MP',()=>{
  for(const p of [tiny,rect(1.2,1.2),rect(2,2),rect(2.3,1.6)]){
    const d=I.design(p);verify(d)
    assert.ok(d.heads.every(h=>h.series==='Static'))
    assert.ok(d.coverage>=95&&d.heads.length<=8)
  }
  assert.ok(I.design(tiny).heads.some(h=>Math.abs(h.arc-90)>1&&h.arc<180))
})
test('a whole thin taper can use a separate spray layout when MP fails the area target',()=>{
  const d=I.design([[0,0],[5,1.5],[10,2.4],[10,3.6],[0,4.5]])
  verify(d)
  assert.ok(d.heads.every(h=>h.series==='Static'))
  assert.ok(d.within&&d.bad===0&&d.missing===0)
})
test('short taper uses two correctly oriented corner strips, including mirrored drawings',()=>{
  for(const w of [1.45,1.8,1.99])for(const k of [1,-1]){
    const p=tip(w).map(([x,y])=>G.rot([x*k,y],.57))
    const d=I.design(k<0?p.slice().reverse():p)
    verify(d)
    const ends=[at(d,p[2]),at(d,p[3])]
    assert.deepEqual(ends.map(h=>h?.sku),k>0?['MP-LCS-515','MP-RCS-515']:['MP-RCS-515','MP-LCS-515'])
    assert.ok(ends.every(h=>h.width===1.5&&h.length===4.5&&h.flow===.72&&h.bar===2.8))
    assert.ok(G.sector(ends[0],G.lerp(p[2],p[1],.5))&&G.sector(ends[1],G.lerp(p[3],p[4],.5)))
    assert.ok(d.coverage>=95)
    if(w>1.5)assert.ok(!G.sector(ends[0],p[3])&&!G.sector(ends[1],p[2]))
  }
})
test('2.5–3 m between corners is spacing, not an invented MP radius',()=>{
  for(const w of [2.5,2.75,3]){
    const p=tip(w),d=I.design(p);verify(d)
    assert.ok(p.slice(2,4).every(v=>at(d,v)?.name==='MP-1000'))
    assert.ok(d.heads.every(h=>h.bar>=2.8))
  }
})
test('strip shape does not decide pressure or which circuit it joins',()=>{
  const line=I.design(rect(9,1.5)),small=I.design(wing)
  verify(line);verify(small)
  assert.ok(line.heads.some(h=>h.box&&h.series==='MP'&&h.bar===2.8&&h.flow===.72))
  assert.ok(small.heads.some(h=>h.box&&h.series==='Static'&&h.flow===2.4))
  assert.ok(small.heads.some(h=>!h.box&&h.series==='Static'))
  const heads=[...line.heads,...small.heads,...I.design(rect(5,5)).heads]
  const zones=I.zones(heads,1000)
  assert.deepEqual(zones.unassigned,[])
  for(const z of zones.items)assert.equal(new Set(z.ids.map(i=>heads[i].series+heads[i].bar)).size,1)
  assert.equal(zones.items.length,2)
  assert.equal(zones.items.reduce((n,z)=>n+z.ids.length,0),heads.length)
})
test('a dry obstacle on a short end or tiny lawn always overrides nozzle preferences',()=>{
  for(const [p,v] of [[tip(1.7),[[7,1.6],[8,1.6],[8,1.7],[7,1.7]]],[tiny,[[2.8,.4],[3.1,.4],[3.1,.72],[2.8,.72]]]]){
    for(const lessSpill of [false,true]){
      const d=I.design(p,[{type:'dry',poly:v}],{lessSpill});verify(d)
      assert.ok(d.heads.every(h=>!G.intersects(h,v)))
    }
  }
})
