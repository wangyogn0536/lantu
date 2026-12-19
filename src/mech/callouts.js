// Labels use the original assembly order, never the current camera or visible order.
export const partNumber=index=>String(index+1).padStart(2,'0')

const translations=[
  [/stepper motor|nema\s*17/i,'步进电机'],[/servo/i,'舵机'],[/motor/i,'电机'],
  [/extruder/i,'挤出机'],[/hotend|hot end/i,'热端'],[/heat(?:ed)?\s*bed/i,'热床'],
  [/lead\s*screw/i,'丝杆'],[/bearing/i,'轴承'],[/linear rail/i,'直线导轨'],
  [/power supply|\bpsu\b/i,'电源'],[/motherboard|mainboard|esp32|arduino/i,'主控板'],
  [/oled|lcd|display/i,'显示屏'],[/sensor/i,'传感器'],[/fan\b/i,'风扇'],
  [/bracket|mount/i,'支架'],[/frame/i,'机架'],[/enclosure|case/i,'外壳'],
  [/connector/i,'连接器'],[/cable/i,'线缆'],[/switch/i,'开关'],[/spool/i,'料盘']
]

export function partName({name,category}) {
  if (/\p{Script=Han}/u.test(name)) return name
  const label=translations.find(([rule])=>rule.test(name))?.[1] || (category==='其他'?'零件':category)
  return label+' · '+name
}

// Reserve the left-hand CAD controls and the bottom explosion slider. Spread
// close projections vertically, without changing the actual 3D positions.
export function placeCallouts({points,width,height},page=0,focusId) {
  const compact=height<625 || width<500
  const pitch=compact?22:27
  const tops=[width<496?176:190,110]
  const bottom=height-88
  const capacity=tops.map(y=>Math.max(0,Math.floor((bottom-y)/pitch)+1))
  const perPage=capacity[0]+capacity[1]
  if (!perPage) return {labels:[],pages:1,page:0}
  const pages=Math.max(1,Math.ceil(points.length/perPage))
  const focus=points.findIndex(p=>p.id===focusId)
  page=focus>=0?Math.floor(focus/perPage):Math.max(0,Math.min(page,pages-1))
  const visible=points.slice(page*perPage,(page+1)*perPage).sort((a,b)=>a.x-b.x)
  const split=Math.min(capacity[0],Math.max(visible.length-capacity[1],visible.filter(p=>p.x<width/2).length))
  const inset=Math.min(Math.round(width*.235),158)
  const labels=[]
  for(const [side,column] of [visible.slice(0,split),visible.slice(split)].entries()) {
    column.sort((a,b)=>a.y-b.y)
    const top=tops[side]
    let prev=top-pitch
    for(const [i,p] of column.entries()){
      const end=bottom-(column.length-i-1)*pitch
      const preferred=p.y*.75+(top+(i+.5)*(bottom-top)/column.length)*.25
      const y=Math.round(Math.min(end,Math.max(prev+pitch,preferred)))
      const x=side?width-inset:inset
      labels.push({...p,left:!side,labelX:x,labelY:y,maxWidth:inset-6,compact})
      prev=y
    }
  }
  return {labels,pages,page}
}
