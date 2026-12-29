// Original 34 × 24 m demonstration site. Drawing units: 20 per metre.
const exampleLawns=[[[65,62],[385,62],[385,222],[65,222]],[[455,62],[695,62],[695,182],[455,182]]]
function garden(){
  let seed=83
  const rand=()=>((seed=seed*16807%2147483647)/2147483647)
  function tree(x,y,r,kind=0){
    const cols=[['#548257','#8eb46d','#b6ce80'],['#42694b','#608c65','#95b483'],['#608345','#a2b869','#ced885']][kind]
    let a=`<g transform="translate(${x} ${y}) scale(${r/24})"><ellipse cx="6" cy="8" rx="25" ry="24" fill="#35482b" opacity=".19"/>`
    for(let k=0;k<3;k++){
      let d=''
      for(let i=0;i<46;i++){
        const t=i/46*2*Math.PI,rr=(1-.13*k)*(19+rand()*6+Math.sin(8*t)*2)
        d+=(i?'L':'M')+(rr*Math.cos(t)-k*1.6).toFixed(2)+' '+(rr*Math.sin(t)-k*1.7).toFixed(2)
      }
      a+=`<path d="${d}Z" fill="${cols[k]}" stroke="${cols[0]}" stroke-opacity=".65" stroke-width=".7"/>`
    }
    for(let i=0;i<12;i++){
      let t=i*Math.PI/6,rr=14+rand()*7
      a+=`<path d="M0 0l${rr*Math.cos(t)} ${rr*Math.sin(t)}" stroke="${cols[0]}" opacity=".36" fill="none"/>`
    }
    return a+'<circle r="2" fill="#44664d"/></g>'
  }
  const band=(x,y,n,dx,dy,r)=>Array.from({length:n},(_,i)=>tree(x+i*dx,y+i*dy,r*(.75+rand()*.45),i%3)).join('')
  let out=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 574" width="1520" height="1148">
  <defs>
    <pattern id="grid" width="19" height="19" patternUnits="userSpaceOnUse"><path d="M19 0H0V19" fill="none" stroke="#d5e0d5" stroke-width=".65"/></pattern>
    <pattern id="pave" width="30" height="21" patternUnits="userSpaceOnUse"><rect width="30" height="21" fill="#e9e7df"/><path d="M0 0H30M0 10.5H30M15 0V10.5M0 10.5V21" stroke="#c9cac0" stroke-width=".86"/></pattern>
    <pattern id="grass" width="40" height="40" patternUnits="userSpaceOnUse"><rect width="40" height="40" fill="#c2dfa2"/><rect width="20" height="40" fill="#d1e8b6"/><path d="M9 17l1 2 1-3M23 31l1-2M34 12l1-1" stroke="#7da969" opacity=".45" fill="none"/></pattern>
    <pattern id="boards" width="6" height="22" patternUnits="userSpaceOnUse"><rect width="6" height="22" fill="#e2bd91"/><path d="M0 0V22" stroke="#a97f56" stroke-width=".9"/></pattern>
    <pattern id="tiles" width="6" height="8" patternUnits="userSpaceOnUse"><path d="M0 0H6M3 0V8" stroke="#383e42" stroke-opacity=".42" stroke-width=".7"/></pattern>
  </defs>
  <rect width="760" height="574" fill="#fafbf6"/><rect width="760" height="574" fill="url(#grid)"/>
  <g class="dimensions" font-family="Arial" fill="#4e6360" font-size="15" text-anchor="middle">
    <path d="M40 35V16M720 35V16M40 25H346M413 25H720M725 44H746M725 524H746M736 44V252M736 318V524" fill="none" stroke="#69817a"/>
    <text x="380" y="30">34 м</text><text transform="translate(741,284) rotate(-90)">24 м</text>
  </g>
  <rect x="40" y="44" width="680" height="480" fill="#b6cc93" stroke="#557c59" stroke-width="2"/>
  <path d="M40 44H720V524H40Z" fill="url(#pave)" stroke="#506d54" stroke-width="2"/>
  <path d="M42 46H718V521H672V290H540V212H433V274H220V482H362V522H42Z" fill="#aac18a"/>
  <path d="M40 224H386V45H454V197H704V229H454V521H376V264H40Z" fill="url(#pave)"/>
  <path d="M403 52V240H52M433 52V211H702M419 241V520" fill="none" stroke="white" stroke-width="3" opacity=".6"/>
  <rect x="65" y="62" width="320" height="160" fill="url(#grass)" stroke="#68966b" stroke-width="2"/>
  <rect x="455" y="62" width="240" height="120" fill="url(#grass)" stroke="#68966b" stroke-width="2"/>
  <path d="M175 275H375V425H177Z" stroke="#a07954" stroke-width="2" fill="url(#boards)"/>
  <g fill="#fff9ec" stroke="#907e70"><rect x="207" y="296" width="93" height="30" rx="3"/>
  <rect x="212" y="282" width="21" height="11" rx="2"/><rect x="241" y="282" width="21" height="11" rx="2"/><rect x="270" y="282" width="21" height="11" rx="2"/>
  <rect x="212" y="329" width="21" height="11" rx="2"/><rect x="241" y="329" width="21" height="11" rx="2"/><rect x="270" y="329" width="21" height="11" rx="2"/></g>
  <path d="M194 367H338V316H536V495H194Z" fill="#142218" opacity=".24"/>
  <g stroke="#424c4e" stroke-width="2" stroke-linejoin="round"><path d="M184 355H324V305H523V481H184Z" fill="#929c9f"/>
  <path d="M184 355L247 418V418L184 481ZM523 305L435 393L523 481ZM324 355L381 413L435 393L324 305Z" fill="#738085"/>
  <path d="M184 481L247 418H380L435 393L523 481Z" fill="#5c696d"/>
  <path d="M184 355H324V305H523V481H184Z" fill="url(#tiles)"/>
  <path d="M247 418H380L435 393M324 355L380 418" stroke="#43545c" stroke-width="4" fill="none"/>
  <rect x="451" y="380" width="20" height="24" fill="#e2d6c5"/>
  <rect x="455" y="384" width="12" height="16" fill="#525d5c"/></g>
  <rect x="547" y="266" width="141" height="195" rx="4" fill="url(#boards)" stroke="#96724e"/>
  <rect x="558" y="278" width="98" height="170" rx="6" fill="#82c9cd" stroke="white" stroke-width="6"/>
  <rect x="563" y="283" width="88" height="160" rx="5" fill="none" stroke="#4797a7"/>
  <path d="M564 297H650M564 307H650M564 317H650" stroke="#effcfa" fill="none"/>
  <g fill="ivory" stroke="#8e7854"><rect x="664" y="314" width="17" height="48"/><rect x="664" y="382" width="17" height="48"/><path d="M664 326H681M664 394H681"/></g>
  <path d="M40 524H720" stroke="#506d54" stroke-width="2"/>
  <g class="dimensions" font-family="Arial" font-size="13" fill="#485f56"><path d="M59 555V544H160V555M110 544V554" stroke="#354f47" stroke-width="1.8" fill="none"/><text x="170" y="555">5 м</text></g>`
  out+=band(52,55,17,19,0,10)+band(51,74,8,0,19,10)+band(470,52,13,19,0,8)+band(707,66,7,0,18,9)
  out+=band(60,277,11,0,22,15)+band(89,500,11,26,0,16)+band(554,493,7,22,0,17)+band(704,263,11,0,22,13)+band(473,248,8,25,0,14)
  out+=tree(113,328,42)+tree(135,397,34,1)+tree(96,442,29,2)+tree(316,290,15,1)+tree(491,252,25,1)+tree(671,486,29,1)+tree(176,473,20,2)
  return out+'</svg>'
}
if(typeof module!=='undefined')module.exports={exampleLawns,garden}
