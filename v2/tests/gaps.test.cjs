const test=require('node:test')
const assert=require('node:assert/strict')
const G=require('../src/geometry')
const nozzle={p:[0,0],start:0,arc:90,r:5}
function check(h,target,kind,closest,gap){
  const res=G.reachGap(h,target)
  assert.equal(res.kind,kind)
  assert.equal(G.sector(h,target),kind==='covered')
  assert.ok(G.sector(h,res.point),'The returned point must be wetted')
  assert.ok(G.dist(closest,res.point)<1e-7,JSON.stringify(res))
  assert.ok(Math.abs(res.gap-gap)<1e-7)
  assert.ok(Math.abs(res.distance-G.dist(h.p,target))<1e-7)
}
test('A sector includes both edges and the emitter itself',()=>{
  for(const p of [[0,0],[3,4],[0,5],[5,0],[2,2]]) check(nozzle,p,'covered',p,0)
})
test('A radial miss follows the bearing, including 360° and the north crossing',()=>{
  check(nozzle,[6,8],'radius',[3,4],5)
  check({...nozzle,arc:360},[-6,-8],'radius',[-3,-4],5)
  check({...nozzle,start:359,r:3},[6,0],'radius',[3,0],3)
  check({...nozzle,start:-30,r:3},[2,0],'covered',[2,0],0)
})
test('Outside the angle, measure to the nearer edge, possibly the origin',()=>{
  check(nozzle,[3,-1],'angle',[3,0],1)
  check(nozzle,[-2,3],'angle',[0,3],2)
  check(nozzle,[-2,-1],'angle',[0,0],Math.sqrt(5))
  check({...nozzle,arc:270},[2,-1],'angle',[2,0],1)
})
test('Outside both angle and radius, clamp the projection to a finite segment',()=>{
  check(nozzle,[6,-2],'both',[5,0],Math.sqrt(5))
  check(nozzle,[-5,4],'both',[0,4],5)
  check(nozzle,[-6,-1],'both',[0,0],Math.sqrt(37))
})
test('Real strip dimensions drive the distance even for a rotated label',()=>{
  const strip={...nozzle,box:[[0,0],[4,0],[4,1.5],[0,1.5]]}
  check(strip,[2,1.5],'covered',[2,1.5],0)
  check(strip,[2,1.7],'strip',[2,1.5],.2)
  check(strip,[4.3,1.9],'strip',[4,1.5],.5)
  const turn=p=>G.add([2,-4],G.rot(p,.37))
  check({...strip,p:turn(strip.p),box:strip.box.map(turn)},turn([4.3,1.9]),'strip',turn([4,1.5]),.5)
})
test('Rotation and translation preserve directional diagnoses',()=>{
  for(const degrees of [-150,-2,17,110,350]){
    const turn=p=>G.add([7,-2],G.rot(p,degrees*Math.PI/180))
    const h={...nozzle,p:turn(nozzle.p),start:degrees}
    check(h,turn([3,-1]),'angle',turn([3,0]),1)
    check(h,turn([4,4]),'radius',turn([Math.SQRT1_2*5,Math.SQRT1_2*5]),Math.sqrt(32)-5)
    check(h,turn([6,-2]),'both',turn([5,0]),Math.sqrt(5))
  }
})
