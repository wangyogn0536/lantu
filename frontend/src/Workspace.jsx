import React, {lazy,Suspense,useEffect,useMemo,useState} from 'react'
import {
  ArrowLeft, BatteryCharging, CaretDown, CaretRight, Circuitry, Cpu, Cube,
  ClockCounterClockwise, Desktop, FileArrowDown, FileText, Gear, Image, Lightbulb, ListBullets,
  NotePencil, PlugsConnected, Thermometer, Stack, Wrench
} from '@phosphor-icons/react'
import {Emblem} from './Brand.jsx'
import {cost,designChoices,downloadPlan,localDate,resolveProducts} from './plan.js'
import {projectAppearance} from '../../shared/preview.js'
import {OverviewImage} from './OverviewImage.jsx'
import Wiring from './Wiring.jsx'

const Parts=lazy(()=>import('./Parts.jsx'))
const StructureViewer=lazy(()=>import('./StructureViewer.jsx'))
const sections = [
  [Image,'概览'],[ListBullets,'物料'],[Circuitry,'接线'],[Cube,'结构'],[FileText,'说明']
]
const categories = [
  ['主控',Cpu,/主控|MCU|单片机|开发板|ESP32|Arduino/i],
  ['电源',BatteryCharging,/电池|电源|充电|稳压|降压|升压|恒流|保险丝/],
  ['照明',Lightbulb,/灯板|灯带|灯珠|灯泡/],
  ['控制',Gear,/按键|编码器|开关|旋钮|电位器/],
  ['传感器',Thermometer,/传感|探头|感应|检测|测距/],
  ['显示',Desktop,/屏|显示|OLED|LCD/i],
  ['连接',PlugsConnected,/线材|杜邦线|数据线|电源线|接口|母座|插针|接头|连接|面包板/],
  ['结构',Cube,/外壳|螺丝|支架|紧固|铜柱|结构|底座|灯臂|灯罩|脚垫|防滑垫/],
  ['执行器',Gear,/电机|舵机|继电器|泵|马达/],
  ['其他',Stack,/.*/]
]
function category(part) {
  return categories.find(([, ,pattern])=>pattern.test(part.name))
}
function sumText(parts) {
  const {unknown,amount}=cost(parts)
  return unknown && unknown!==parts.length ? amount+' + 待确认' : amount
}
function TextList({title,items}) {
  return <section className="text-list"><h3>{title}</h3>
    <ul>{items.map((s,i)=><li key={i}>{s}</li>)}</ul>
  </section>
}

function CostTable({parts}) {
  const grouped={}
  for (const part of parts) (grouped[category(part)[0]]??=[]).push(part)
  const [collapsed,setCollapsed]=useState({})
  return <table className="totals">
    <thead><tr><th>类别 / 器件</th><th>数量</th><th>预估成本</th></tr></thead>
    {Object.entries(grouped).map(([name,rows])=>{
      const Arrow=collapsed[name]?CaretRight:CaretDown
      return <tbody key={name}>
        <tr><th scope="rowgroup"><button aria-label={(collapsed[name]?'展开':'收起')+name+'物料'} aria-expanded={!collapsed[name]}
          onClick={()=>setCollapsed({...collapsed,[name]:!collapsed[name]})}><Arrow size={11}/>{name}</button></th>
          <td>{rows.some(p=>p.quantity==null)?'待确认':rows.reduce((n,p)=>n+p.quantity,0)}</td><td>{sumText(rows)}</td></tr>
        {!collapsed[name] && rows.map((part,i)=><tr key={i}>
          <td>{part.name} · {part.model}</td><td>{part.quantity??'待确认'}</td><td>{sumText([part])}</td>
        </tr>)}
      </tbody>
    })}
    <tfoot><tr><th colSpan={2}>{cost(parts).label}</th><td>{sumText(parts)}</td></tr></tfoot>
  </table>
}

function Overview({project,appearance,saved,cover}){
  const p=project.plan
  const choices=designChoices(project.answers)
  const tags=appearance.tags.length ? appearance.tags : p.parts.slice(0,4).map(part=>part.name)
  return <div className="overview">
    <div className="overview-grid">
      <OverviewImage project={project} appearance={appearance} cover={cover}/>
      <section className="summary">
        <div className="keywords">{tags.map((tag,i)=><span key={i}>{tag}</span>)}</div>
        <h2>AI 摘要</h2>
        <p>{p.summary}</p>
      </section>
      <div className="project-title">
        <h1>{p.title}</h1>
        <div><Emblem/>{cover.src?'Seedream 5.0 Flash':appearance.source} · {localDate(project.createdAt)}{!saved && ' · 未保存'}</div>
      </div>
    </div>
    {p.parts.length>0 && <CostTable parts={p.parts}/>}
    <p className="fine-print">设计初稿，未经实物验证。成本按物料估算，不是供应商实时报价。</p>
    <section className="text-list"><h3>原始需求</h3><p>{project.prompt}</p></section>
    {choices.length>0 && <TextList title="设计选择" items={choices}/>}
    <TextList title="功能与指标" items={p.features}/>
    <TextList title="硬件架构" items={p.architecture}/>
  </div>
}

function Instructions({project}){
  const plan=project.plan
  const blocks=[['设计假设',plan.assumptions],['固件实现思路',plan.firmware],['测试计划（未实测）',plan.tests],['风险与待确认项',plan.risks],['打样前的准备工作',plan.nextSteps]]
  return <div className="instructions">
    <h1><FileText size={16}/>方案说明</h1>
    <div>{blocks.map(([heading,items])=><TextList key={heading} title={heading} items={items}/>)}
      <section className="text-list"><h3><Wrench size={15}/>方案交付</h3>
        <p>下载八个部分的中文设计初稿，不含可投产的电路板工程、固件源码或三维模型。</p>
        <button className="blue-action" onClick={()=>downloadPlan(project)}>下载方案文档</button>
      </section>
    </div>
  </div>
}

// Start as soon as the plan is visible, not on a click or a library-wide
// history read. A changed BOM must never display a previous row's product.
function useProducts(parts) {
  const key=useMemo(()=>JSON.stringify(parts.slice(0,80).map(p=>({
    name:p.name.slice(0,80),model:(p.model||'').slice(0,160)
  }))),[parts])
  const [result,setResult]=useState(null)
  useEffect(()=>{
    const rows=JSON.parse(key)
    if (!rows.length) return
    const controller=new AbortController()
    let timer
    async function refresh() {
      try {
        const items=await resolveProducts(rows,controller.signal)
        if (controller.signal.aborted) return
        setResult({key,items})
        if (items.some(row=>row?.status==='pending')) timer=setTimeout(refresh,1800)
      } catch {
        if (!controller.signal.aborted) setResult({key,items:rows.map(()=>({status:'unavailable'}))})
      }
    }
    refresh()
    return ()=>{controller.abort();clearTimeout(timer)}
  },[key])
  return result?.key===key ? result.items : []
}

export default function Workspace({project,accountId,saved,onHome,onEdit,update,cover,onRevisions}) {
  const [index,setIndex]=useState(0)
  const products=useProducts(project.plan.parts)
  const appearance=useMemo(()=>projectAppearance({plan:project.plan,prompt:project.prompt}),[project.plan,project.prompt])
  function select(i) {
    setIndex(i)
    window.scrollTo({top:0,behavior:'instant'})
  }
  return <div className="workspace">
    <header className="project-header">
      <div className="workspace-tools">
        <div>
          <button className="back-action" onClick={onHome}><ArrowLeft size={17}/>首页</button>
          <nav aria-label="方案目录">{sections.map(([Icon,title],i)=>
            <button key={title} aria-label={title} title={title} aria-pressed={index===i} onClick={()=>select(i)}>
              <Icon size={15}/><span>{title}</span>
            </button>
          )}</nav>
          <div className="actions">
            <button onClick={onEdit} title="回到首页，用原始需求新建方案"><NotePencil size={16}/>重新设计</button>
            <button onClick={()=>downloadPlan(project)}><FileArrowDown size={16}/>下载方案</button>
            {onRevisions && <button onClick={onRevisions}><ClockCounterClockwise size={16}/>版本</button>}
          </div>
        </div>
      </div>
    </header>
    <main key={index} aria-label={sections[index][1]}>
      {!saved && <p role="alert" className="unsaved">浏览器存储不可用，请下载方案以免丢失。</p>}
      {index===0 && <Overview project={project} saved={saved} appearance={appearance} cover={cover}/>}
      {index===1 && <Suspense fallback={<div role="status" className="generating">正在加载物料…</div>}>
        <Parts items={project.plan.parts} products={products} category={category}>
          <TextList title="采购与成本建议" items={project.plan.sourcing}/>
        </Parts>
      </Suspense>}
      {index===2 && (project.plan.wiring.length ? <Wiring wiring={project.plan.wiring}/> :
        <div className="overview"><p>接线信息待补充。</p></div>)}
      {index===3 && <Suspense fallback={<div role="status" className="generating">正在加载装配工作区…</div>}>
        <StructureViewer key={cover.id} project={project} appearance={appearance}
          cover={cover} accountId={accountId} update={update}/>
      </Suspense>}
      {index===4 && <Instructions project={project}/>}
    </main>
  </div>
}
