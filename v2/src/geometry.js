// Coordinates are metres. The Y axis follows the plan (downwards).
const Geo = (() => {
  const E=1e-7, rad=Math.PI/180, mod=a=>((a%360)+360)%360
  const add=([x,y],[u,v])=>[x+u,y+v], sub=([x,y],[u,v])=>[x-u,y-v]
  const mul=([x,y],t)=>[x*t,y*t], dot=([x,y],[u,v])=>x*u+y*v
  const cross=([x,y],[u,v])=>x*v-y*u
  const dist=([x,y],[u,v])=>Math.hypot(x-u,y-v), lerp=(a,b,t)=>add(a,mul(sub(b,a),t))
  const rot=([x,y],a)=>[x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a)]
  const angle=(a,b)=>Math.atan2(b[1]-a[1],b[0]-a[0])/rad
  const next=(p,i)=>p[(i+1)%p.length]
  const area=p=>p.reduce((a,b,i)=>a+cross(b,next(p,i)),0)*.5
  const bounds=p=>[Math.min(...p.map(q=>q[0])),Math.min(...p.map(q=>q[1])),Math.max(...p.map(q=>q[0])),Math.max(...p.map(q=>q[1]))]
  function dseg(q,a,b){
    let v=sub(b,a)
    return dist(q,lerp(a,b,Math.min(1,Math.max(0,dot(sub(q,a),v)/(dot(v,v)||1)))))
  }
  function inside([x,y],p){
    let yes=false
    for(let i=0,j=p.length-1;i<p.length;j=i++){
      let [a,b]=p[i],[c,d]=p[j]
      if((b>y)!=(d>y)&&x<(c-a)*(y-b)/(d-b)+a)yes=!yes
    }
    return yes
  }
  const boundary=(q,p)=>p.some((a,i)=>dseg(q,a,next(p,i))<E)
  const contains=(q,p)=>inside(q,p)||boundary(q,p)
  const strict=(q,p)=>inside(q,p)&&!boundary(q,p)
  function crossing(a,b,c,d){
    const u=sub(b,a),v=sub(d,c),w=sub(c,a),z=cross(u,v)
    if(Math.abs(z)<1e-10)return null
    const t=cross(w,v)/z,k=cross(w,u)/z
    return t>=-E&&t<=1+E&&k>=-E&&k<=1+E?t:null
  }
  function validate(p){
    if(!Array.isArray(p)||p.length<3||p.length>160||p.some(q=>!Array.isArray(q)||q.length!==2||q.some(v=>!Number.isFinite(v))))return 'Нужно от 3 до 160 точек.'
    for(let i=0;i<p.length;i++){
      const a=p[i],b=next(p,i)
      if(dist(a,b)<.015)return 'Две точки совпали. Передвиньте или удалите последнюю точку.'
      for(let j=0;j<p.length;j++){
        if(j===i||j===(i+1)%p.length)continue
        if(dseg(p[j],a,b)<E||((j+1)%p.length!==i&&crossing(a,b,p[j],next(p,j))!==null))return 'Граница пересекает себя. Вернитесь на точку назад.'
      }
    }
    if(Math.abs(area(p))<.08)return 'Контур слишком мал. Проверьте масштаб.'
    return ''
  }
  // A coordinate system attached to the site, with a consistent winding order.
  function frame(poly){
    const t=area(poly)>0?poly.slice():poly.slice().reverse()
    for(let i=t.length-1;i>=0&&t.length>3;i--){
      if(dseg(t[i],t[(i+t.length-1)%t.length],next(t,i))<.012)t.splice(i,1)
    }
    const lens=t.map((q,i)=>dist(q,next(t,i)))
    const signature=i=>t.map((q,k)=>Math.round(lens[(i+k)%t.length]*1e6)).map(n=>String(n).padStart(13,'0')).join(',')
    let i=0
    for(let k=1;k<t.length;k++)if(signature(k)>signature(i))i=k
    const ordered=t.slice(i).concat(t.slice(0,i)), origin=ordered[0]
    const a=angle(origin,ordered[1])
    const toLocal=q=>rot(sub(q,origin),-a*rad).map(x=>Math.round(x*1e9)/1e9)
    const toWorld=q=>add(origin,rot(q,a*rad))
    return {poly:ordered.map(toLocal),a,toWorld,toLocal}
  }
  function sector(h,q,margin=0){
    if(h.box)return margin?strict(q,h.box):contains(q,h.box)
    const x=q[0]-h.p[0],y=q[1]-h.p[1]
    if(x*x+y*y>(h.r-margin+E)**2)return false
    if(h.arc===360)return true
    if(x*x+y*y<E*E)return !margin
    const a=mod(Math.atan2(y,x)/rad-h.start)
    const tol=1e-6 // degrees, distinct from the distance tolerance in metres
    return margin?a>tol&&a<h.arc-tol:a<=h.arc+tol||a>360-tol
  }
  // Split each forbidden boundary at every possible footprint crossing and test
  // open intervals. A tangent contact or a common edge is not an overlap.
  function intersects(h,poly){
    if(strict(h.p,poly))return true
    if(h.box){
      if(h.box.some(q=>strict(q,poly))||strict(lerp(h.box[0],h.box[2],.5),poly))return true
    }else if(strict(add(h.p,rot([h.r*.5,0],(h.start+h.arc/2)*rad)),poly))return true
    for(let i=0;i<poly.length;i++){
      let a=poly[i],b=next(poly,i),ts=[0,1]
      if(h.box){
        h.box.forEach((v,k)=>ts.push(crossing(a,b,v,next(h.box,k))))
      }else{
        if(dseg(h.p,a,b)>h.r+E)continue
        let u=sub(b,a),w=sub(a,h.p),A=dot(u,u),B=dot(u,w),D=B*B-A*(dot(w,w)-h.r*h.r)
        if(D>=0&&A)ts.push((-B+Math.sqrt(D))/A,(-B-Math.sqrt(D))/A)
        if(h.arc<360)for(let deg of [h.start,h.start+h.arc])ts.push(crossing(a,b,h.p,add(h.p,rot([h.r,0],deg*rad))))
      }
      ts=ts.filter(v=>v!==null&&v>=0&&v<=1).sort((x,y)=>x-y)
      for(let j=1;j<ts.length;j++)if(ts[j]-ts[j-1]>E&&sector(h,lerp(a,b,(ts[j]+ts[j-1])/2),1e-6))return true
    }
    return false
  }
  function overlap(p,q){
    if(p.some(a=>strict(a,q))||q.some(a=>strict(a,p)))return true
    for(const [a,b] of [[p,q],[q,p]]){
      for(let i=0;i<a.length;i++){
        let u=a[i],v=next(a,i),cuts=[0,1]
        b.forEach((s,j)=>{
          const at=crossing(u,v,s,next(b,j))
          if(at!==null)cuts.push(at)
        })
        cuts.sort((x,y)=>x-y)
        for(let k=1;k<cuts.length;k++){
          if(cuts[k]-cuts[k-1]<E)continue
          let mid=lerp(u,v,(cuts[k-1]+cuts[k])/2)
          const probe=add(mid,mul(rot(sub(v,u),Math.sign(area(a))*Math.PI/2),.0001/dist(u,v)))
          if(inside(probe,b)&&inside(probe,a))return true
        }
      }
    }
    return false
  }
  return {E,rad,mod,dist,lerp,angle,next,area,bounds,inside,contains,strict,boundary,crossing,validate,frame,sector,intersects,overlap,dseg,rot,sub,add,mul}
})()
if(typeof module!=='undefined')module.exports=Geo
