// Hunter metric performance tables, see README. Pressure is at the nozzle.
// Table entries [arc degrees, throw m, unthrottled flow L/min].
const Catalog = (() => {
  const table={ // 2.8 bar
    'MP-1000':[[90,4.1,.80],[180,4.1,1.59],[210,4.1,1.86],[270,4.1,2.39],[360,4.1,3.18]],
    'MP-2000':[[90,6.1,1.63],[180,5.8,2.92],[210,5.8,3.26],[270,5.8,4.17],[360,5.8,5.61]],
    'MP-3000':[[90,9.1,3.26],[180,9.1,6.90],[210,9.1,8.03],[270,9.1,10.35],[360,9.1,13.8]],
    'MP-3500':[[90,10.7,4.84],[180,10.7,10.83],[210,10.7,12.45]],
    'MP-CORNER':[[45,4.1,.70],[90,4.1,1.44],[105,4.1,1.70]]
  }
  const at3={
    'MP-1000':[[90,4.3,0.87],[180,4.3,1.67],[210,4.3,1.93],[270,4.3,2.54],[360,4.3,3.34]],
    'MP-2000':[[90,6.4,1.74],[180,6.1,3.22],[210,6.1,3.45],[270,6.1,4.43],[360,6.1,5.95]],
    'MP-3000':[[90,9.1,3.41],[180,9.1,7.31],[210,9.1,8.53],[270,9.1,10.95],[360,9.1,14.63]],
    'MP-3500':[[90,10.7,5.22],[180,10.7,11.73],[210,10.7,13.4]],
    'MP-CORNER':[[45,4.3,0.73],[90,4.3,1.57],[105,4.3,1.83]]
  }
  // Rotary heads and interchangeable inserts, 3.0 bar. Flow is for the
  // installed nozzle, not a fraction of a 360° flow based on arc.
  const blue=[["1.5",9.8,5.9],["2.0",10.4,7.2],["2.5",10.7,8.9],["3.0",11.6,11.4],["4.0",12.2,15],["5.0",12.8,19],["6.0",13.1,22.7],["8.0",13.4,30.2]]
  const racks=[
    ['PGP-ADJ','красное',40,[["1",8.8,2.4],["2",9.1,3.2],["3",9.4,4.1],["4",10.1,5.6],["5",11,7.2],["6",11,9.4],["7",11.6,12],["8",11.9,14.5],["9",12.5,17.5],["10",13.4,24],["11",14,31.7],["12",14.3,41.8]]],
    ['PGP Ultra','синее',50,blue],
    ['PGP Ultra','серое LA',50,[["2.0",8.2,7.4],["2.5",9.4,9.8],["3.5",10.1,12.5],["4.5",10.1,15.5]]],
    ['PGP-ADJ','синее',40,blue],
    ['PGP-ADJ','серое LA',40,[["4",7.3,6.5],["5",8.2,7.4],["6",9.8,9.8],["7",10.1,12.5],["8",10.4,15.5],["9",11.3,19.8],["10",11.6,25.9]]],
    ['PGJ','красное',40,[["0.50",4.6,2],["0.75",5.2,3],["1.0",5.8,3.8],["1.5",6.7,6],["2.0",7.6,8],["2.5",8.5,9.8],["3.0",9.4,12],["4.0",10.4,15.7]]]
  ]
  const rotorRows=racks.flatMap(([name,color,lo,rows])=>rows.map(([id,nominal,flow])=>({
    name,series:'Rotor',sku:name+' · '+color+' № '+id,bar:3,flow,nominal,min:nominal*.75,lo
  })))
  // Pro Adjustable, 200 kPa. These are the actual 2.0 bar rows in
  // Hunter metric tables 3801, 9281 and 9286. Angles are adjustable.
  const arcs=[45,90,120,180,240,270,360]
  const sprays=[
    ['4A',1.2,[.40,.80,1.07,1.60,2.13,2.40,3.20]],
    ['6A',1.8,[.54,1.08,1.44,2.16,2.87,3.23,4.31]],
    ['8A',2.4,[.55,1.09,1.46,2.19,2.92,3.28,4.37]],
    ['10A',3,[.92,1.84,2.46,3.68,4.91,5.52,7.37]],
    ['12A',3.7,[1.18,2.37,3.16,4.74,6.31,7.10,9.47]]
  ]
  function options(arc,series){
    if(!Number.isFinite(arc)||arc<=0||arc>360+1e-6)return []
    if(series==='Rotor')return rotorRows.filter(item=>arc>=item.lo-1e-6)
    if(series==='Static'){
      const i=arcs.findIndex(a=>a>=arc-1e-6)
      return sprays.map(([name,nominal,flows])=>({
        name,sku:name,series,bar:2,nominal,min:nominal*.75,flow:flows[i],flowArc:arcs[i]
      }))
    }
    if(series!=='MP')return []
    const list=[]
    for(const [bar,points] of [[2.8,table],[3,at3]])for(const [name,rows] of Object.entries(points)){
      if(arc<rows[0][0]-1e-6||arc>rows.at(-1)[0]+1e-6||arc>270.000001&&arc<359.999999)continue
      const i=rows.findIndex(r=>r[0]>=arc-1e-6)
      if(i<0)continue
      const [a,top,flow]=rows[i],prev=rows[Math.max(i-1,0)],exact=Math.abs(arc-a)<1e-6
      const nominal=exact?top:Math.min(top,prev[1])
      const floor={'MP-1000':2.5,'MP-CORNER':2.5,'MP-2000':4,'MP-3000':6.7,'MP-3500':9.4}
      const min=Math.max(floor[name],nominal*.75)
      const suffix=arc>359?360:arc>210.000001?210:90
      list.push({name,sku:name+(name==='MP-CORNER'?'':'-'+suffix),bar,series,nominal,min,
        flow:exact?flow:Math.max(prev[2],flow),flowArc:a})
    }
    return list
  }
  // A strip is a footprint, not a hydraulic family. Hunter 27481 and 8936.
  const strips=[
    {series:'MP',prefix:'MP-',bar:2.8,w:1.5,l:4.5,end:.72,side:1.44},
    {series:'Static',prefix:'',bar:2,w:1.5,l:4.5,end:2.4,side:4.9}
  ]
  function stripModel(series,slot){
    const row=strips.find(s=>s.series===series)
    if(!row||!['LCS-515','RCS-515','SS-530'].includes(slot))return null
    const side=slot==='SS-530',name=row.prefix+slot
    return {series,sku:name,name,bar:row.bar,flow:side?row.side:row.end,r:row.l,width:row.w,
      length:row.l*(side?2:1),arc:0,role:side?'Середина полосы':'Торец полосы'}
  }
  return {table,at3,options,strips,stripModel}
})()
if(typeof module!=='undefined')module.exports=Catalog
