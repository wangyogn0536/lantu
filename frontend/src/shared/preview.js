// The renderer accepts only bounded primitives. Never pass model text to markup,
// loaders, shaders or a network request. Both the API and saved plans use this check.
const shapes = new Set(['box','cylinder','sphere','ring','screen','light','grille','cone'])
const validTuple = (a, limit, min=-limit) => Array.isArray(a) && a.length===3 &&
  a.every(n=>Number.isFinite(n) && n>=min && n<=limit)

export function normalizeAppearance(value) {
  if (!Array.isArray(value?.objects)) return null
  const objects = []
  for (const row of value.objects.slice(0,32)) {
    if (!Array.isArray(row)) continue
    const [shape,position,size,color,angles=[0,0,0],label,partName] = row
    if (!shapes.has(shape) || !validTuple(position,5000) || !validTuple(size,5000,0.01) ||
        !validTuple(angles,360) || typeof color!=='string' || !/^#[a-f0-9]{6}$/i.test(color)) continue
    const object=[shape,position,size,color,angles,typeof label==='string'?label.slice(0,18):'']
    // The screen text and the part name are different fields. Legacy rows omit the latter.
    if (typeof partName==='string' && /\p{Script=Han}/u.test(partName)) object.push(partName.trim().slice(0,48))
    objects.push(object)
  }
  if (!objects.length) return null
  const tags=Array.isArray(value.tags) ? value.tags.filter(t=>typeof t==='string' && t.trim().length && t.length<=18).slice(0,5) : []
  return {objects,tags}
}

// Earlier plans have structure notes but no scene. Use their parts and proportions,
// and never pass a generic enclosure off as the requested finished product.
export function projectAppearance({plan, prompt}) {
  const scene=normalizeAppearance(plan.appearance)
  if(scene) return {...scene,source:'外观概念图'}
  const idea=[plan.title,prompt].join(' ')
  const notes=(plan.structure || []).join(' ')
  const details=[idea,notes,...plan.parts.map(p=>p.name+' '+p.model)].join(' ')
  const tags=plan.parts.map(p=>p.name).slice(0,4)
  const color = /黑色|黑壳/.test(idea) ? '#33383f' : /蓝色/.test(idea) ? '#599ac6' : /红色/.test(idea) ? '#b44b42' : '#e8e7e2'
  const lcd=/OLED|LCD|显示[屏窗]|屏幕|显示器/i.test(details) && !/无屏|不带屏/.test(idea)
  const temp=/温湿度/.test(idea)
  const knob=/旋钮|编码器/.test(details)
  const dims=notes.match(/(\d{1,4})\s*[xX×*]\s*(\d{1,4})\s*[xX×*]\s*(\d{1,4})\s*mm/i)
  const [w,h,d] = dims && dims.slice(1).every(v=>Number(v)>0) ? dims.slice(1).map(Number) : [100,72,40]
  const dark='#343941'
  const objects=[]
  if (/台灯|阅读灯/.test(idea)) {
    objects.push(['cylinder',[0,6,0],[100,12,100],color],
      ['cylinder',[-29,83,0],[8,154,8],dark],['box',[15,160,0],[108,12,34],color],
      ['light',[22,153,0],[85,2,26],'#ffe7b2'])
    if(knob) objects.push(['cylinder',[18,16,7],[19,9,19],dark])
  } else if (/机械臂/.test(idea)) {
    objects.push(['cylinder',[0,10,0],[82,20,82],dark],['box',[-9,48,0],[22,84,24],color,[0,0,14]],
      ['box',[17,104,0],[92,19,23],color,[0,0,23]],['box',[86,107,0],[64,15,20],color,[0,0,-28]])
    for(const [x,y] of [[0,16],[-20,88],[56,120]]) objects.push(['cylinder',[x,y,0],[27,32,27],dark,[90,0,0]])
    for(const y of [84,99]) objects.push(['box',[117,y,0],[25,4,10],dark])
  } else {
    const round=/圆柱|圆筒/.test(idea)
    const depth=round?w:d
    objects.push([round?'cylinder':'box',[0,h/2,0],[w,h,depth],color])
    if (lcd) objects.push(['screen',[knob?-w*.12:0,h*.56,depth/2],[w*.55,h*.42,depth*.08],'#121921',[0,0,0],temp?'24.8°C   56%':''])
    if (/音箱|扬声器|喇叭/.test(details)) objects.push(['grille',[0,h*(lcd ? .16 : .5),depth/2],[w*.68,h*(lcd ? .17 : .66),depth*.02],dark])
    if(knob) objects.push(['cylinder',[w*.32,h*.45,depth*.54],[h*.2,depth*.13,h*.2],dark,[90,0,0]])
    if (/USB/i.test(details)) objects.push(['box',[-w/2,h*.27,0],[w*.02,h*.055,depth*.27],dark])
    if (temp) objects.push(['grille',[-w/2,h*.65,0],[depth*.47,h*.22,w*.012],dark,[0,-90,0]])
  }
  const reference = (temp && lcd && !/黑色|红色|蓝色|圆柱|无屏/.test(idea)) ? 'desktop-thermohygrometer'
    : /智能眼镜/.test(idea) ? 'smart-glasses'
    : /温室灌溉|种植机/.test(idea) ? 'herb-garden'
    : /3D\s*打印机/i.test(idea) ? 'desktop-3d-printer'
    : /骑行抬头/.test(idea) ? 'heads-up-glasses' : null
  return {tags,objects,source:reference?'同类外观参考':'外形草图',reference}
}
