// Hunter MP Rotator. Metric design point at the nozzle, 2.8 bar.
// Table entries [arc degrees, throw m, unthrottled flow L/min].
const Catalog = (() => {
  const table={
    'MP-1000':[[90,4.1,.80],[180,4.1,1.59],[210,4.1,1.86],[270,4.1,2.39],[360,4.1,3.18]],
    'MP-2000':[[90,6.1,1.63],[180,5.8,2.92],[210,5.8,3.26],[270,5.8,4.17],[360,5.8,5.61]],
    'MP-3000':[[90,9.1,3.26],[180,9.1,6.90],[210,9.1,8.03],[270,9.1,10.35],[360,9.1,13.8]],
    'MP-3500':[[90,10.7,4.84],[180,10.7,10.83],[210,10.7,12.45]],
    'MP-CORNER':[[45,4.1,.70],[90,4.1,1.44],[105,4.1,1.70]],
    'MP-800SR':[[90,3.1,.87],[180,3,1.59],[210,3,1.85],[360,3,2.95]],
    'MP-815':[[90,4.6,1.85],[180,4.5,3.52],[210,4.5,4.16],[270,4.5,5.30],[360,4.5,7.08]],
    'MP-820':[[90,6.7,3.65],[180,6.7,7.58],[210,6.7,8.93],[270,6.7,11.35],[360,6.7,14.99]]
  }
  const families={MP:['MP-1000','MP-2000','MP-3000','MP-3500','MP-CORNER'],MP800:['MP-800SR','MP-815','MP-820']}
  function options(arc,series){
    const list=[]
    for(const name of families[series]){
      const rows=table[name]
      // MP-800SR has no adjustable 210°–270° model.
      if(name==='MP-800SR'&&arc>210.000001&&arc<359.999999)continue
      if(arc<rows[0][0]-1e-6||arc>rows.at(-1)[0]+1e-6||arc>270.000001&&arc<359.999999)continue
      const i=rows.findIndex(r=>r[0]>=arc-1e-6), [a,top,flow]=rows[i]
      const prev=rows[Math.max(i-1,0)],exact=Math.abs(arc-a)<1e-6
      const nominal=exact?top:Math.min(top,prev[1])
      const suffix=arc>359?360:arc>210.000001?210:90
      list.push({name,sku:name+(name==='MP-CORNER'?'':'-'+suffix),bar:2.8,series,
        nominal,min:name==='MP-3500'?9.4:nominal*.75,
        flow:exact?flow:Math.max(prev[2],flow),flowArc:a})
    }
    // Short range option with its own pressure requirement. No 210–270° SKU.
    if(series==='MP800'&&arc>=90-1e-6&&(arc<=210+1e-6||Math.abs(arc-360)<1e-6)){
      const [flowArc,flow]=[[90,.61],[180,1.21],[210,1.40],[360,2.38]].find(q=>q[0]>=arc-1e-6)
      list.push({name:'MP-800SR',sku:'MP-800SR-'+(arc>359?360:90),bar:2.1,series,nominal:2.6,min:1.95,flow,flowArc})
    }
    return list
  }
  const strips=[
    {bar:2.1,w:1.2,l:4.2,end:.64,side:1.25},
    {bar:2.8,w:1.5,l:4.5,end:.72,side:1.44}
  ]
  return {table,options,strips}
})()
if(typeof module!=='undefined')module.exports=Catalog
