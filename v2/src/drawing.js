// Fast figures are converted into ordinary editable contour points.
// The short axis of an oval is perpendicular to the first two clicks.
const DrawTools=(()=>{
  const {dist,sub,lerp,add,rot,cross,area}=typeof require==='function'?require('./geometry.js'):Geo
  const required={rect:2,circle:2,oval:3}
  const steps={
    rect:['Задайте первый угол прямоугольника.','Отметьте противоположный угол.'],
    circle:['Отметьте центр круга.','Укажите точку на окружности.'],
    oval:['Укажите начало длинной оси овала.','Укажите второй конец длинной оси.','Отметьте край овала по ширине.']
  }
  function shape(kind,points){
    if(kind==='poly'||points.length<required[kind])return points
    const [a,b,c]=points
    if(kind==='rect')return [a,[b[0],a[1]],b,[a[0],b[1]]]
    const axis=sub(b,a),d=dist(a,b),center=c?lerp(a,b,.5):a
    const major=c?d/2:d,minor=c?Math.abs(cross(axis,sub(c,a)))/(d||1):d
    const angle=Math.atan2(axis[1],axis[0])
    return Array.from({length:32},(_,i)=>{
      const t=i*Math.PI/16
      return add(center,rot([major*Math.cos(t),minor*Math.sin(t)],angle))
    })
  }
  function validate(kind,points,w,h){
    const p=shape(kind,points)
    if(kind==='oval'&&points.length>=3){
      const [a,b,c]=points
      if(2*Math.abs(cross(sub(b,a),sub(c,a)))>dist(a,b)**2+1e-6)return 'Ширина больше длины овала. Выберите точку ближе к оси.'
    }
    if(p.some(([x,y])=>x< -1e-7||x>w+1e-7||y< -1e-7||y>h+1e-7))return 'Фигура выходит за план. Выберите точку ближе к центру или отмените первую точку.'
    if(Math.abs(area(p))<1e-6)return 'Слишком узкая фигура. Увеличьте расстояние между точками.'
    return ''
  }
  function hints(kind,points,scale,fmt){
    if(points.length<2)return ''
    if(kind==='circle')return 'Радиус '+fmt(dist(...points)*scale)+' м'
    if(kind==='oval'&&points.length===2)return 'Длина '+fmt(dist(...points)*scale)+' м'
    if(kind==='rect'){
      const [x,y]=sub(points[1],points[0])
      return fmt(Math.abs(x)*scale)+' × '+fmt(Math.abs(y)*scale)+' м'
    }
    if(kind==='poly'&&points.length<3)return fmt(dist(...points)*scale)+' м'
    return '≈ '+fmt(Math.abs(area(shape(kind,points)))*scale**2,1)+' м²'
  }
  return {shape,required,steps,validate,hints}
})()
if(typeof module!=='undefined')module.exports=DrawTools
