// Millimetres, Y up. A node represents a placement, not a certified component.
export const groups={
  '主控':'#149489','传感器':'#7c61c7','执行器':'#e47637','电源':'#cc922c','显示':'#d85483',
  '结构':'#3285d5','传动':'#54934d','打印件':'#9a6e45','连接':'#587787','其他':'#777c89'
}
export const shapes={box:'长方体',cylinder:'圆柱',tube:'圆管',sphere:'球体'}
const kinds=[
  ['打印件',/打印件|3D.?印制|3d.?print(ed)? part/i],
  ['主控',/主板|主控|控制板|单片机|开发板|esp32|mcu|arduino|motherboard/i],
  ['传感器',/传感|探针|限位|探头|热敏|sensor|endstop/i],
  ['显示',/显示|屏|lcd|oled|display|screen/i],
  ['执行器',/电机|风扇|舵机|马达|泵|热床|加热|打印头|挤出|motor|heater|extruder/i],
  ['电源',/供电|电源|电池|充电|稳压|power|battery/i],
  ['传动',/丝杆|光轴|导轨|轴承|滑轨|皮带|同步|联轴器|bearing|belt|rod|shaft/i],
  ['结构',/框架|型材|壳|底座|机架|螺|面板|支架|底板|支撑|外框|frame|base|bracket|case/i],
  ['连接',/线材|排针|接口|插头|杜邦|线缆|usb|cable/i]
]
export const classify=name=>kinds.find(([,regex])=>regex.test(name))?.[0] || '其他'
const tuple=(v,min,max)=>Array.isArray(v)&&v.length===3&&v.every(n=>Number.isFinite(n)&&n>=min&&n<=max)
export const validGeometry=n=>n && Object.hasOwn(shapes,n.shape) && tuple(n.position,-10000,10000) &&
  tuple(n.size,.1,5000) && tuple(n.rotation,-360,360)
export const round=n=>Math.round(n*100)/100
export const shapeSize=(shape,[x,y,z])=>shape==='box'?[x,y,z]:shape==='sphere'?[x,x,x]:[x,y,x]

export function childrenOf(nodes,id) {
  const seen=new Set([id])
  for (const parent of seen) for (const node of nodes) if (node.parent===parent) seen.add(node.id)
  return seen
}

export function validLayout(nodes) {
  if (!Array.isArray(nodes)||!nodes.length||nodes.length>160) return false
  const ids=new Set(nodes.map(n=>n?.id))
  return ids.size===nodes.length && nodes.every(n=>validGeometry(n)&&typeof n.id==='string' &&
    typeof n.name==='string'&&Object.hasOwn(groups,n.category)&&
    (n.parent===null || (ids.has(n.parent)&&!childrenOf(nodes,n.id).has(n.parent))))
}

export function estimateSize(part,scale) {
  const desc=part.name+' '+(part.model||'')
  const dims=desc.match(/(\d{1,4}(?:\.\d+)?)\s*[x×*]\s*(\d{1,4}(?:\.\d+)?)\s*[x×*]\s*(\d{1,4}(?:\.\d+)?)\s*mm/i)
  if (dims) {
    const [x,z,y]=dims.slice(1).map(Number)
    if(tuple([x,y,z],.1,5000))return [x,y,z]
  }
  const base={'主控':[.42,.06,.31],'电源':[.42,.16,.28],'结构':[.55,.08,.35],'显示':[.38,.22,.045],
    '传动':[.06,.58,.06],'执行器':[.19,.2,.19],'传感器':[.15,.07,.1],'连接':[.12,.05,.05]}
  return (base[classify(desc)]||[.15,.12,.14]).map(v=>round(Math.max(1,scale*v)))
}

function printerLayout(plan) {
  const match=(plan.summary+' '+plan.structure.join(' ')).match(/(\d{2,3})\s*[x×*]\s*\d{2,3}/)
  const s=Math.max(80,Math.min(400,Number(match?.[1])||120))
  const bar=Math.round(s/9),w=s*1.58,d=s*1.65,h=s*1.6
  const items=[]
  function add(name,pattern,size,pos,shape='box',angle=[0,0,0],parent=0) {
    items.push({name,pattern,size,pos,shape,angle,parent})
  }
  const frame=/框架|型材|机架|frame|extrusion/i
  add('底座左梁',frame,[bar,bar,d],[-w/2,bar/2,0])
  add('底座右梁',frame,[bar,bar,d],[w/2,bar/2,0])
  for(const side of [-1,1]) {
    add(side<0?'后横梁':'前横梁',frame,[w-bar,bar,bar],[0,bar/2,side*(d-bar)/2])
    add(side<0?'左立柱':'右立柱',frame,[bar,h,bar],[side*w/2,h/2+bar,0])
    add(side<0?'左丝杆':'右丝杆',/丝杆|丝杠|lead.?screw/i,[bar*.45,h,bar*.45],[side*(w/2-bar),h/2+bar,0],'cylinder')
    add(side<0?'左导轨':'右导轨',/导轨|光轴|rail|rod/i,[bar*.65,bar*.65,d*.86],[side*s*.28,bar*1.45,0])
    add(side<0?'左升降电机':'右升降电机',/电机|motor/i,[bar*1.9,bar*1.9,bar*1.9],[side*(w/2-bar),bar*2,0])
  }
  add('上横梁',frame,[w+bar,bar,bar],[0,h+bar*1.5,0])
  add('打印头横梁',/导轨|光轴|横梁|型材|rail/i,[w,bar,bar],[0,h*.7,bar])
  add('打印头',/打印头|热端|挤出机|hotend|extruder/i,[bar*2.3,bar*2.5,bar*1.8],[0,h*.7,bar*2.4],'box',[0,0,0],13)
  add('打印平台',/热床|平台|heated bed/i,[s,bar*.44,s],[0,bar*2.1,0])
  if(/屏|display|lcd/i.test(plan.parts.map(p=>p.name).join(' ')))
    add('显示模块',/屏|display|lcd/i,[bar*3.6,bar*2.4,bar*.62],[w/2+bar*1.6,h*.56,bar],'box',[-25,0,0],8)
  const spool=/料盘|卷盘|线盘|卷轴|耗材架|spool/i
  if(spool.test([plan.summary,...plan.structure,...plan.parts.map(p=>p.name)].join(' '))) {
    add('料盘支座',/料盘支|耗材架|spool holder/i,[bar,s*.4,bar],[0,h+bar*2+s*.2,0],'box',[0,0,0],12)
    add('顶部料盘',spool,[s*.65,s*.26,s*.65],[0,h+bar*2+s*.38,0],'tube',[0,0,90],items.length-1)
  }
  return items
}

const shapeNames={screen:'显示面板',grille:'格栅',light:'灯组',box:'结构件',cylinder:'柱体',sphere:'球体',cone:'锥体包络',ring:'环形件'}
const patterns={screen:/屏|oled|lcd|display/i,grille:/格栅|风扇|喇叭/i,light:/灯|led/i,cylinder:/旋钮|电机|轴|杆|柱/,ring:/环|轮|轴承/,box:/机架|型材|外壳|支架|底座|框|面板/}
function layoutItems(appearance) {
  return appearance.objects.map(([kind,pos,size,,angle=[0,0,0],,partName],i)=>{
    const shape=kind==='ring'?'tube':kind==='sphere'?'sphere':kind==='cylinder'?'cylinder':'box'
    const dims=shape==='tube'?[size[0],size[2],size[0]]:size
    return {name:partName || shapeNames[kind]+' '+(i+1),pattern:partName?null:i===0?patterns.box:patterns[kind],size:dims,pos,shape,
      angle:kind==='ring'?[90,0,0]:angle,parent:i?0:null}
  })
}

export function initialLayout(plan,appearance) {
  const printer=/3d\s*打印机|3d printer/i.test(plan.title) && !/光固化|三角洲|封闭式|树脂/.test(plan.title+plan.summary)
    && appearance.objects.length<8
  const items=printer ? printerLayout(plan) : layoutItems(appearance)
  const used=new Set()
  const nodes=items.map(({name,pattern,pos,size,shape,angle,parent},i)=>{
    const index=plan.parts.findIndex((part,n)=>!used.has(n)&&(pattern?pattern.test(part.name):part.name===name))
    const part=plan.parts[index]
    if (part) used.add(index)
    return {id:'g'+i,name:part?.name||name,category:part?classify(part.name):'结构',bom:index,
      position:pos.map(round),size:shapeSize(shape,size.map(n=>round(Math.max(.1,n)))),shape,rotation:angle,
      parent:i?'g'+parent:null,source:printer?'布局估算':'外形估算'}
  })
  const span=Math.max(10,...nodes.flatMap(n=>n.size))
  const center=nodes[0].position
  const extra=plan.parts.filter((p,i)=>!used.has(i)).length
  const columns=Math.max(1,Math.ceil(Math.sqrt(extra)))
  let j=0
  plan.parts.forEach((part,i)=>{
    if (used.has(i)) return
    const category=classify(part.name)
    const shape=/螺|丝杆|电机|轴承|光轴|旋钮/.test(part.name)?'cylinder':'box'
    const size=shapeSize(shape,estimateSize(part,span))
    const step=span*.72/columns
    const position=[center[0]+(j%columns-(columns-1)/2)*step,Math.max(0,center[1])+size[1]/2,
      center[2]+(Math.floor(j/columns)-(Math.ceil(extra/columns)-1)/2)*step].map(round)
    nodes.push({id:'b'+i,bom:i,name:part.name,category,shape,size,position,rotation:[0,0,0],parent:null,source:'待定位'})
    j++
  })
  return nodes
}

// AI may provide only numeric layout instructions for the known nodes; no code, files or URLs.
export function applyLayout(nodes,rows) {
  if (!Array.isArray(rows)||rows.length!==nodes.length) return null
  const byIndex=new Map()
  for (const row of rows) {
    if (!Array.isArray(row)||row.length!==6) return null
    const [i,parent,shape,position,size,rotation]=row
    if (!Number.isInteger(i)||i<0||i>=nodes.length||byIndex.has(i)||
        !(parent===-1 || (Number.isInteger(parent)&&parent>=0&&parent<nodes.length))) return null
    if (!validGeometry({shape,position,size,rotation})) return null
    byIndex.set(i,{parent:parent===-1?null:nodes[parent].id,shape,position,size:shapeSize(shape,size),rotation})
  }
  const result=nodes.map((n,i)=>({...n,...byIndex.get(i),source:'AI 估算'}))
  return validLayout(result)?result:null
}

export function moveParts(nodes,ids,delta) {
  return nodes.map(n=>ids.includes(n.id)?{...n,position:n.position.map((v,i)=>round(v+delta[i]))}:n)
}

// Sort by the original coordinates and pack bounding spheres on a separated grid.
// At 100%, no two volumes intersect, even with rotated or coincident parts.
export function explode(nodes,amount) {
  if(!amount||nodes.length<2) return nodes
  const cols=Math.ceil(Math.sqrt(nodes.length))
  const sorted=nodes.slice().sort((a,b)=>b.position[1]-a.position[1]||a.position[0]-b.position[0])
  const centers=new Map()
  let y=0
  for(let i=0;i<sorted.length;i+=cols){
    const line=sorted.slice(i,i+cols).sort((a,b)=>a.position[0]-b.position[0])
    const diam=line.map(n=>Math.hypot(...n.size))
    const height=Math.max(...diam)
    let x=-diam.reduce((a,b)=>a+b,0)*.55
    line.forEach((n,k)=>{
      centers.set(n.id,[x+diam[k]*.55,y-height*.55,0])
      x+=diam[k]*1.1
    })
    y-=height*1.1
  }
  return nodes.map(n=>({...n,position:n.position.map((v,i)=>v+(centers.get(n.id)[i]-v)*amount)}))
}
