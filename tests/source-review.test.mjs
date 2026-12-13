import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';
import assert from 'node:assert/strict';
const width=150,height=132;
const color={paper:[250,249,245],lawn:[144,198,105],house:[155,148,135],path:[193,166,136],tree:[60,134,65],dark:[26,32,27]};
const plan=(rot=0)=>{
 const bytes=new Uint8ClampedArray(width*height*4);
 const theta=rot*Math.PI/180,c=Math.cos(theta),s=Math.sin(theta);
 const mark=(text,x,y,visible=true)=>({text,x:(width/2+x*c-y*s)/width,y:(height/2+x*s+y*c)/height,visible,halfX:8/width,halfY:4/height});
 for(let i=0;i<width*height;i++){
   const x=i%width+.5-width/2,y=Math.floor(i/width)+.5-height/2;
   const a=x*c+y*s,b=-x*s+y*c;
   const k=a>-48&&a<-1&&Math.abs(b)<25?'lawn':
     a>7&&a<23&&Math.abs(b)<25?'path':a>30&&a<56&&Math.abs(b)<21?'house':'paper';
   bytes.set([...color[k],255],4*i);
 }
 function dot(x,y,k){bytes.set([...color[k],255],4*(Math.floor(y)*width+Math.floor(x)));}
 const withoutText=Uint8ClampedArray.from(bytes);
 const words=[{text:'Исходный план участка',x:.5,y:.12,visible:true},mark('Газон',-23,0),mark('Дорожка',15,0),mark('Дом',42,0)];
 for(const w of words.slice(1))for(let k=-2;k<3;k++)dot(w.x*width+k,w.y*height,'dark');
 return {bytes,withoutText,words,mark,dot};
};
function context(){const c=vm.createContext({});for(const f of ['recognition','contours','source-review','catalog','planner'])vm.runInContext(fs.readFileSync('src/'+f+'.js','utf8'),c);return c;}
test('source labels plus local flat polygons propose lawn and protected path/house; rotated regions still match',()=>{
 const c=context();
 for(const angle of [0,23]){
  const {bytes,words}=plan(angle),r=c.sourceReview(bytes,width,height,words);
  assert.ok(r, String(angle));
  assert.equal(r.lawns,1);assert.equal(r.exclusions,2);
  assert.deepEqual(Array.from(r.map.regions,g=>g.kind).sort(),[1,4,6]);
  const location=(w)=>Math.floor(w.y*height)*width+Math.floor(w.x*width);
  assert.equal(r.map.regions[r.map.ids[location(words[2])]].kind,6);
  const options=c.readCatalog(fs.readFileSync('data/mp-rotator.csv','utf8'));
  const calculated=c.proposeHeads(r.map,options,.25,.25,null,false);
  assert.equal(calculated.pathM2,0);
  for(const h of calculated.heads)c.visitSector(h,r.map,.25,.25,i=>assert.notEqual(r.map.regions[r.map.ids[i]]?.kind,4));
 }
});
test('manual fallback: no text, no source title, hidden/out-of-page or off-plan labels, and actual design overlay',()=>{
 const c=context(),p=plan();
 const see=w=>c.sourceReview(p.bytes,width,height,w);
 assert.equal(see(),null);
 assert.equal(see(p.words.slice(1)),null);
 assert.equal(see(p.words.map(w=>w.text==='Газон'?{...w,visible:false}:w)),null);
 assert.equal(see(p.words.map(w=>w.text==='Газон'?{...w,x:1.5}:w)),null);
 assert.equal(see(p.words.map(w=>w.text==='Газон'?{...w,x:.51,y:.92}:w)),null);
 assert.equal(see([...p.words,{text:'Секторы полива',x:.5,y:.9,visible:true}]),null);
 assert.equal(see([...p.words,{...p.words[1],text:'Дорожка'}]),null);
});
test('manual fallback: natural vegetation, poor boundary contrast, and legend-only swatches',()=>{
 const c=context(), trees=plan();
 for(let y=5;y<18;y++)for(let x=13;x<36;x++)trees.dot(x,y,'tree');
 assert.equal(c.sourceReview(trees.bytes,width,height,trees.words),null);
 const faded=plan();
 for(let i=0;i<faded.bytes.length;i+=4)if(faded.bytes[i]===color.lawn[0])faded.bytes.set([232,242,225],i);
 assert.equal(c.sourceReview(faded.bytes,width,height,faded.words),null);
 const legend=plan();
 for(let i=0;i<legend.bytes.length;i+=4)if(legend.bytes[i]===color.lawn[0])legend.bytes.set(color.paper,i);
 for(let y=61;y<72;y++)for(let x=47;x<58;x++)legend.dot(x,y,'lawn');
 assert.equal(c.sourceReview(legend.bytes,width,height,legend.words),null);
});
test('ordinary upload does not use color heuristics without reviewed source; confirm/reject wiring and scale stay separate',()=>{
 const c=context(),p=plan();
 const els=new Map();
 const make=()=>({hidden:false,style:{},replaceChildren(){},append(){},setAttribute(){},focus(){},get childElementCount(){return 1}});
 const get=id=>{if(!els.has(id))els.set(id,make());return els.get(id);};
 const newContext=()=>{
   let sampled=p.bytes;
   const c={getImageData:()=>({data:sampled}),drawImage(image){sampled=image.pixels||p.bytes;},createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)})};
   for(const k of ['fillRect','clearRect','putImageData','save','restore','beginPath','arc','fill','stroke','moveTo','lineTo'])c[k]=()=>{};
   return c;
 };
 const context2d=newContext();
 const canvas={...make(),width,height,style:{},getContext:()=>context2d};
 els.set('plan',canvas);
 const document={getElementById:get,createElement:(tag)=>tag==='canvas'?{width,height,getContext:newContext}:make(),addEventListener(){},body:{classList:{toggle(){}}}};
 Object.assign(c,{document,location:{search:''},URLSearchParams,Option:class {},CSV:fs.readFileSync('data/mp-rotator.csv','utf8'),
   clearInterval(){},startIntro(){},initializeInputs(){},findSquareGrid(){return null}});
 for(const f of ['manual','app'])vm.runInContext(fs.readFileSync('src/'+f+'.js','utf8'),c);
 Object.assign(c,{fixture:{width,height},sourceInkFree:{width,height,pixels:p.withoutText},sourceWords:p.words});
 const read=code=>vm.runInContext(code,c);
 read('loadImage(fixture,"synthetic",{manual:true,sourceWords,sourceInkFree})');
 assert.equal(get('sourceReview').hidden,false);
 assert.equal(read('state.map.regions.length'),0);
 assert.equal(read('state.scale'),null);
 assert.equal(read('state.design'),null);
 read('state.scale=.25; designControls();');
 assert.equal(read('state.design'),null);
 read('state.scale=null');
 get('acceptSource').onclick();
 assert.equal(get('sourceReview').hidden,true);
 assert.equal(read('state.map.regions.length'),3);
 assert.equal(read('state.scale'),null);
 assert.equal(read('state.design'),null);
 read('loadImage(fixture,"synthetic",{manual:true,sourceWords,sourceInkFree})');
 get('manualSource').onclick();
 assert.equal(get('sourceReview').hidden,true);
 assert.equal(read('state.map.regions.length'),0);
 assert.equal(read('manual.active'),true);
 read('loadImage(fixture,"synthetic.png",{manual:true})');
 assert.equal(get('sourceReview').hidden,true);
 assert.equal(read('state.map.regions.length'),0);
});

test('unlabelled building inside lawn abstains; a local explicit label protects every obstacle cell',()=>{
 const c=context();
 for(const angle of [0,23]){
  const p=plan(angle),theta=angle*Math.PI/180,cs=Math.cos(theta),sn=Math.sin(theta),obstacle=[];
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const a=(x+.5-width/2)*cs+(y+.5-height/2)*sn,b=-(x+.5-width/2)*sn+(y+.5-height/2)*cs;
   if(a>=-39&&a<=-22&&b>=11&&b<=22){p.dot(x,y,'house');obstacle.push(y*width+x);}
  }
  if(angle===0)assert.equal(obstacle.length,187);
  else assert.ok(obstacle.length>=150);
  const marked=p.mark('Строение',-31,16);
  for(let k=-2;k<=2;k++)p.dot(marked.x*width+k,marked.y*height,'dark');
  assert.equal(c.sourceReview(p.bytes,width,height,p.words),null);
  const accepted=c.sourceReview(p.bytes,width,height,[...p.words,marked]);
  assert.ok(accepted,'labelled island at '+angle);
  assert.equal(accepted.exclusions,3);
  for(const i of obstacle)assert.equal(accepted.map.regions[accepted.map.ids[i]]?.kind,4);
  const opts=c.readCatalog(fs.readFileSync('data/mp-rotator.csv','utf8'));
  const result=c.proposeHeads(accepted.map,opts,.25,.25,null,false);
  assert.ok(result.heads.length);
  const protectedCells=new Set(obstacle);
  for(const h of result.heads)c.visitSector(h,accepted.map,.25,.25,i=>assert.ok(!protectedCells.has(i)));
 }
});
test('an unexplained narrow intrusion or diagonal chain inside lawn requires manual tracing',()=>{
 const c=context();
 for(const angle of [0,23]){
  const p=plan(angle),theta=angle*Math.PI/180,cs=Math.cos(theta),sn=Math.sin(theta);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const a=(x+.5-width/2)*cs+(y+.5-height/2)*sn,b=-(x+.5-width/2)*sn+(y+.5-height/2)*cs;
   if(a>=-48&&a<-21&&b>=12&&b<14)p.dot(x,y,'path');
  }
  assert.equal(c.sourceReview(p.bytes,width,height,p.words),null);
 }
 const p=plan();
 for(let i=0;i<16;i++)p.dot(27+i,88-i,'path');
 assert.equal(c.sourceReview(p.bytes,width,height,p.words),null);
 const through=plan();
 for(let y=80;y<=81;y++)for(let x=27;x<=73;x++)through.dot(x,y,'path');
 assert.equal(c.sourceReview(through.bytes,width,height,through.words),null);
});
test('a black object far from its alleged lawn label cannot be filled as lettering',()=>{
 const c=context(),p=plan();
 for(let y=77;y<82;y++)for(let x=36;x<42;x++)p.dot(x,y,'dark');
 assert.equal(c.sourceReview(p.bytes,width,height,p.words),null);
});

test('actual glyph-only changes are accepted, but a same-colour-looking object near the word is not ink',()=>{
 const c=context(),p=plan();
 assert.ok(c.sourceReview(p.bytes,width,height,p.words,p.withoutText));
 for(let y=67;y<70;y++)for(let x=52;x<56;x++){
  p.dot(x,y,'dark');p.withoutText.set([...color.dark,255],4*(y*width+x));
 }
 assert.equal(c.sourceReview(p.bytes,width,height,p.words,p.withoutText),null);
 assert.equal(c.sourceReview(p.bytes,width,height,p.words,p.bytes),null);
});
