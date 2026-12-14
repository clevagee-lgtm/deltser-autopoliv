// npm install, then node build.cjs. Includes the renderer locally. No CDN.
const fs=require('node:fs'),path=require('node:path')
process.chdir(__dirname)
const read=p=>fs.readFileSync(p,'utf8')
const pdf=path.dirname(require.resolve('pdfjs-dist/package.json'))
const root=path.join(__dirname,'dist')
fs.mkdirSync(root,{recursive:true})
const files=['geometry','catalog','parts','engine','garden','app']
const js=files.map(name=>read('src/'+name+'.js')).join('\n;\n')
const bundle=file=>fs.readFileSync(path.join(pdf,'build',file+'.min.mjs')).toString('base64')
const base=read('src/index.html').replace('/*STYLES*/',()=>read('src/styles.css'))
const reader=read('src/pdf.js')
const compose=prefix=>base.replace('/*SCRIPTS*/',()=>prefix+'\n'+js.replace(/<\/script/gi,'<\\/script'))
for(const key of ['pdf','pdf.worker'])fs.copyFileSync(path.join(pdf,'build',key+'.min.mjs'),path.join(root,key+'.mjs'))
fs.copyFileSync(path.join(pdf,'LICENSE'),path.join(root,'LICENSE-pdfjs.txt'))
const loader="const moduleUrl=key=>new URL('./'+key+'.mjs',location.href).href;"
fs.writeFileSync(path.join(root,'index.html'),compose(loader+'\n'+reader))
const embedded="const modules={pdf:'"+bundle('pdf')+"','pdf.worker':'"+bundle('pdf.worker')+"'};\nconst moduleUrl=key=>URL.createObjectURL(new Blob([Uint8Array.from(atob(modules[key]),c=>c.charCodeAt(0))],{type:'text/javascript'}));"
fs.writeFileSync('Deltser-poliv.html',compose(embedded+'\n'+reader)+'\n<!--\n'+read(path.join(pdf,'LICENSE')).replaceAll('--','—')+'\n-->')
console.log('Static site dist/ and offline Deltser-poliv.html ready')
