// Compare paired MP strips on a long taper with a continuous transition
// to ordinary MP sectors at the broad end. The grid retains the true
// sides of the quadrilateral. A side strip has *two* half-lengths.
const TaperRows=(()=>{
  const G=typeof require==='function'?require('./geometry.js'):Geo
  const {E,dist,angle,lerp}=G
  function layouts(p,blocked,consider,{quad,edgeDistances,fit,stripHead}){
    if(p.length!==4)return
    const q=dist(p[0],p[3])<=dist(p[1],p[2])?p:[p[2],p[3],p[0],p[1]]
    const [a,b,c,d]=q
    const narrow=dist(a,d),wide=dist(b,c),length=Math.max(dist(a,b),dist(c,d))
    if(narrow<1.05||narrow>2.95||wide>5.5||wide-narrow<.10&&wide>3.05||
      length<Math.max(7,wide*2)||length>110||Math.min(dist(a,b),dist(c,d))<.88*length)return
    const at=t=>dist(lerp(a,b,t),lerp(d,c,t))
    const marks=new Set()
    if(wide<3.19)marks.add(1)
    if(wide>2.87){
      const cross=Math.max(0,Math.min(1,(3-narrow)/(wide-narrow)))
      for(const delta of [-1.25,0,.7,1.55])marks.add(Math.min(1,(cross*length+delta)/length))
      for(const unit of [3.15,3.8,4.45]){
        const count=Math.max(1,Math.round(cross*length/unit))
        marks.add(unit*count/length)
      }
    }
    const seen=new Set()
    for(const t of marks){
      if(t<=0||t>1||t<1&&(length*t<2.8||length*(1-t)<1.9||at(t)>3.6))continue
      const runs=Math.ceil((length*t-E)/4.5)
      const n=t===1?0:Math.max(1,Math.round(length*(1-t)*2/(at(t)+wide)))
      for(const m of t===1?[0]:[n,n+1]){
        for(const shift of runs>1?[0,1]:[0]){
          const steps=Array.from({length:runs+1},(_,i)=>i*t/runs)
          if(shift){
            const first=Math.min(4.5/length,t*.57)
            for(let i=1;i<runs;i++)steps[i]=first+(i-1)*(t-first)/(runs-1)
          }
          for(let j=1;j<=m;j++)steps.push(t+j*(1-t)/m)
          const key=steps.map(v=>v.toFixed(5)).join(',')
          if(seen.has(key))continue
          seen.add(key)
          const grid=quad(q,0,steps,1)
          if(!grid)continue
          const columns=steps.length,firstSector=m?runs:columns
          const links=grid.links.filter(([i,j])=>Math.abs(i-j)===1||i%columns>=firstSector)
          const bound=edgeDistances(grid,q),needs=grid.points.map(()=>0)
          for(const [i,j] of links){
            const length=dist(grid.points[i].p,grid.points[j].p)
            needs[i]=Math.max(needs[i],length);needs[j]=Math.max(needs[j],length)
          }
          const heads=[]
          for(const [i,v] of grid.points.entries()){
            const col=i%columns,upper=i<columns
            if(col>=firstSector){
              const aim=Math.min(needs[i],bound[i]+.03)
              const h=fit(v,needs[i],'MP',blocked,5.8,aim)
              if(!h)break
              heads.push(h)
              continue
            }
            const reverse=col===columns-1
            const side=(upper?1:-1)*(reverse?-1:1)
            const bearing=(upper?angle(a,b):angle(d,c))+(reverse?180:0)
            const slot=col!==0&&!reverse?'SS-530':side>0?'RCS-515':'LCS-515'
            const bank=upper?dist(a,b):dist(d,c)
            const end=Math.min(steps[col],1-steps[col])*bank
            const max=slot==='SS-530'?Math.max(.75,Math.min(1,end/4.5)):1
            const factor=Math.min(max,Math.max(.75,Math.min(1,narrow/1.5),needs[i]/4.5))
            const h=stripHead('MP',slot,v.p,bearing,side,factor)
            if(blocked.some(v=>G.intersects(h,v)))break
            heads.push({...h,bank:true,tip:col===0&&narrow<2-E})
          }
          if(heads.length!==grid.points.length)continue
          consider({heads,links,bad:0,flags:[],style:m?'Полосовые MP с переходом на секторы':'Две полосы вдоль сужения'})
        }
      }
    }
  }
  // Two long narrow wings can end at the same wider panel. End the
  // strips by spraying into that panel, without doubling up a strip
  // and a sector at its corners. Never cut the actual water at a seam.
  function wings(layouts,blocked,consider,{stripHead,quad,nozzles,edgeDistances,join}){
    for(const parts of layouts){
      if(parts.length!==3||parts.some(q=>q.length!==4))continue
      const panels=parts.map(p=>({p,box:G.bounds(p)}))
      const wide=panels.filter(({box:b})=>b[2]-b[0]>=3.075-E&&b[3]-b[1]>=3.075-E)
      if(wide.length!==1)continue
      const main=wide[0],rest=panels.filter(v=>v!==main)
      function runs({box:b}){
        const x=b[2]-b[0],y=b[3]-b[1],width=Math.min(x,y),length=Math.max(x,y)
        if(width<1||width>3.05||length<Math.max(4.65,width*2.15)||length>60)return []
        const ax=x>y?0:1,cross=1-ax,h=main.box
        if(b[cross]<h[cross]-E||b[cross+2]>h[cross+2]+E)return []
        const dir=Math.abs(b[ax+2]-h[ax])<E?1:Math.abs(b[ax]-h[ax+2])<E?-1:0
        if(!dir)return []
        const bearing=ax?(dir>0?90:270):(dir>0?0:180),results=[]
        for(const count of width<=1.5+E?[1]:width<1.6?[1,2]:[2]){
          const factor=count===1?Math.max(.75,Math.min(1,width/1.5)):1
          const r=4.5*factor,n=Math.ceil((length-E)/r)
          const sides=count===1?[[0],[1]]:[[0,1]]
          for(const rows of sides){
            const heads=[],links=[]
            for(const row of rows){
              const toward=(row?-1:1)*dir*(ax?-1:1)
              const start=b[ax+(dir>0?0:2)]
              for(let i=0;i<n;i++){
                const v=[]
                const u=i<2?i*r:r+(i-1)*Math.min(r,(length-r-.42)/Math.max(1,n-2))
                v[ax]=start+dir*u
                v[cross]=b[cross+2*row]
                const type=i?'SS-530':toward>0?'RCS-515':'LCS-515'
                const h=stripHead('MP',type,v,bearing,toward,factor)
                if(i)links.push([heads.length-1,heads.length])
                heads.push({...h,bank:true,tip:!i&&width<2})
              }
            }
            if(heads.some(h=>blocked.some(q=>G.intersects(h,q))))continue
            results.push({heads,links,bad:0,flags:[]})
            // Try a return strip at the inner corner of a long run.
            // Any coincidence with a main-panel sprinkler is rejected
            // by join(), before a candidate enters the search.
            for(const [index,row] of rows.entries()){
              const last=(index+1)*n-1
              const v=heads[last].p.slice()
              v[ax]=b[ax+(dir>0?2:0)]
              const gap=dist(v,heads[last].p)
              if(gap<1.2||gap>r+E)continue
              const side=-(row?-1:1)*dir*(ax?-1:1)
              const h=stripHead('MP',side>0?'RCS-515':'LCS-515',v,bearing+180,side,factor)
              if(blocked.some(q=>G.intersects(h,q)))continue
              results.push({heads:heads.concat({...h,bank:true}),links:links.concat([[last,heads.length]]),bad:0,flags:[]})
            }
          }
        }
        return results
      }
      const left=runs(rest[0]),right=runs(rest[1])
      if(!left.length||!right.length)continue
      const ring=G.area(main.p)>0?main.p:main.p.slice().reverse()
      const seen=new Set()
      for(const size of [10.7,9.1,6.1,5.8,4.5,4.1,3.2]){
        const cells=quad(ring,size)
        if(!cells||cells.points.length>36||seen.has(cells.points.length))continue
        seen.add(cells.points.length)
        for(const bound of [null,edgeDistances(cells,ring)]){
          const body=nozzles(cells,'MP',blocked,10.7,bound)
          if(body.bad)continue
          for(const one of left)for(const two of right){
            const runs=join(one,two)
            const m=runs&&join(runs,body)
            if(!m)continue
            consider({...m,wings:true,style:'Две узкие части с полосовыми MP',heads:m.heads.map(h=>({...h}))})
          }
        }
      }
    }
  }
  // A long narrow connector between two wider ends can use side
  // strips centred away from the seams. Wider connectors can use
  // 180° sectors instead. Everything is measured on the entire lawn.
  function bridge(layouts,blocked,consider,api){
    const {quad,strip,stripHead,fit,nozzles,edgeDistances,sample,audit}=api
    function end(rect){
      const picks=[]
      function add(m){
        if(!m||m.bad||m.flags.length||m.heads.length>36||m.heads.some(h=>blocked.some(q=>G.intersects(h,q))))return
        Object.assign(m,audit(m))
        if(m.near||m.heads.some(h=>!h.incoming.length))return
        const s=sample(rect,[],m.heads,false)
        if(s.coverage<97||s.peak>7)return
        const cost=m.heads.length+1.4*s.single+3*(100-s.coverage)+125*s.spill/s.area+.15*s.excess
        picks.push({m,cost})
      }
      const {poly,a,toWorld}=G.frame(rect)
      const band=strip(poly,[],3.01)
      if(band)add({...band,heads:band.heads.map(h=>({...h,p:toWorld(h.p),start:G.mod(h.start+a),box:h.box.map(toWorld)}))})
      const q=G.area(rect)>0?rect:rect.slice().reverse(),seen=new Set()
      for(const size of [10.7,9.1,6.1,5.8,4.5,4.1,3.8,3.1,2.7]){
        const grid=quad(q,size)
        if(!grid||grid.points.length>36||seen.has(grid.points.length))continue
        seen.add(grid.points.length)
        for(const bound of [null,edgeDistances(grid,q)])add(nozzles(grid,'MP',blocked,10.7,bound))
      }
      return picks.sort((a,b)=>a.cost-b.cost).slice(0,2).map(v=>v.m)
    }
    // A straight strip can continue across a seam to a narrow end.
    // Aim the corner back down the short bank and use the far MP1000
    // to reach the side strip. Account for the entire return footprint.
    function turn(tip,body,ax,dir,b,length,width){
      const cross=1-ax,w=tip[ax+2]-tip[ax],depth=tip[cross+2]-tip[cross]
      if(w<2.5-E||w>3+E||depth<=4.5+E||depth>4.5+Math.max(width,1.125)+E||
        width>1.5+E||length<3.375-E||length>45)return
      const up=Math.abs(tip[cross+2]-b[cross+2])<=E?1:Math.abs(tip[cross]-b[cross])<=E?-1:0
      if(!up)return
      const side=dir*up*(ax?-1:1),angle=ax?(dir>0?90:270):(dir>0?0:180)
      const point=(x,y)=>{
        const pt=[]
        pt[ax]=tip[ax+(dir>0?0:2)]+x*dir
        pt[cross]=tip[cross+(up>0?0:2)]+y*up
        return pt
      }
      const band=(x,y,start,sign,factor=1,centre=false)=>stripHead('MP',
        centre?'SS-530':sign*side>0?'RCS-515':'LCS-515',point(x,y),angle+start*side,side*sign,factor)
      const arc=(x,y,start,sweep,need)=>fit({p:point(x,y),start:G.mod(angle+start*side-(side<0?sweep:0)),
        arc:sweep,role:sweep===90?'Угол':'Край'},need,sweep===90?'ShortMP':'corner',blocked,4.1)
      const half=Math.min(4.5,Math.max(3.375,width*3)),span=Math.min(4.1,half)
      if(span-w<.35-E)return
      const n=Math.max(2,Math.ceil((length-E)/half))
      const inner=span-w,outer=length-Math.min(half*.45,length*.26)
      if((outer-inner)/(n-1)>half+E||(outer-inner)/(n-1)<.35)return
      // Run the two parallel corner strips in the same direction. Put
      // the return arc on their bisector so both tips receive water.
      const offset=(w-1.5)/2
      for(const reach of [Math.min(4.1,depth-.5),3.7,3.3]){
        const toCorner=Math.sqrt(reach**2-offset**2),edge=Math.asin(offset/reach)/G.rad
        const heads=[band(0,0,90,-1),band(2*offset,0,90,-1),arc(offset,toCorner,270-edge,45,reach),arc(w,depth,180,90,span)]
        if(heads.some(h=>!h))continue
        const links=[[0,2],[1,3]]
        for(let i=0;i<n;i++){
          links.push([heads.length-1,heads.length])
          heads.push(band(-inner-i*(outer-inner)/(n-1),depth,0,-1,half/4.5,true))
        }
        if(heads.some(h=>blocked.some(q=>G.intersects(h,q))))continue
        for(const m of body){
          const offset=heads.length
          const v={heads:[...heads,...m.heads].map(h=>({...h})),bad:0,flags:[],turn:true,
            links:[...links,...m.links.map(([u,v])=>[offset+u,offset+v])],style:'Переход с поливом узкого торца'}
          Object.assign(v,audit(v))
          if(!v.near&&!v.unpaired&&!v.heads.some(h=>!h.incoming.length))consider(v)
        }
      }
    }
    for(const parts of layouts){
      if(parts.length!==3||parts.some(q=>q.length!==4))continue
      const panels=parts.map(p=>({p,box:G.bounds(p)}))
      for(const mid of panels){
        const b=mid.box,ax=b[2]-b[0]>b[3]-b[1]?0:1,cross=1-ax
        const length=b[ax+2]-b[ax],width=b[cross+2]-b[cross]
        if(length<Math.max(3.375-E,width*2.15)||length>90||width<.6||width>4.3)continue
        const others=panels.filter(v=>v!==mid).sort((a,b)=>a.box[ax]-b.box[ax])
        const [left,right]=others.map(v=>v.box)
        if(Math.abs(left[ax+2]-b[ax])>E||Math.abs(right[ax]-b[ax+2])>E||
          others.some(({box:v})=>b[cross]<v[cross]-E||b[cross+2]>v[cross+2]+E||
            v[ax+2]-v[ax]<2.5-E||v[cross+2]-v[cross]<width+.8))continue
        const start=end(others[0].p),finish=end(others[1].p)
        turn(left,finish,ax,-1,b,length,width)
        turn(right,start,ax,1,b,length,width)
        if(!start.length||!finish.length||length<7||width<1.1)continue
        const strips=width<=3,rows=strips&&width<=1.5?1:2
        const aim=strips?4.5*Math.min(1,Math.max(.75,width/1.5)):width
        const min=Math.max(2,Math.ceil(length/aim))
        for(const n of [min,min+1]){
          const heads=[],links=[]
          for(let row=0;row<rows;row++){
            const side=(row?-1:1)*(ax?-1:1),bearing=ax?90:0
            for(let i=0;i<n;i++){
              const pt=[]
              pt[ax]=b[ax]+(i+.5)*length/n
              pt[cross]=b[cross+row*2]
              const h=strips?stripHead('MP','SS-530',pt,bearing,side,aim/4.5):
                fit({p:pt,arc:180,start:bearing+(side>0?0:180),role:'Край'},width,'MP',blocked,4.3)
              if(!h||blocked.some(v=>G.intersects(h,v)))break
              if(i)links.push([heads.length-1,heads.length])
              if(!strips&&row)links.push([i,heads.length])
              heads.push(h)
            }
          }
          if(heads.length!==rows*n)continue
          for(const l of start)for(const r of finish){
            const result={heads:[],links:[],bad:0,flags:[],style:'Узкий переход между частями газона'}
            for(const m of [l,{heads,links},r]){
              const offset=result.heads.length
              result.heads.push(...m.heads.map(g=>({...g})))
              result.links.push(...m.links.map(([u,v])=>[offset+u,offset+v]))
            }
            consider(result)
          }
        }
      }
    }
  }
  return {layouts,wings,bridge}
})()
if(typeof module!=='undefined')module.exports=TaperRows
