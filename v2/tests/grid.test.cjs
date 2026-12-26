const test=require('node:test')
const assert=require('node:assert/strict')
const Geo=require('../src/geometry')
const Spray=require('../src/grid')
const I=require('../src/engine')
const {rot,add,sector,inside}=Geo

test('each footprint agrees with the point oracle, including rays, strips and arcs over 180°',()=>{
  const map={nx:61,ny:53,x0:-3,y0:-2.6,step:.1}
  function check(h){
    const hits=new Uint8Array(map.nx*map.ny)
    Spray.intervals(map,h,(row,lo,hi,round)=>{
      if(lo>hi)return
      assert.ok(lo>=0&&hi<map.nx)
      assert.equal(!!round,h.arc===360)
      for(let x=lo;x<=hi;x++)hits[row+x]++
    })
    for(let i=0;i<hits.length;i++){
      const q=[map.x0+i%map.nx*map.step,map.y0+Math.floor(i/map.nx)*map.step]
      if(hits[i]!==Number(sector(h,q)))assert.fail(JSON.stringify({h,q,hits:hits[i]}))
    }
  }
  for(const start of [0,17.4,90,127,180,270,331.1]){
    for(const arc of [15,45,90,107,180,209.6,270,315,360]){
      check({p:[0,0],start,arc,r:2.5})
      check({p:[.013,-.27],start,arc,r:1.88})
    }
    const p=[-1.1,-.4]
    const box=[[0,0],[4.5,0],[4.5,1.5],[0,1.5]].map(q=>add(p,rot(q,start*Geo.rad)))
    check({p,box,r:4.5})
    check({p,box:box.reverse(),r:4.5})
  }
})
test('overlap, lone full circles, uncovered and exterior cells agree with a separate point count',()=>{
  const p=[[0,0],[9,0],[9,7],[7,7],[6,5],[2,7],[0,4]]
  const holes=[[[3.12,2],[4,2],[4,3.54],[3,3]]]
  const heads=[{p:[4.5,4.2],start:0,arc:360,r:3.47},{p:[9,7],start:206,arc:90,r:5.9},
    {p:[1.5,6],start:235,arc:220,r:5.32},{p:[0,0],start:358,arc:101,r:5.4},
    {p:[.5,0],box:[[.5,0],[5,0],[5,1.5],[.5,1.5]],r:4.5,width:1.5}]
  const raster={},s=I.sample(p,holes,heads,true,true,raster)
  const {step,x0,y0,nx,mask,wet,full}=raster
  let dry=0,single=0,solo360=0,duo=0,spill=0,total=0
  for(let i=0;i<wet.length;i++){
    const q=[x0+i%nx*step,y0+Math.floor(i/nx)*step]
    const count=heads.reduce((n,h)=>n+sector(h,q),0)
    const circle=sector(heads[0],q)
    const lawn=inside(q,p)&&!inside(q,holes[0])
    assert.equal(wet[i],count)
    assert.equal(!!full[i],circle)
    assert.equal(!!mask[i],lawn)
    if(!lawn){if(count)spill++;continue}
    total++
    if(!count)dry++
    if(count===1){single++;if(circle)solo360++}
    if(count===2||count===3)duo++
  }
  assert.ok(Math.abs(s.dry-dry*step*step)<1e-8)
  assert.ok(Math.abs(s.spill-spill*step*step)<1e-8)
  assert.equal(s.single,100*single/total)
  assert.equal(s.singleFull,100*solo360/total)
  assert.equal(s.preferred,100*duo/total)
})
