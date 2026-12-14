// Hunter catalogue 41 (metric), pp. 19–27 and 52–57. Pressure is at the nozzle.
// Table entries [arc degrees, throw m, unthrottled flow L/min].
const Catalog = (() => {
  const table={ // 2.8 bar
    'MP-1000':[[90,4.1,.80],[180,4.1,1.59],[210,4.1,1.86],[270,4.1,2.39],[360,4.1,3.18]],
    'MP-2000':[[90,6.1,1.63],[180,5.8,2.92],[210,5.8,3.26],[270,5.8,4.17],[360,5.8,5.61]],
    'MP-3000':[[90,9.1,3.26],[180,9.1,6.90],[210,9.1,8.03],[270,9.1,10.35],[360,9.1,13.8]],
    'MP-3500':[[90,10.7,4.84],[180,10.7,10.83],[210,10.7,12.45]],
    'MP-CORNER':[[45,4.1,.70],[90,4.1,1.44],[105,4.1,1.70]],
    'MP-800SR':[[90,3.1,.87],[180,3,1.59],[210,3,1.85],[360,3,2.95]],
    'MP-815':[[90,4.6,1.85],[180,4.5,3.52],[210,4.5,4.16],[270,4.5,5.30],[360,4.5,7.08]],
    'MP-820':[[90,6.7,3.65],[180,6.7,7.58],[210,6.7,8.93],[270,6.7,11.35],[360,6.7,14.99]]
  }
  const at3={
    'MP-1000':[[90,4.3,0.87],[180,4.3,1.67],[210,4.3,1.93],[270,4.3,2.54],[360,4.3,3.34]],
    'MP-2000':[[90,6.4,1.74],[180,6.1,3.22],[210,6.1,3.45],[270,6.1,4.43],[360,6.1,5.95]],
    'MP-3000':[[90,9.1,3.41],[180,9.1,7.31],[210,9.1,8.53],[270,9.1,10.95],[360,9.1,14.63]],
    'MP-3500':[[90,10.7,5.22],[180,10.7,11.73],[210,10.7,13.4]],
    'MP-CORNER':[[45,4.3,0.73],[90,4.3,1.57],[105,4.3,1.83]],
    'MP-800SR':[[90,3.4,0.95],[180,3.3,1.74],[210,3.2,2.01],[360,3.1,3.22]],
    'MP-815':[[90,4.8,1.97],[180,4.6,3.63],[210,4.6,4.39],[360,4.6,7.57]],
    'MP-820':[[90,7,4.01],[180,6.7,7.79],[210,6.7,9.02],[360,6.7,15.41]]
  }
  // Rotary heads and interchangeable inserts, 3.0 bar. Flow is for the
  // installed nozzle, not a fraction of a 360° flow based on arc.
  const racks=[
    ['PGP-ADJ','красное',40,[["1",8.8,2.4],["2",9.1,3.2],["3",9.4,4.1],["4",10.1,5.6],["5",11,7.2],["6",11,9.4],["7",11.6,12],["8",11.9,14.5],["9",12.5,17.5],["10",13.4,24],["11",14,31.7],["12",14.3,41.8]]],
    ['PGP Ultra','синее',50,[["1.5",9.8,5.9],["2.0",10.4,7.2],["2.5",10.7,8.9],["3.0",11.6,11.4],["4.0",12.2,15],["5.0",12.8,19],["6.0",13.1,22.7],["8.0",13.4,30.2]]],
    ['PGP Ultra','чёрное SR',50,[["0.50",5.2,1.7],["1.0",5.2,3.6],["2.0",5.2,6.9],["0.75",7.3,2.7],["1.5",7.3,5.2],["3.0",7.3,10.7]]],
    ['PGP Ultra','серое LA',50,[["2.0",8.2,7.4],["2.5",9.4,9.8],["3.5",10.1,12.5],["4.5",10.1,15.5]]]
  ]
  const rotorRows=racks.flatMap(([name,color,lo,rows])=>rows.map(([id,nominal,flow])=>({
    name,series:'Rotor',sku:name+' · '+color+' № '+id,bar:3,flow,nominal,min:nominal*.75,lo
  })))
  // MPR-35 is published at 2.4 and 3.1 bar. Mark the estimate at 3.0
  // explicitly. Never use this as a measured value or interpolate sectors.
  const mpr=[[90,'Q',6.6,7.2],[120,'T',8.4,9.6],[180,'H',12.6,14.4],[360,'F',25.2,28.8]]
  const between=(low,high)=>Math.round((low+(high-low)*6/7)*100)/100
  function rotors(arc){
    const list=rotorRows.filter(item=>arc>=item.lo-1e-6&&arc<=360+1e-6)
    const row=mpr.find(([degrees])=>Math.abs(degrees-arc)<1e-6)
    if(row){
      const nominal=between(10.4,10.7)
      list.push({name:'PGP Ultra',sku:'PGP Ultra · MPR-35-'+row[1],bar:3,series:'Rotor',
        nominal,min:nominal*.75,flow:between(row[2],row[3]),estimated:true,flowArc:arc})
    }
    return list
  }
  const families={MP:['MP-1000','MP-2000','MP-3000','MP-3500','MP-CORNER'],MP800:['MP-800SR','MP-815','MP-820']}
  function options(arc,series){
    if(series==='Rotor')return rotors(arc)
    const list=[]
    for(const [bar,points] of [[2.8,table],[3,at3]])for(const name of families[series]){
      const rows=points[name]
      // In the 270° column the source gives 3.1, not 3.0 bar.
      if(bar===3&&series==='MP800'&&arc>210.000001&&arc<359.999999)continue
      // MP-800SR has no adjustable 210°–270° model.
      if(name==='MP-800SR'&&arc>210.000001&&arc<359.999999)continue
      if(arc<rows[0][0]-1e-6||arc>rows.at(-1)[0]+1e-6||arc>270.000001&&arc<359.999999)continue
      const i=rows.findIndex(r=>r[0]>=arc-1e-6)
      if(i<0)continue
      const [a,top,flow]=rows[i],prev=rows[Math.max(i-1,0)],exact=Math.abs(arc-a)<1e-6
      const nominal=exact?top:Math.min(top,prev[1])
      // MP-800SR has a separate published minimum/maximum performance
      // sheet. For other MP models intersect the approximate screw range
      // with the printed family range.
      const floor={'MP-1000':2.5,'MP-CORNER':2.5,'MP-2000':4,'MP-3000':6.7,'MP-3500':9.4,'MP-815':2.5,'MP-820':4.6}
      const min=name==='MP-800SR'?2.4:Math.max(floor[name],nominal*.75)
      const suffix=arc>359?360:arc>210.000001?210:90
      list.push({name,sku:name+(name==='MP-CORNER'?'':'-'+suffix),bar,series,nominal,min,
        flow:exact?flow:Math.max(prev[2],flow),flowArc:a})
    }
    // Short range option with its own pressure requirement. No 210–270° SKU.
    if(series==='MP800'&&arc>=90-1e-6&&(arc<=210+1e-6||Math.abs(arc-360)<1e-6)){
      const [flowArc,flow]=[[90,.61],[180,1.21],[210,1.40],[360,2.38]].find(q=>q[0]>=arc-1e-6)
      list.push({name:'MP-800SR',sku:'MP-800SR-'+(arc>359?360:90),bar:2.1,series,nominal:2.6,min:1.8,flow,flowArc})
    }
    return list
  }
  const strips=[
    {bar:2.1,w:1.2,l:4.2,end:.64,side:1.25},
    {bar:2.8,w:1.5,l:4.5,end:.72,side:1.44}
  ]
  return {table,at3,options,strips}
})()
if(typeof module!=='undefined')module.exports=Catalog
