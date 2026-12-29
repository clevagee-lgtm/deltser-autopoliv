// Regression test for the copy, using only a generated two-sheet drawing.
const {chromium}=require('playwright')
const http=require('node:http'),fs=require('node:fs'),path=require('node:path')
const assert=require('node:assert/strict')
const {releaseFiles}=require('../tools/release.cjs')
const built=path.resolve(__dirname,'../dist')
function plan(){
  const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>']
  for(const [index,box] of ['300 480','640 320'].entries()){
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 '+box+'] /Resources << >> /Contents '+(index+5)+' 0 R >>')
  }
  for(const content of ['0.5 0.8 1 rg 0 0 300 480 re f','0.6 0.9 0.4 rg 64 32 512 256 re f']){
    objects.push('<< /Length '+content.length+' >>\nstream\n'+content+'\nendstream')
  }
  const offsets=[]
  let text='%PDF-1.5\n'
  objects.forEach((obj,i)=>{offsets.push(text.length);text+=(i+1)+' 0 obj\n'+obj+'\nendobj\n'})
  const pos=text.length
  text+='xref\n0 7\n0000000000 65535 f \n'+offsets.map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')
  text+='trailer\n<< /Size 7 /Root 1 0 R >>\nstartxref\n'+pos+'\n%%EOF\n'
  return {name:'План & пример.pdf',mimeType:'application/pdf',buffer:Buffer.from(text,'ascii')}
}
const all=new Set(releaseFiles().map(x=>x.file))
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1')
  const file=url.pathname.slice('/studio/'.length)||'index.html'
  if(!all.has(file)||!url.pathname.startsWith('/studio/')){res.writeHead(404);res.end();return}
  res.writeHead(200,{'Content-Type':file==='index.html'?'text/html; charset=utf-8':file.endsWith('.mjs')?'text/javascript':'text/plain'})
  res.end(fs.readFileSync(path.join(built,file)))
})
async function check(browser,site,width,height){
  const p=await browser.newPage({viewport:{width,height},isMobile:width<700,hasTouch:width<700,locale:'ru-RU'})
  const bad=[]
  p.setDefaultTimeout(18000)
  p.on('pageerror',e=>bad.push(e.message))
  p.on('dialog',d=>d.accept())
  await p.route(/^https?:/,r=>{
    if(!r.request().url().startsWith(site)||r.request().method()!=='GET'){
      bad.push('Unexpected request');return r.abort()
    }
    return r.continue()
  })
  const loc=s=>p.locator(s)
  const click=sel=>width<700?p.tap(sel):p.click(sel)
  const fit=async()=>assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width)
  const visible=async()=>assert.ok(await p.evaluate(()=>{
    const box=document.querySelector('#scroll').getBoundingClientRect()
    return document.activeElement.id==='drawing'&&box.bottom>0&&box.top<innerHeight
  }))
  const download=async()=>{
    const ready=p.waitForEvent('download')
    await click('#save')
    return JSON.parse(fs.readFileSync(await (await ready).path(),'utf8'))
  }
  await p.goto(site)
  assert.equal(await loc('meta[name=robots]').getAttribute('content'),'noindex')
  const fake={name:'plan.json',mimeType:'application/json',buffer:Buffer.from('null')}
  await p.setInputFiles('#json',fake)
  await loc('#toast:visible').waitFor()
  assert.match(await loc('#toast').innerText(),/JSON/)
  assert.ok(!await p.isVisible('#studio'))
  // Cancel while the module is still in flight. A late response must not
  // displace the next plan.
  let pending,free
  const gate=new Promise(r=>free=r),arrived=new Promise(r=>pending=r)
  await p.route('**/pdf.mjs',async r=>{pending();await gate;await r.continue()},{times:1})
  await p.setInputFiles('#upload',plan())
  const notice=loc('#opening:visible')
  await notice.waitFor()
  await Promise.race([arrived,notice.waitFor({state:'hidden'}).then(()=>{throw Error('Import failed')})])
  await p.keyboard.press('Escape')
  await click('#taperDemo')
  await loc('#rows tr').first().waitFor()
  const response=p.waitForResponse('**/pdf.mjs')
  free();await response
  assert.equal(await loc('#rows tr').count(),8)
  for(const kind of ['#careful','#economy']){
    await click(kind)
    assert.match(await loc(kind).innerText(),/32 см/)
    assert.match(await loc(kind).innerText(),/4,06%/)
    assert.match(await loc('#planHint').innerText(),/по 8 шт/)
  }
  assert.doesNotMatch(await loc('#plans').innerText(),/подороже|без переливов/i)
  // An exhausted history button yields focus to its counterpart.
  for(const [key,next] of [['undo','redo'],['redo','undo']]){
    await loc('#'+key).focus()
    await p.keyboard.press('Enter')
    await p.waitForFunction(button=>document.activeElement.id===button,next)
    assert.equal(await loc('#'+key).isEnabled(),false)
    assert.equal(await loc('#'+next).isEnabled(),true)
  }
  assert.equal(await loc('.pairGroup').count(),6)
  await click('.pairs summary')
  const item=loc('.pairs [data-target]').first()
  const target=await item.getAttribute('data-target')
  const why=await item.locator('span').textContent()
  if(width<700)await item.tap()
  else await item.click()
  await visible()
  assert.ok((await loc('.gapNote').innerText()).includes(why.replace('360° · ','')))
  assert.equal(await loc('[data-gap]').getAttribute('data-gap'),target)
  await p.evaluate(()=>window.dispatchEvent(new Event('beforeprint')))
  assert.equal(await loc('#printPairs .pairGrid>div').count(),6)
  assert.ok((await loc('#printPairs').textContent()).includes(why))
  await p.evaluate(()=>window.dispatchEvent(new Event('afterprint')))
  assert.equal(await loc('#printPairs').textContent(),'')
  assert.equal(await loc('[data-gap]').getAttribute('data-gap'),target)
  await p.keyboard.press('Escape')
  await click('[data-edit="0"]');await visible()
  const vertices=await loc('[data-v]').count()
  await click('[data-insert="0"]')
  assert.equal(await loc('[data-v]').count(),vertices+1)
  assert.equal(await p.evaluate(()=>document.activeElement.getAttribute('data-v')),'1')
  await p.keyboard.press('ArrowLeft')
  assert.equal(await p.evaluate(()=>document.activeElement.getAttribute('data-v')),'1')
  await p.keyboard.press('Delete')
  assert.equal(await loc('[data-v]').count(),vertices)
  await visible()
  await p.keyboard.press('Escape');await visible()
  await click('[data-model="MP-1000"]');await visible()
  assert.match(await loc('#filterLabel').innerText(),/MP-1000/)
  await click('#clearFilter')
  for(const value of ['0','5001','0x20','-3','1,2.3']){
    await p.fill('#flow',value)
    assert.match(await loc('#flowFeedback').innerText(),/больше 0/)
    assert.equal(await loc('[data-zone]').count(),0)
  }
  await p.fill('#flow','20,5')
  await click('[data-zone="0"]');await visible()
  await click('#clearFilter')
  const before=await download()
  await p.setInputFiles('#upload',plan())
  await loc('#pdfUse:enabled').waitFor()
  await fit()
  await click('#stopOpen')
  assert.deepEqual(await download(),before)
  const longName='Газон_'.repeat(26)+'План & пример.pdf'
  await p.setInputFiles('#upload',{...plan(),name:longName})
  await loc('#pdfUse:enabled').waitFor()
  await p.fill('#pageNumber','3')
  assert.equal(await loc('#pdfUse').isEnabled(),false)
  assert.match(await loc('#pageProgress').innerText(),/от 1 до 2/)
  await p.fill('#pageNumber','2')
  await loc('#pdfUse:enabled').waitFor()
  await click('#pdfPrev');await click('#pdfNext')
  await loc('#pdfUse:enabled').waitFor()
  assert.ok(await loc('#pdfPreview').evaluate(c=>c.width===2*c.height))
  await click('#pdfUse')
  await loc('#opening').waitFor({state:'hidden'})
  await p.waitForFunction(()=>document.getElementById('file').textContent.endsWith('2 из 2'))
  await fit()
  const saved=await download()
  assert.equal(saved.name,longName+' · лист 2 из 2')
  async function checkName(){
    assert.ok(await loc('#filePage').evaluate(e=>e.textContent.endsWith('лист 2 из 2')&&e.scrollWidth<=e.clientWidth&&e.getBoundingClientRect().right<=innerWidth))
    await click('#file')
    await loc('#planInfo[open]').waitFor()
    assert.equal(await loc('#planName').textContent(),saved.name)
    assert.ok(await loc('#planName').evaluate(el=>el.clientWidth>=el.scrollWidth))
    await p.keyboard.press('Escape')
    await loc('#planInfo').waitFor({state:'hidden'})
  }
  await checkName()
  if(width>=700){
    assert.equal(await loc('.coach .keyHelp').isVisible(),true)
    assert.match(await loc('.coach .keyHelp').innerText(),/стрелки.+Enter/)
  }
  assert.ok(saved.image.startsWith('data:image/png;base64,'))
  assert.ok(await loc('#base').evaluate(e=>e.naturalWidth===3000&&e.naturalHeight===1500))
  await click('#home')
  await p.setInputFiles('#json',{...fake,buffer:Buffer.from(JSON.stringify(saved))})
  await loc('#studio').waitFor()
  assert.deepEqual(await download(),saved)
  if(width===320)await p.setViewportSize({width:height,height:width})
  await checkName()
  if(width===320)await p.setViewportSize({width,height})
  await click('#home')
  await click('#smallDemo')
  await loc('#rows tr').first().waitFor()
  for(const q of ['#careful','#economy']){
    await click(q)
    await loc(q+'[aria-pressed=true]').waitFor()
    assert.equal(await loc('.extent [data-check]').evaluate(e=>e.parentElement.lastElementChild===e&&!e.nextSibling?.textContent.trim()),true)
    await click('[data-select="2"]')
    const summary=await loc('.measureline strong').first().innerText()
    assert.equal(summary,'11,8 м²')
    assert.equal(summary,await loc('[data-select="2"] span').textContent())
    if(width===1440){
      for(const v of ['','0','0,1','1','80']){
        await p.fill('#flow',v)
        const csv=p.waitForEvent('download')
        await click('#csv')
        const lines=fs.readFileSync(await(await csv).path(),'utf8').trim().split(/\r?\n/).slice(1)
        assert.equal(lines.length,q==='#careful'?18:14)
        const items=lines.map(s=>s.slice(1,-1).split('";"'))
        assert.ok(items.every(it=>it.length===21))
        const missing=items.filter(it=>it[8]==='—')
        const needed=items.filter(it=>it[18].includes('недостаточна для этого сопла'))
        assert.equal((await loc('#zones').innerText()).includes('Нажмите на очередь'),!!(await loc('[data-zone]').count()))
        if(!v)assert.ok(items.every(it=>it[18].includes('Подача не указана')))
        else if(v==='0')assert.ok(items.every(it=>it[18].includes('Проверьте подачу')))
        else{
          assert.deepEqual(needed,missing)
          assert.equal(missing.length,v==='80'?0:v==='1'?(q==='#careful'?16:8):items.length)
        }
      }
    }
  }
  await p.close()
  assert.deepEqual(bad,[])
  console.log(width,'PASS cancel, preview, second sheet, edit/focus, flows, two variants, JSON')
}
;(async()=>{
  const b=await chromium.launch({channel:process.env.QA_BROWSER||'msedge',headless:true})
  try{
    await new Promise(ok=>server.listen(0,'127.0.0.1',ok))
    const site='http://127.0.0.1:'+server.address().port+'/studio/'
    for(const [w,h] of [[1440,900],[390,844],[320,568]])await check(b,site,w,h)
  }finally{server.close();await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
