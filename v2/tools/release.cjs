// The studio lives beside the original calculator. Only this exact list
// may be copied from dist/ to studio/. Fail closed on stale output.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const assets=Object.freeze(['index.html','pdf.mjs','pdf.worker.mjs','LICENSE-pdfjs.txt'])
function releaseFiles(root=path.resolve(__dirname,'../dist')){
  const entries=fs.readdirSync(root,{withFileTypes:true})
  assert.ok(entries.every(e=>e.isFile()),'Unexpected nested or linked file in dist')
  assert.deepEqual(entries.map(e=>e.name).sort(),assets.slice().sort(),'Unexpected files or missing dependencies in dist')
  const html=fs.readFileSync(path.join(root,'index.html'),'utf8')
  assert.ok(html.includes('<meta name="robots" content="noindex">'),'Test release must opt out of indexing')
  assert.ok(html.includes('id="version" title="Версия расчёта">'+require('../package.json').version+'<'),'Release number mismatch')
  const pdf=path.dirname(require.resolve('pdfjs-dist/package.json'))
  for(const name of assets.slice(1)){
    const origin=name.endsWith('.mjs')?'build/'+name.replace('.mjs','.min.mjs'):'LICENSE'
    assert.ok(fs.readFileSync(path.join(root,name)).equals(fs.readFileSync(path.join(pdf,origin))),'Wrong PDF.js asset '+name)
  }
  return assets.map(file=>({file,path:'studio/'+file,size:fs.statSync(path.join(root,file)).size}))
}
module.exports={releaseFiles}
if(require.main===module)console.log(JSON.stringify(releaseFiles()))
