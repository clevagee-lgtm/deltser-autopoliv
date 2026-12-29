// npm install, then node build.cjs. Includes the renderer locally. No CDN.
const fs=require('node:fs'),path=require('node:path')
process.chdir(__dirname)
const read=p=>fs.readFileSync(p,'utf8')
const pdf=path.dirname(require.resolve('pdfjs-dist/package.json'))
const root=path.join(__dirname,'dist')
fs.mkdirSync(root,{recursive:true})
const files=['geometry','catalog','parts','round','overrun','grid','area','reach','tune','centres','rows','taper','recovery','engine']
const release=require('./package.json').version
const catalog=require('./src/catalog')
const permitted=new Set(['MP-1000','MP-2000','MP-3000','MP-3500','MP-CORNER','MP-LCS-515','MP-RCS-515','MP-SS-530'])
for(const key of [...Object.keys(catalog.table),...Object.keys(catalog.at3)])if(!permitted.has(key))throw Error('Недопустимое сопло '+key)
for(let arc=1;arc<=360;arc++){
  for(const h of catalog.options(arc,'MP'))if(!permitted.has(h.name))throw Error('Недопустимое сопло '+h.name)
}
const bundleScripts=list=>list.map(name=>read('src/'+name+'.js')).join('\n;\n').replace(/<\/script/gi,'<\\/script')
const core=bundleScripts(files)
const js=bundleScripts(['garden','runner','drawing','coverage','app'])
const bundle=file=>fs.readFileSync(path.join(pdf,'build',file+'.min.mjs')).toString('base64')
// Measure the two immutable demo lawns once per build instead of running
// the solver twice before visitors can use the upload and restore controls.
const engine=require('./src/engine')
const {exampleLawns}=require('./src/garden')
const preview=exampleLawns.map(poly=>engine.design(poly.map(([x,y])=>[x/20,y/20])).heads
  .map(({p,r,arc,start,series,box})=>({p,r,arc,start,series,box})))
const count=preview.reduce((n,heads)=>n+heads.length,0)
const base=read('src/index.html').replace('<!--EXAMPLECOUNT-->',preview.length+' газона · '+count+' дождевателей').replaceAll('<!--RELEASE-->',release).replace('/*STYLES*/',()=>read('src/styles.css'))
const reader=read('src/pdf.js')
const compose=prefix=>base.replace('<script>/*SCRIPTS*/</script>',()=>'<script id="solver">'+core+'</script>\n<script>'+prefix+'\n;const previewHeads='+JSON.stringify(preview)+';\n'+js+'</script>')
for(const key of ['pdf','pdf.worker'])fs.copyFileSync(path.join(pdf,'build',key+'.min.mjs'),path.join(root,key+'.mjs'))
fs.copyFileSync(path.join(pdf,'LICENSE'),path.join(root,'LICENSE-pdfjs.txt'))
const loader="const moduleUrl=key=>new URL('./'+key+'.mjs',location.href).href;"
const page=compose(loader+'\n'+reader)
if(/\bMP[ _-]?8\d\d/i.test(page))throw Error('В сборке обнаружено сопло исключённой серии')
fs.writeFileSync(path.join(root,'index.html'),page)
const embedded="const modules={pdf:'"+bundle('pdf')+"','pdf.worker':'"+bundle('pdf.worker')+"'};\nconst moduleUrl=key=>URL.createObjectURL(new Blob([Uint8Array.from(atob(modules[key]),c=>c.charCodeAt(0))],{type:'text/javascript'}));"
fs.writeFileSync('Deltser-poliv.html',compose(embedded+'\n'+reader)+'\n<!--\n'+read(path.join(pdf,'LICENSE')).replaceAll('--','—')+'\n-->')
require('./tools/release.cjs').releaseFiles(root)
console.log('Static site dist/ and offline Deltser-poliv.html ready')
