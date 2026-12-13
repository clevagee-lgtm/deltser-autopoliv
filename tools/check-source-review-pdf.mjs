import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
globalThis.pdfjsWorker=await import(pathToFileURL(path.resolve('dist/vendor/pdf.worker.min.mjs')).href);
const {createCanvas}=require(process.env.NODE_CANVAS_MODULE || '@napi-rs/canvas');
const c=vm.createContext({document:{createElement(name){
  if(name!=='canvas')throw new Error('unexpected element '+name);
  return createCanvas(1,1);
}},Uint8ClampedArray,console,URL});
for(const file of ['recognition','contours','source-review','catalog','planner','input']){
 // Actually invoke the application source and let its dynamic import load
 // the exact bundled PDF.js dependency rather than fabricate OCR or labels.
 const filename=path.resolve('dist',file+'.js');
 vm.runInContext(await fs.readFile('src/'+file+'.js','utf8'),c,
  {filename,importModuleDynamically:vm.constants.USE_MAIN_CONTEXT_DEFAULT_LOADER});
}
const dataDir=path.resolve(process.argv[2]||'tests/fixtures/source-pdf');
const table=c.readCatalog(await fs.readFile('data/mp-rotator.csv','utf8'));
for(const [name,expected] of [['clean',2],['labelled-building',3],['unlabelled-building',0],['small-object-near-label',0],['image-bearing-source',0]]) {
 const b=await fs.readFile(path.join(dataDir,name+'.pdf'));
 const {image,meta}=await c.readPdf({arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)});
 assert.ok(meta.words.length>=4);
 assert.ok(meta.words.filter(w=>w.text.trim()).every(w=>w.visible),JSON.stringify(meta.words));
 if(name==='image-bearing-source'){
   assert.equal(meta.sourceInkFree,null);
   assert.equal(meta.sourceWords,null);
   console.log(JSON.stringify({name,exclusions:0,reason:'embedded raster prohibited'}));
   continue;
 }
 const ratio=Math.min(1,420/Math.max(image.width,image.height));
 const sampled=createCanvas(Math.round(image.width*ratio),Math.round(image.height*ratio));
 const sc=sampled.getContext('2d');sc.fillStyle='white';sc.fillRect(0,0,sampled.width,sampled.height);sc.drawImage(image,0,0,sampled.width,sampled.height);
 const {width,height}=sampled;
 const pix=sc.getImageData(0,0,width,height).data;
 const bare=createCanvas(width,height), bc=bare.getContext('2d');
 assert.ok(meta.sourceInkFree,'rendered glyph-free source');
 bc.fillStyle='white';bc.fillRect(0,0,width,height);bc.drawImage(meta.sourceInkFree,0,0,width,height);
 const suggestion=c.sourceReview(pix,width,height,meta.sourceWords,bc.getImageData(0,0,width,height).data);
 const output={name,pdfResolution:[image.width,image.height],analysisResolution:[width,height],words:meta.sourceWords.map(w=>({text:w.text,visible:w.visible})),exclusions:suggestion?.exclusions||0};
 console.log(JSON.stringify(output));
 assert.equal(suggestion?.exclusions||0,expected,name);
 if(expected){
  const {map}=suggestion,result=c.proposeHeads(map,table,.15,.15,null,false);
  let island=0,wetIsland=0;
  const center=Math.floor(82.5/132*height)*width+Math.floor(44.5/150*width);
  const protectedRegion=map.regions[map.ids[center]];
  if(protectedRegion?.kind===4){
    island=protectedRegion.count;
    for(const h of result.heads)c.visitSector(h,map,.15,.15,i=>{if(map.ids[i]===protectedRegion.id)wetIsland++;});
  }
  console.log(JSON.stringify({heads:result.heads.length,wetPathM2:result.pathM2,island,wetIsland}));
  assert.ok(result.heads.length);
  assert.equal(result.pathM2,0);
  if(expected===3){
    assert.ok(island>800);
    assert.equal(wetIsland,0);
  }
 }
}
