// Split a lawn at re-entrant corners. All cuts are internal construction
// lines. The original outline is always used for the final area and checks.
const LawnParts=(()=>{
  const G=typeof require==='function'?require('./geometry.js'):Geo
  const {dist,dseg,lerp,next,angle,mod,area,strict,sub,add,mul,crossing}=G
  const turn=(p,i)=>mod(angle(p[i],p[(i+p.length-1)%p.length])-angle(p[i],next(p,i)))
  function clean(p){
    const q=p.slice()
    for(let i=q.length-1;i>=0&&q.length>3;i--){
      if(dseg(q[i],q[(i+q.length-1)%q.length],next(q,i))<1e-6)q.splice(i,1)
    }
    return q
  }
  function slice(p,i,delta){
    const v=p[i],from=p[(i+p.length+delta)%p.length]
    const ray=add(v,mul(sub(v,from),900/dist(v,from)))
    let at=Infinity,j=-1
    for(let k=0;k<p.length;k++){
      if(k===i||(k+1)%p.length===i)continue
      const t=crossing(v,ray,p[k],next(p,k))
      if(t!=null&&t>0&&t<at){j=k;at=t}
    }
    if(j<0||at*900<.25)return null
    const hit=lerp(v,ray,at)
    if(!strict(lerp(v,hit,.5),p))return null
    const a=[v],b=[hit]
    const stop=(j-i+p.length)%p.length
    for(let k=1;k<p.length;k++){
      const branch=k<=stop?a:b
      branch.push(p[(i+k)%p.length])
    }
    a.push(hit);b.push(v)
    const pair=[clean(a),clean(b)]
    if(pair.some(q=>q.length<4||q.length>=p.length||area(q)<.4||G.validate(q)))return null
    if(Math.abs(area(pair[0])+area(pair[1])-area(p))>1e-5)return null
    return pair
  }
  const key=p=>p.map(q=>q.map(x=>Math.round(x*1e5)).join(',')).sort().join(';')
  function partitions(p){
    if(p.length<6)return []
    // A few extra clicks on a straight edge should not prevent a split.
    // This approximation only proposes cuts. The parent checks every head
    // and measures water against the original, unsimplified lawn.
    const outline=p.slice()
    for(let i=outline.length-1;i>=0&&outline.length>6;i--){
      const a=outline[(i+outline.length-1)%outline.length],b=next(outline,i)
      if(Math.abs(turn(outline,i)-180)<10&&dseg(outline[i],a,b)<.10)outline.splice(i,1)
    }
    if(outline.length>16)return []
    const results=new Map(),seen=new Set()
    function search(rings){
      if(results.size>=16||seen.size>=96||rings.length>6)return
      const id=rings.map(key).sort().join('/')
      if(seen.has(id))return
      seen.add(id)
      const k=rings.findIndex(q=>q.length>4)
      if(k<0){
        if(rings.every(q=>q.every((_,i)=>turn(q,i)>57&&turn(q,i)<123)))results.set(id,rings)
        return
      }
      const ring=rings[k],cuts=[]
      for(let i=0;i<ring.length;i++){
        const a=turn(ring,i)
        if(a<235||a>305)continue
        for(const delta of [-1,1]){
          const ab=slice(ring,i,delta)
          if(ab)cuts.push(ab)
        }
      }
      for(const pair of cuts.sort((a,b)=>a[0].length+a[1].length-b[0].length-b[1].length)){
        search([...rings.slice(0,k),...pair,...rings.slice(k+1)])
        if(results.size>=16||seen.size>=96)break
      }
    }
    search([outline])
    return [...results.values()]
  }
  return {partitions,key}
})()
if(typeof module!=='undefined')module.exports=LawnParts
