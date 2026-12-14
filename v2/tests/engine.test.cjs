const I=require('../src/engine'),G=require('../src/geometry'),C=require('../src/catalog')
const assert=require('node:assert/strict'),test=require('node:test')
const rect=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]
const base=rect(0,0,16.9,8.2)
function compare(p,count=6){
  const d=I.design(p)
  assert.equal(d.heads.length,count)
  assert.equal(d.broken.length,0)
  assert.equal(d.missing,0)
  assert.equal(d.near,0)
  assert.equal(d.dry,0)
  assert.equal(d.coverage,100)
  return d
}
test('16.9 x 8.2 m — rigid transform, point order, true bidirectional reach',()=>{
  const ref=compare(base)
  assert.equal(ref.links.length,7)
  for(const a of [0,1,3,25,45,89,90,135,179,253,312]){
    let p=base.map(q=>G.add(G.rot(q,a*G.rad),[104,73]))
    for(const order of [p,[...p].reverse(),[...p.slice(1),p[0]]]){
      const d=compare(order)
      assert.ok(d.spill>0&&Math.abs(d.spill-ref.spill)<.00001)
      assert.equal(d.heads.filter(h=>h.arc===90).length,4)
      for(const h of d.heads){
        assert.equal(h.r,8.45)
        assert.ok(h.neighbours.length>=2)
        for(const i of h.neighbours){
          const b=d.heads[i]
          assert.ok(G.dist(h.p,b.p)<=h.r+1e-6)
          assert.ok(G.sector(h,b.p)&&G.sector(b,h.p))
        }
      }
    }
  }
})
test('87/93° corners — use original vertices, no artificial rectangle',()=>{
  const p=base.map(([x,y])=>[x+y*Math.tan(3*G.rad),y])
  const d=compare(p)
  assert.ok(p.every(v=>d.heads.some(h=>G.dist(v,h.p)<1e-6)))
  assert.ok(d.heads.some(h=>h.arc===93))
  assert.ok(d.spill>0)
})
test('square, extra click and internal rows',()=>{
  assert.equal(compare(rect(0,0,10,10),4).spill,0)
  compare([[0,0],[8,0],...base.slice(1)])
  // Larger nozzles now span 12.5 m. The old MP-only grid needed 16 heads.
  const large=compare(rect(0,0,25,25),9)
  assert.equal(large.heads.filter(h=>h.arc===360).length,1)
  assert.ok(large.heads.every(h=>h.series==='Rotor'&&h.r===12.5))
  assert.equal(large.spill,0)
  assert.equal(compare(rect(0,0,30,30),16).heads.filter(h=>h.arc===360).length,4)
})
test('recesses use interior angles and do not spray across corners',()=>{
  const L=[[0,0],[12,0],[12,6],[6,6],[6,12],[0,12]]
  const U=[[0,0],[18,0],[18,12],[12,12],[12,6],[6,6],[6,12],[0,12]]
  for(const [p,n,k] of [[L,8,1],[U,12,2]]){
    let d=compare(p.map(q=>G.rot(q,.438)),n)
    assert.equal(d.heads.filter(h=>h.arc===270).length,k)
    assert.equal(d.spill,0)
  }
})
test('strip pattern: alternating sides, both ends, true boxes, separate supply',()=>{
  let d=compare(rect(0,0,18,1.5),5)
  assert.equal(d.spill,0)
  assert.equal(d.heads.filter(h=>h.sku==='MP-SS-530').length,3)
  assert.equal(d.heads.filter(h=>h.sku==='MP-LCS-515').length,1)
  assert.equal(d.heads.filter(h=>h.sku==='MP-RCS-515').length,1)
  assert.ok(d.heads.every(h=>h.box&&h.bar===2.8))
  assert.ok(compare(rect(0,0,12.6,1.2),4).heads.every(h=>h.bar===2.1))
})
test('forbidden island remains dry, no positions inside',()=>{
  const hole=rect(6,6,6,6)
  const d=I.design(rect(0,0,18,18),[{poly:hole,type:'dry'}])
  assert.equal(d.coverage,100)
  assert.ok(d.heads.length>=8)
  assert.ok(d.heads.every(h=>!G.intersects(h,hole)))
  for(let x=6.05;x<12;x+=.15)for(let y=6.05;y<12;y+=.15)assert.ok(!d.heads.some(h=>G.sector(h,[x,y])))
})
test('permission affects paths only, thin feature in spill area',()=>{
  const path=rect(0,8.201,17,.04)
  const dry=I.design(base,[{type:'path',poly:path}])
  const wet=I.design(base,[{type:'path',poly:path}],{allowPaths:true})
  assert.ok(wet.heads.some(h=>G.intersects(h,path)))
  assert.ok(dry.heads.length>0&&dry.heads.every(h=>!G.intersects(h,path)))
  assert.ok(I.design(base,[{type:'dry',poly:path}],{allowPaths:true}).heads.every(h=>!G.intersects(h,path)))
})
test('catalogue and explicit limitations on atypical outlines',()=>{
  const plots=[[[0,0],[12,0],[6,10]],[[0,0],[14,0],[12,7],[2,7]],Array.from({length:24},(_,i)=>[8*Math.cos(i*Math.PI/12),8*Math.sin(i*Math.PI/12)])]
  for(let p of plots){
    const d=I.design(p)
    assert.ok(d.heads.length&&d.coverage>95)
    assert.ok(d.warnings.length||(!d.broken.length&&!d.dry&&!d.missing))
    for(const h of d.heads){
      assert.ok(h.r>=h.min-1e-6&&h.r<=h.nominal+1e-6)
      assert.ok(C.options(h.arc,h.series).some(q=>q.sku===h.sku&&q.flow===h.flow))
      assert.ok(G.contains(h.p,p)||p.some((v,j)=>G.dseg(h.p,v,G.next(p,j))<1e-5))
    }
  }
})
test('invalid contours, overlap and shared boundaries',()=>{
  assert.throws(()=>I.design([[0,0],[10,10],[10,0],[0,10]]))
  assert.throws(()=>I.design([[3,3],[3,3],[4,4]]))
  assert.throws(()=>I.design(rect(0,0,700,10)))
  assert.ok(G.overlap(base,base))
  assert.ok(!G.overlap(base,rect(16.9,0,1,8)))
  assert.ok(G.overlap(base,rect(10,-1,3,14)))
})
test('capacity at pressure, no missing nozzles or mixed families',()=>{
  const heads=compare(base).heads.concat(compare(rect(0,0,18,1.5),5).heads)
  const z=I.zones(heads,12)
  assert.deepEqual(z.unassigned,[])
  assert.equal(new Set(z.items.flatMap(s=>s.ids)).size,heads.length)
  assert.ok(z.items.every(s=>s.flow<=12&&new Set(s.ids.map(i=>heads[i].series)).size===1))
  assert.equal(I.zones(heads,.1).unassigned.length,heads.length)
  assert.equal(I.zones(heads,null).items.length,0)
})
test('rotated freehand sketch: audit every direction after adjusting individual radii',()=>{
  const p=[[0,0],[12,0],[12,7.37],[7.31,10],[0,10]]
  for(const a of [0,27,171,290]){
    const d=I.design(p.map(q=>G.rot(q,a*G.rad)))
    // Previously all pairs reached each other, using 18 identical heads.
    assert.ok(d.within&&d.heads.length<=12&&d.missing===0)
    assert.ok(d.links.length>=5&&d.links.length>d.broken.length)
    const broken=d.links.filter(([i,j])=>!G.sector(d.heads[i],d.heads[j].p)||!G.sector(d.heads[j],d.heads[i].p))
    assert.deepEqual(d.broken,broken)
    for(const [i,h] of d.heads.entries()){
      assert.ok(h.incoming.length)
      for(const [j,g] of d.heads.entries())if(i!==j)
        assert.equal(h.incoming.includes(j),G.sector(g,h.p))
    }
  }
})
test('strip joins lawn without duplicated endpoint, also in rotated view',()=>{
  const p=[[0,0],[1.5,0],[1.5,18],[8,18],[8,26],[0,26]]
  for(const a of [0,35,87]){
    const d=compare(p.map(q=>G.rot(q,a*G.rad)),9)
    assert.equal(d.heads.filter(h=>h.box).length,5)
    assert.ok(d.spill<1)
    for(let i=0;i<d.heads.length;i++)for(let j=0;j<i;j++)assert.ok(G.dist(d.heads[i].p,d.heads[j].p)>.35)
  }
})
test('water savings keep coverage and link quality within the count limit',()=>{
  // The 20 x 13 m baseline no longer wets any outside area.
  const zero=rect(0,0,20,13)
  for(const lessSpill of [false,true]){
    const d=I.design(zero,[],{lessSpill})
    assert.equal(d.spill,0);assert.equal(d.dry,0)
    assert.equal(d.heads.length,6)
  }
  const p=rect(0,0,13,5)
  const normal=I.design(p), save=I.design(p,[],{lessSpill:true})
  assert.ok(save.heads.length<=Math.ceil(normal.heads.length*1.35))
  assert.ok(save.spill<normal.spill&&save.dry<=normal.dry)
  assert.ok(save.near<=normal.near&&save.broken.length<=normal.broken.length)
  assert.ok(save.missing<=normal.missing&&save.bad<=normal.bad)
})
test('MP-800SR has no 270 degree variant, low-pressure option for 2 m',()=>{
  assert.ok(!C.options(270,'MP800').some(h=>h.name==='MP-800SR'))
  assert.ok(C.options(270,'MP800').some(h=>h.sku==='MP-815-210'))
  const d=compare(rect(0,0,12,2),14)
  assert.equal(d.spill,0)
  assert.ok(d.heads.every(h=>h.name==='MP-800SR'&&h.bar===2.1))
  const heads=d.heads.concat(C.options(90,'MP800').filter(h=>h.bar===2.8))
  assert.equal(I.zones(heads,1000).items.length,2)
})
test('no invented coverage on an excluded lawn',()=>{
  const p=rect(0,0,5,5)
  const d=I.design(p,[{poly:rect(-1,-1,7,7),type:'drip'}],{allowPaths:true})
  assert.equal(d.area,0)
  assert.equal(d.heads.length,0)
  assert.equal(d.coverage,0)
  assert.ok(d.warnings.length)
})
