import React,{useState} from 'react'
import {ArrowsOutSimple,Circuitry,Minus,Plus,WarningCircle} from '@phosphor-icons/react'

function wireType({signal}) {
  if (/gnd|接地|共地|^地$/i.test(signal)) return 'ground'
  if (/电源|供电|电压|\dV|VCC|VIN/i.test(signal)) return 'power'
  return 'data'
}

// Shorten repeated pin suffixes only in the drawing. The sidebar retains
// the exact terminals, direction, signal and note supplied by the plan.
function componentName(port){
  return port.replace(/(?:[\s:/：-]*)(?:GPIO.*|GND|VCC|VIN|3V3|3\.3V|5V|SDA|SCL|TXD?|RXD?|D\d+)$/i,'').trim()||port
}
function connections(wiring){
  const pairs=new Map()
  wiring.forEach((wire,i)=>{
    const from=componentName(wire.from),to=componentName(wire.to)
    const key=JSON.stringify([from,to])
    if (!pairs.has(key)) pairs.set(key,{from,to,lines:[]})
    pairs.get(key).lines.push({...wire,i})
  })
  return [...pairs.values()]
}
function Terminal({name}) {
  return <div className="terminal"><Circuitry size={26} weight="duotone"/><b>{name}</b></div>
}

export default function Wiring({wiring}) {
  const [scale,setScale]=useState(1)
  const [active,setActive]=useState(null)
  const groups=connections(wiring)
  function jump(i,side) {
    setActive(i)
    document.getElementById(side+i)?.scrollIntoView({behavior:'smooth',block:'nearest',inline:'nearest'})
  }
  return <div className="work-area">
    <div className="circuit-space">
      <div className="drawing-scroll">
        <div className="drawing" style={{zoom:scale}}>
          {groups.map(({from,to,lines},i)=>
            <div className="wire-pair" key={i}>
              <Terminal name={from}/>
              <div className="wire-lines">
                {lines.map(w=><button key={w.i} id={'line'+w.i} data-line={wireType(w)} aria-pressed={active===w.i}
                  onClick={()=>jump(w.i,'note')}><span>{w.signal}</span></button>)}
              </div>
              <Terminal name={to}/>
            </div>
          )}
        </div>
      </div>
      <div className="view-controls">
        <button aria-label="放大接线图" onClick={()=>setScale(Math.min(2,scale+.2))}><Plus/></button>
        <button aria-label="缩小接线图" onClick={()=>setScale(Math.max(.6,scale-.2))}><Minus/></button>
        <button aria-label="恢复接线图" onClick={()=>setScale(1)}><ArrowsOutSimple/></button>
      </div>
    </div>
    <aside className="inspector">
      <h2>接线建议 · {wiring.length} 条</h2>
      <p className="fine-print"><WarningCircle/> 上电前请按实际板卡版本核对电压、引脚和极性。</p>
      {wiring.map((w,i)=><button id={'note'+i} className="wire-note" key={i} aria-pressed={active===i} onClick={()=>jump(i,'line')}>
        <strong data-line={wireType(w)}>{w.signal}</strong>
        <span>{w.from} → {w.to}</span><small>{w.note}</small>
      </button>)}
    </aside>
  </div>
}
