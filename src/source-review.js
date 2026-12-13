// Suggestions require native PDF text plus nearby flat bounded geometry.
function sourceReview(pixels,width,height,words,glyphFree=null){
  const no=()=>null;
  if(!Array.isArray(words)||words.length>350 || pixels.length!==width*height*4 || Math.min(width,height)<24)return no();
  const normalize=t=>t.toLowerCase().trim().replace(/\s+/g," ").replace(/[.:]$/,"");
  const labels=words.filter(w=>w?.visible===true&&typeof w.text==="string").map(w=>({...w,text:normalize(w.text)}));
  if(!labels.some(w=>/^(?:исходный план(?: участка)?|план (?:участка|покрытий)|existing site plan|site plan)$/.test(w.text)))return no();
  if(labels.some(w=>/дождевател|сопл[оа]|зон[а-я]* полива|сектор[а-я]* полива|автополив|поливочн|sprinkler|irrigation/i.test(w.text)))return no();
  const kindFor=t=>/^(?:газон|lawn)$/.test(t)?1:/^(?:дорожка|мощение|path|paving)$/.test(t)?6:
    /^(?:пруд|водоём|водоем|pond)$/.test(t)?3:
    /^(?:дом|строение|здание|house|building|цветник|деревья|клумба|посадки)$/.test(t)?4:0;
  const marked=labels.map(w=>({...w,kind:kindFor(w.text)})).filter(w=>w.kind);
  if(marked.length>16 || !marked.some(w=>w.kind===1) || !marked.some(w=>w.kind!==1))return no();
  const occupied=new Uint8Array(width*height), minimum=Math.max(24,Math.floor(width*height*.004));
  const lawns=[];
  let map={width,height,ids:new Int32Array(width*height).fill(-1),regions:[]};
  for(const w of marked){
    if(!Number.isFinite(w.x)||!Number.isFinite(w.y)||w.x<.03||w.x>.97||w.y<.03||w.y>.97)return no();
    const x=Math.floor(w.x*width),y=Math.floor(w.y*height),groups=new Map();
    const radius=Math.min(6,Math.max(3,Math.ceil(Math.min(width,height)*.018)));
    for(let dy=-radius;dy<=radius;dy++)for(let dx=-radius;dx<=radius;dx++){
      const sx=x+dx,sy=y+dy;
      if(sx<1||sx>=width-1||sy<1||sy>=height-1)continue;
      const p=4*(sy*width+sx),r=pixels[p],g=pixels[p+1],b=pixels[p+2];
      if(Math.max(r,g,b)<105 || Math.min(r,g,b)>245 || pixels[p+3]<245)continue;
      const key=(r>>3)*1024+(g>>3)*32+(b>>3);
      const group=groups.get(key)||{n:0,x:sx,y:sy,r,g,b};
      group.n++;groups.set(key,group);
    }
    const [choice,next]=[...groups.values()].sort((a,b)=>b.n-a.n);
    if(!choice || choice.n<(2*radius+1)**2*.42 || next && next.n>choice.n*.27)return no();
    if(w.kind===1 && !(choice.g-choice.r>=18 && choice.g-choice.b>=18))return no();
    if(w.kind!==1 && choice.g-choice.r>=18 && choice.g-choice.b>=18)return no();
    if(glyphFree && glyphFree.length!==pixels.length)return no();
    const bounds=labelGlyphBounds(w,width,height);
    let contourPixels=pixels;
    if(glyphFree){
      if(!bounds)return no();
      const restored=restoreLabelInk(pixels,glyphFree,width,height,bounds,choice);
      if(!restored.count)return no();
      contourPixels=restored.pixels;
    }
    const mask=enclosedMask(contourPixels,width,height,choice.x+.5,choice.y+.5);
    if(!mask)return no();
    if(!glyphFree)fillInkHoles(mask,pixels,width,height,x,y,radius+3);
    let n=0,edge=0,strong=0,l=width,r=0,t=height,b=0;
    for(let i=0;i<mask.length;i++){
      if(!mask[i])continue;
      if(occupied[i])return no();
      occupied[i]=1;n++;
      const x0=i%width,y0=Math.floor(i/width);
      l=Math.min(l,x0);r=Math.max(r,x0);t=Math.min(t,y0);b=Math.max(b,y0);
      for(const j of [i-1,i+1,i-width,i+width])if(!mask[j]){
        edge++;
        if(Math.max(Math.abs(contourPixels[4*j]-choice.r),Math.abs(contourPixels[4*j+1]-choice.g),Math.abs(contourPixels[4*j+2]-choice.b))>=26)strong++;
      }
    }
    if(n<(w.kind===1?Math.max(minimum,width*height*.04):minimum) || Math.min(r-l,b-t)<5 || n<.42*(r-l+1)*(b-t+1) || strong<.9*edge)return no();
    if(w.kind===1)lawns.push({mask,l,r,t,b});
    map=editRegionMap(map,mask,w.kind);
  }
  if(glyphFree)map=addProtectedFringe(map);
  if(lawns.some(lawn=>hasUnexplainedLawnGap(lawn,map)))return no();
  // A second substantial unlabelled saturated green component makes the sheet
  // ambiguous (e.g. tree groups or an incomplete legend).
  const colored=detectRegions(pixels,width,height);
  const unknown=new Uint32Array(colored.regions.length);
  for(let i=0;i<occupied.length;i++)if(colored.ids[i]>=0&&!occupied[i])unknown[colored.ids[i]]++;
  if(colored.regions.some(r=>[1,2].includes(r.kind)&&unknown[r.id]>=minimum&&unknown[r.id]>r.count*.2))return no();
  return {map, lawns:marked.filter(w=>w.kind===1).length, exclusions:marked.filter(w=>w.kind!==1).length};
}

function labelGlyphBounds(word,width,height){
  if(!Number.isFinite(word.halfX)||!Number.isFinite(word.halfY)||word.halfX<=0||word.halfY<=0||
     word.halfX>.1||word.halfY>.06)return null;
  return {l:Math.floor((word.x-word.halfX)*width)-2,r:Math.ceil((word.x+word.halfX)*width)+2,
          t:Math.floor((word.y-word.halfY)*height)-2,b:Math.ceil((word.y+word.halfY)*height)+2};
}
function restoreLabelInk(pixels,glyphFree,width,height,{l,r,t,b},color){
  const result=new Uint8ClampedArray(pixels);
  let count=0;
  for(let y=Math.max(1,t);y<=Math.min(height-2,b);y++)for(let x=Math.max(1,l);x<=Math.min(width-2,r);x++){
    const i=(y*width+x)*4;
    if(glyphFree[i+3]<245 || pixels[i+3]<245)continue;
    if(Math.max(Math.abs(glyphFree[i]-color.r),Math.abs(glyphFree[i+1]-color.g),Math.abs(glyphFree[i+2]-color.b))>7)continue;
    if(Math.max(Math.abs(glyphFree[i]-pixels[i]),Math.abs(glyphFree[i+1]-pixels[i+1]),Math.abs(glyphFree[i+2]-pixels[i+2]))<=7)continue;
    result.set(glyphFree.subarray(i,i+4),i);count++;
  }
  return {pixels:result,count};
}

// PDF vector edges become a narrow mixed-colour fringe after resampling.
// Mark at most one unknown cell next to a labelled exclusion as protected;
// never add cells to lawn or expand into another confirmed region.
function addProtectedFringe(map){
  const {width,height,ids,regions}=map;
  const records=regions.map(r=>({...r})),labels=Int32Array.from(ids);
  for(let i=0;i<ids.length;i++){
    if(ids[i]>=0)continue;
    const x=i%width,y=Math.floor(i/width);
    const around=[x?i-1:-1,x<width-1?i+1:-1,y?i-width:-1,y<height-1?i+width:-1];
    for(const kind of [3,4,6]){
      const neighbour=around.find(j=>j>=0&&regions[ids[j]]?.kind===kind);
      if(neighbour===undefined)continue;
      const id=ids[neighbour],r=records[id],n=r.count++;
      labels[i]=id;
      r.x=(r.x*n+x)/r.count;r.y=(r.y*n+y)/r.count;
      r.minX=Math.min(r.minX,x);r.maxX=Math.max(r.maxX,x);
      r.minY=Math.min(r.minY,y);r.maxY=Math.max(r.maxY,y);
      break;
    }
  }
  return {...map,ids:labels,regions:records};
}

// Native PDF lettering can leave dark pinholes inside a flat swatch. Fill
// only small all-dark components whose whole edge is enclosed by this swatch.
function fillInkHoles(mask,pixels,width,height,labelX,labelY,radius){
  const visited=new Uint8Array(mask.length);
  const dark=i=>pixels[4*i+3]>=245 && Math.max(pixels[4*i],pixels[4*i+1],pixels[4*i+2])<115;
  for(let i=0;i<mask.length;i++){
    if(visited[i]||mask[i]||!dark(i))continue;
    const q=[i];visited[i]=1;
    let enclosed=true;
    for(let j=0;j<q.length;j++){
      const k=q[j],x=k%width,y=Math.floor(k/width);
      for(const n of [x?k-1:-1,x<width-1?k+1:-1,y?k-width:-1,y<height-1?k+width:-1]){
        if(n<0){enclosed=false;continue;}
        if(mask[n])continue;
        if(!dark(n)){enclosed=false;continue;}
        if(!visited[n]){visited[n]=1;q.push(n);}
      }
    }
    if(enclosed && q.length<=45 && q.every(k=>Math.abs(k%width-labelX)<=radius && Math.abs(Math.floor(k/width)-labelY)<=radius))
      for(const k of q)mask[k]=1;
  }
}

// The auto hint intentionally supports simple, near-convex flat lawns only.
// Find interior cells inside the convex envelope of the original lawn centres.
// The 0.8-cell inset tolerates small staircase fringes on rotated drawings but
// not an island, slot, or deep notch. No unknown cell is assigned a type here.
function hasUnexplainedLawnGap(lawn,map){
  const {mask,l,r,t,b}=lawn,{width,ids,regions}=map;
  const points=[];
  for(let y=t;y<=b;y++){
    let left=l,right=r;
    while(left<=r&&!mask[y*width+left])left++;
    while(right>left&&!mask[y*width+right])right--;
    if(left<=r){
      points.push([left,y]);
      if(right>left)points.push([right,y]);
    }
  }
  points.sort((a,b)=>a[0]-b[0] || a[1]-b[1]);
  function half(order){
    const chain=[];
    for(const p of order){
      while(chain.length>=2){
        const a=chain.at(-2),b=chain.at(-1);
        if((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])>0)break;
        chain.pop();
      }
      chain.push(p);
    }
    return chain.slice(0,-1);
  }
  const hull=half(points).concat(half(points.slice().reverse()));
  if(hull.length<3)return true;
  const edges=hull.map(([x,y],i)=>{
    const b=hull[(i+1)%hull.length],dx=b[0]-x,dy=b[1]-y;
    return {x,y,dx,dy,inset:.8*Math.hypot(dx,dy)};
  });
  for(let y=t;y<=b;y++)for(let x=l;x<=r;x++){
    const i=y*width+x;
    if(mask[i] || [3,4,6].includes(regions[ids[i]]?.kind))continue;
    if(edges.every(e=>e.dx*(y-e.y)-e.dy*(x-e.x)>=e.inset))return true;
  }
  return false;
}
