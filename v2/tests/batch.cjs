// Optional private regression. Opens files one at a time in the offline calculator.
const {chromium}=require('playwright'),{pathToFileURL}=require('node:url'),path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict')
;(async()=>{
 const root=path.resolve(process.env.PLAN_DIR||'')
 assert.ok(process.env.PLAN_DIR,'Set PLAN_DIR to a folder of authorized example PDFs')
 const files=fs.readdirSync(root,{withFileTypes:true}).filter(f=>f.isFile()&&/\.pdf$/i.test(f.name))
 assert.ok(files.length,'Folder has no PDF files')
 const b=await chromium.launch({channel:process.env.QA_BROWSER||'msedge',headless:true})
 try{
   const p=await b.newPage({offline:true,reducedMotion:'reduce'})
   let network=0,errors=0
   p.on('pageerror',()=>errors++)
   await p.route(/^https?:/,r=>{network++;return r.abort()})
   await p.goto(pathToFileURL(path.resolve('Deltser-poliv.html')).href)
   let i=0
   for (const file of files){
     ++i
     await p.setInputFiles('#upload',path.join(root,file.name))
     await p.locator('#pages:visible,#studio:visible').first().waitFor({timeout:30000})
     const multiple=await p.isVisible('#pages')
     if(multiple)await p.click('#pdfUse')
     await p.waitForFunction(()=>{
       const img=document.getElementById('base')
       return !document.getElementById('studio').hidden&&img.complete&&img.naturalWidth>0
     },null,{timeout:30000}).catch(()=>{throw Error('PDF failed at index '+i)})
     const name=await p.locator('#file').textContent()
     assert.ok(multiple?name.startsWith(file.name.slice(0,480)+' · лист 1 из '):name===file.name.slice(0,512),'Wrong name at index '+i)
     const ok=await p.locator('#base').evaluate(img=>{
       const c=document.createElement('canvas');c.width=240;c.height=180
       const ctx=c.getContext('2d')
       ctx.drawImage(img,0,0,240,180)
       return ctx.getImageData(0,0,240,180).data.some((v,j)=>j%4!==3&&v<225)
     })
     assert.ok(ok,'Blank page '+i)
     await p.click('#home')
     if(!(i%10))console.log(i,'pages opened')
   }
   console.log({total:i,network,errors})
   assert.equal(network+errors,0)
 }finally{await b.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1})
