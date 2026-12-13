import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';

const width=120,height=108,scale=.15;
const rectangle=[[-6.45,-4.2],[6.45,-4.2],[6.45,4.2],[-6.45,4.2]];
const path=[[-.54,-4.3],[.54,-4.3],[.54,4.3],[-.54,4.3]];
const acute45=[[-5.2,0],[6,-11.2*Math.tan(Math.PI/8)],[6,11.2*Math.tan(Math.PI/8)]];
const notched=[[-6.45,-4.2],[6.45,-4.2],[6.45,4.2],[2,4.2],[2,2.1],[-6.45,2.1]];

function project(degrees,points){
  const angle=degrees*Math.PI/180,cs=Math.cos(angle),sn=Math.sin(angle);
  return points.map(([x,y])=>[width/2+(cs*x-sn*y)/scale,height/2+(sn*x+cs*y)/scale]);
}
function session(){
  const elements=new Map();
  const element=id=>{
    if(!elements.has(id))elements.set(id,{value:'',replaceChildren(){}});
    return elements.get(id);
  };
  const state={map:{width,height},scale};
  const canvas={width,height};
  const c=vm.createContext({canvas,state,$:element,Option:class {},performance,
    paint(){},clearDesign(){},refresh(){
      state.design=c.proposeHeads(state.map,table,scale,scale,null);
    }});
  for(const file of ['recognition','contours','catalog','planner','manual']){
    vm.runInContext(fs.readFileSync('src/'+file+'.js','utf8'),c);
  }
  const table=c.readCatalog(fs.readFileSync('data/mp-rotator.csv','utf8'));
  c.bindManual();
  function draw(points,kind=1,align=false){
    element('manualKind').value=String(kind);
    element('addOutline').onclick();
    for(const [x,y] of points)c.manualClick(x,y);
    element('alignRectangle').checked=align;
    element('finish').onclick();
  }
  return {c,state,draw,table};
}
function cellCovered(heads,x,y){
  return heads.some(h=>{
    const dx=(x-h.x)*scale,dy=(y-h.y)*scale;
    const angle=(Math.atan2(dy,dx)*180/Math.PI-h.start+720)%360;
    return Math.hypot(dx,dy)<=h.radius+1e-9 && ((!dx&&!dy)||angle<=h.arc+1e-8||angle>=360-1e-8);
  });
}
function measured(state){
  const {heads}=state.design;
  const {map}=state;
  let hit=0,out=0,wetPath=0;
  for(let i=0;i<map.ids.length;i++){
    if(!cellCovered(heads,i%width+.5,Math.floor(i/width)+.5))continue;
    const kind=map.regions[map.ids[i]]?.kind;
    if(kind===1)hit++;
    else if(kind===6)wetPath++;
    else out++;
  }
  return {hit,out,wetPath};
}
test('unaligned rotated rectangle retains exact lawn pixels and an oriented perimeter grid',()=>{
  const axis=session();
  axis.draw(project(0,rectangle));
  assert.equal(axis.state.design.heads.length,24);
  assert.equal(axis.state.design.outsideM2,0);
  for(const degrees of [17,31,45,90]){
    for(const reversed of [false,true]){
      const {c,state,draw}=session(),p=project(degrees,rectangle);
      draw(reversed?[...p].reverse():p);
      const original=c.polygonMask(p,width,height);
      assert.deepEqual(Array.from(state.map.ids,id=>Number(id>=0)),Array.from(original));
      assert.equal(state.design.heads.length,24, String(degrees));
      assert.equal(state.design.heads.filter(h=>h.arc===90).length,4);
      assert.ok(state.design.heads.every(h=>h.perimeterGrid));
      assert.equal(state.design.spacing.missing,0);
      assert.equal(state.design.spacing.reached,24);
      const independently=measured(state);
      assert.equal(independently.hit,state.design.total);
      assert.equal(independently.out,0);
    }
  }
});
test('non-rectangles retain original geometry and use polygon fallback',()=>{
  for(const shape of [acute45,notched]){
    const {c,state,draw}=session(),p=project(31,shape);
    draw(p);
    assert.equal(state.map.regions[0].rectangle,undefined);
    assert.deepEqual(Array.from(state.map.ids,id=>Number(id>=0)),Array.from(c.polygonMask(p,width,height)));
    assert.equal(state.design.coverage,100);
    assert.equal(state.design.spacing.missing,0);
    if(shape===acute45)assert.ok(state.design.heads.some(h=>h.arc>=30&&h.arc<=60));
  }
});
test('cutting an angled rectangle with a dry walking path never reuses stale rectangle metadata',()=>{
  const {state,draw}=session();
  draw(project(31,rectangle));
  assert.ok(state.map.regions.some(r=>r.rectangle));
  draw(project(31,path),6);
  assert.ok(state.map.regions.some(r=>r.kind===6));
  assert.ok(state.map.regions.filter(r=>r.kind===1).every(r=>!r.rectangle));
  const independently=measured(state);
  assert.equal(independently.wetPath,0);
  assert.equal(state.design.pathM2,0);
  assert.equal(independently.hit,state.design.total);
  assert.equal(state.design.spacing.missing,0);
});
