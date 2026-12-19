import React,{useEffect,useMemo,useRef,useState} from 'react'
import {
  ArrowCounterClockwise,ArrowUUpLeft,ArrowUUpRight,ArrowsClockwise,ArrowsIn,ArrowsOut,
  CaretRight,CheckCircle,Circle,Cube,CubeTransparent,CrosshairSimple,Eye,EyeSlash,
  Image,Minus,NotePencil,Plus,SelectionAll,Stack,Tag,WarningCircle,X
} from '@phosphor-icons/react'
import {applyLayout,groups,initialLayout,moveParts,validLayout} from '../../../shared/mech/model.js'
import {rebuildAssembly} from '../plan.js'
import {Panel,CadPanel,PartForm} from './Dialogs.jsx'
import {partName,partNumber,placeCallouts} from './callouts.js'
import './mech.css'

function Tool({name,children,...props}) {
  return <button type="button" title={name} aria-label={name} {...props}>{children}</button>
}

function PartCallouts({projection,model,select}) {
  const [paging,setPaging]=useState({page:0})
  const [hover,setHover]=useState(null)
  const focus=model.selected.at(-1)
  const {labels,pages,page}=placeCallouts(projection,paging.page,paging.focus===focus?null:focus)
  const changePage=index=>setPaging({page:index,focus})
  return <div className="part-callouts" role="group" aria-label="爆炸图部件名称">
    {pages>1 && <div className="callout-pages">
      <Tool name="上一组标注" disabled={!page} onClick={()=>changePage(page-1)}>‹</Tool>
      {page+1}/{pages}
      <Tool name="下一组标注" disabled={page===pages-1} onClick={()=>changePage(page+1)}>›</Tool>
    </div>}
    {labels.map(({id,index,x,y,labelX,labelY,left,maxWidth,compact})=>{
      const node=model.nodes[index]
      if (node?.id!==id || model.hidden.includes(id)) return null
      const number=partNumber(index)
      const name=partName(node)
      const selected=model.selected.includes(id)
      const active=selected || id===hover
      const color=active?'#ce580c':groups[node.category]
      return <div key={id} className={'part-callout'+(active?' active':'')+(compact?' compact':'')}
        style={{'--marker':color}} data-part={id}>
        <svg aria-hidden="true" width="100%" height="100%">
          <polyline points={labelX+','+labelY+' '+(labelX+(left?8:-8))+','+labelY+' '+x+','+y}/>
          <circle cx={x} cy={y} r={active?4:3}/>
        </svg>
        <button className={left?'on-left':'on-right'} style={{left:labelX,top:labelY,'--room':maxWidth+'px'}}
          aria-label={'定位部件 '+number+' '+name} aria-pressed={selected} title={number+' · '+name+' · '+node.source}
          onPointerEnter={()=>setHover(id)} onPointerLeave={()=>setHover(null)}
          onClick={e=>select(id,e.shiftKey||e.ctrlKey||e.metaKey)}>
          <b>{number}</b><span>{name}</span>
        </button>
      </div>
    })}
  </div>
}

function Viewport({model,select,move,view}) {
  const target=useRef(null)
  const actions=useRef(null)
  const [status,setStatus]=useState('loading')
  const [size,setSize]=useState('')
  const [projection,setProjection]=useState(null)
  useEffect(()=>{
    actions.current={select,move,model}
    view.current?.update(model)
  },[model,select,move,view])
  useEffect(()=>{
    const controller=new AbortController()
    const {signal}=controller
    import('./viewport.js').then(async({createViewport})=>{
      if(signal.aborted)return
      const renderer=await createViewport(target.current,{
        select:(...args)=>actions.current.select(...args),
        move:(...args)=>actions.current.move(...args),measure:setSize,project:setProjection
      },signal)
      if(signal.aborted)return
      view.current=renderer
      renderer.update(actions.current.model)
      setStatus('ready')
    }).catch(()=>{if(!signal.aborted)setStatus('failed')})
    return ()=>{controller.abort();view.current=null}
  },[view])
  return <>
    <div className="assembly-surface" ref={target} role="img" aria-label="三维装配视图"/>
    {model.labels && projection && <PartCallouts projection={projection} model={model} select={select}/>}
    {size && !model.amount && <div className="mech-dimensions">包络估算 · {size} mm</div>}
    {status!=='ready' && <p className="mech-status" role="status">{status==='loading'?'正在加载三维布局…':'三维视图加载失败，请刷新重试。'}</p>}
  </>
}

function Tree({nodes,hidden,generated,selected,select,hide,cad,labels}) {
  const [closed,setClosed]=useState([])
  const tree=useRef(null)
  useEffect(()=>{
    const id=selected.at(-1)
    if(!id)return
    const ancestors=[]
    let parent=nodes.find(n=>n.id===id)?.parent
    while(parent){ancestors.push(parent);parent=nodes.find(n=>n.id===parent)?.parent}
    setClosed(old=>old.filter(k=>!ancestors.includes(k)))
    const frame=requestAnimationFrame(()=>{
      const row=tree.current?.querySelector('[data-picked="true"]')
      if(!row)return
      // Scroll just the tree, not the entire page when a phone user taps a label.
      const box=tree.current.getBoundingClientRect(),item=row.getBoundingClientRect()
      if(item.top<box.top)tree.current.scrollTop+=item.top-box.top
      else if(item.bottom>box.bottom)tree.current.scrollTop+=item.bottom-box.bottom
    })
    return ()=>cancelAnimationFrame(frame)
  },[selected,nodes])
  const children=new Map()
  const numbers=new Map(nodes.map((n,i)=>[n.id,partNumber(i)]))
  for (const n of nodes) {
    if(!children.has(n.parent))children.set(n.parent,[])
    children.get(n.parent).push(n)
  }
  function rows(parent,depth) {
    return children.get(parent)?.map(n=>{
      const off=hidden.includes(n.id),on=selected.includes(n.id)
      const branch=children.has(n.id),open=!closed.includes(n.id),done=generated.includes(n.id)
      return <React.Fragment key={n.id}>
        <div className={'mech-row'+(on?' picked':'')+(off?' muted':'')} style={{paddingLeft:5+Math.min(5,depth)*11}}
          data-picked={selected.at(-1)===n.id} data-node={n.id}>
          {branch?<Tool name={(open?'折叠':'展开')+n.name} aria-expanded={open}
            onClick={()=>setClosed(open?[...closed,n.id]:closed.filter(k=>k!==n.id))}><CaretRight size={11}/></Tool>
            :<span className="tree-stem">{depth?'└':''}</span>}
          <Tool name={(off?'显示':'隐藏')+n.name} style={{color:groups[n.category]}} onClick={()=>hide([n.id])}>
            {off?<EyeSlash size={15}/>:<Eye size={15}/>}
          </Tool>
          <button className="mech-name" aria-pressed={on} title={n.name+' · '+n.source+' · Shift 多选移动，⌘/Ctrl 多选导出'}
            onClick={e=>select(n.id,e.shiftKey||e.metaKey||e.ctrlKey)}>
            {labels && <span className="tree-number" aria-hidden="true">{numbers.get(n.id)}</span>}
            {labels?partName(n):n.name}
          </button>
          <Tool name={'生成 CAD：'+n.name} onClick={()=>cad([n])}>
            {done?<CheckCircle weight="fill" color="#178368" size={15}/>:<Circle size={13}/>}
          </Tool>
        </div>
        {open && rows(n.id,depth+1)}
      </React.Fragment>
    })
  }
  return <div className="assembly-tree" ref={tree} aria-label="装配树">{rows(null,0)}</div>
}

export default function Assembly({project,appearance,accountId,cover,update,children}) {
  const {plan}=project
  const initial=useMemo(()=>initialLayout(plan,appearance),[plan,appearance])
  const saved=project.mechanical
  const data=saved && validLayout(saved.nodes)?saved:{nodes:initial,hidden:[],generated:[],baseCount:plan.parts.length}
  const {nodes,hidden,generated}=data
  const [selected,setSelected]=useState([])
  const [multi,setMulti]=useState(false)
  const [solid,setSolid]=useState(false)
  const [amount,setAmount]=useState(0)
  const [showNames,setShowNames]=useState(true)
  const [history,setHistory]=useState({past:[],future:[]})
  const [fitKey,setFitKey]=useState(0)
  const [modal,setModal]=useState(null)
  const [warning,setWarning]=useState('')
  const [loading,setLoading]=useState(false)
  const view=useRef(null),task=useRef(null)
  const oldAmount=useRef(amount)
  const picks=selected.map(id=>nodes.find(n=>n.id===id)).filter(Boolean)
  const current=picks.at(-1)
  const loose=nodes.filter(n=>n.parent===null).slice(1)
  const available=nodes.filter(n=>!hidden.includes(n.id))
  const categories=Object.keys(groups).filter(g=>nodes.some(n=>n.category===g))
  useEffect(()=>()=>task.current?.abort(),[])
  useEffect(()=>{oldAmount.current=amount},[amount])
  function commit(next,action='change',fit=false) {
    if (!validLayout(next.nodes)) {setWarning('布局超出范围或存在循环连接，已保留原位置。');return false}
    if (project.proposal && next.nodes.length!==nodes.length) {
      setWarning('请先确认或取消左侧待处理的方案修改。');return false
    }
    try {
      const manual=next.nodes.filter(n=>n.manual)
      const changed=next.nodes.length!==nodes.length || manual.some(n=>n.name!==nodes.find(x=>x.id===n.id)?.name)
      const draft=changed ? {...plan,parts:[...plan.parts.slice(0,next.baseCount),...manual.map(n=>({
        name:n.name,model:'自定义结构件',quantity:1,unitPrice:null,reason:'装配工作区手动添加',alternative:'待核实'
      }))]}:plan
      update({...project,plan:draft,mechanical:next})
    }catch(e){setWarning(e.message);return false}
    setWarning('')
    if(action!=='export')setHistory(h=>action==='undo'
      ?{past:h.past.slice(0,-1),future:[data,...h.future]}
      :{past:[...h.past.slice(-29),data],future:action==='redo'?h.future.slice(1):[]})
    if(fit){setFitKey(k=>k+1);setAmount(0)}
    setSelected(prev=>prev.filter(id=>next.nodes.some(n=>n.id===id)&&!next.hidden.includes(id)))
    return true
  }
  function undo(){if(history.past.length)commit(history.past.at(-1),'undo',true)}
  function redo(){if(history.future.length)commit(history.future[0],'redo',true)}
  useEffect(()=>{
    function key(e) {
      if(e.target.closest('input,textarea,select,[contenteditable]')||document.querySelector('dialog[open]'))return
      if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo()}
      if(e.key==='Escape'){setSelected([]);setMulti(false)}
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  })
  function select(id,add) {
    if(!id){setSelected([]);return}
    if(hidden.includes(id))commit({...data,hidden:hidden.filter(x=>x!==id)})
    setSelected(ids=>!add&&!multi?[id]:ids.includes(id)?ids.filter(k=>k!==id):[...ids,id])
  }
  function move(ids,delta) {
    if(!ids.length||!delta.some(Boolean))return
    commit({...data,nodes:moveParts(nodes,ids,delta),generated:generated.filter(id=>!ids.includes(id))})
    if(amount)setAmount(0)
  }
  function hide(ids) {
    const allHidden=ids.every(id=>hidden.includes(id))
    const next=allHidden?hidden.filter(id=>!ids.includes(id)):[...new Set([...hidden,...ids])]
    commit({...data,hidden:next})
  }
  function close(){task.current?.abort();setModal(null);setLoading(false)}
  function edit(node){setModal({type:'part',node})}
  function savePart(item) {
    const adding=!item.id
    if (adding) {
      const extra=nodes.filter(n=>n.manual).length
      item={...item,id:'manual-'+crypto.getRandomValues(new Uint32Array(2)).join('-'),manual:true,bom:data.baseCount+extra}
    }
    const list=adding?[...nodes,item]:nodes.map(n=>n.id===item.id?item:n)
    if(commit({...data,nodes:list,generated:generated.filter(id=>id!==item.id)},'change',true)){
      setSelected([item.id]);close()
    }
  }
  function cad(parts) {if(parts.length)setModal({type:'cad',nodes:parts})}
  function reset() {
    const original=initialLayout({...plan,parts:plan.parts.slice(0,data.baseCount)},appearance)
    const manual=nodes.filter(n=>n.manual).map(n=>({...n,parent:null}))
    commit({...data,nodes:[...original,...manual],hidden:[],generated:[]},'change',true)
    setSelected([])
  }
  async function rebuild() {
    const controller=new AbortController()
    task.current=controller
    setLoading(true)
    try {
      const result=await rebuildAssembly(accountId,plan,nodes,cover,controller.signal)
      if(controller.signal.aborted)return
      const layout=applyLayout(nodes,result.layout)
      if(!layout)throw new Error('未取得有效装配关系。')
      if(commit({...data,nodes:layout,generated:[],hidden:[]},'change',true))close()
    }catch(e) {
      if(!controller.signal.aborted)setModal({type:'layout',error:e.message})
    } finally {if(!controller.signal.aborted)setLoading(false)}
  }
  const labels=amount>0 && showNames
  const model={nodes,hidden,selected,amount,solid,multi,fitKey,labels,refit:oldAmount.current!==amount}
  return <div className="work-area mech-layout">
    <section className="mech-stage" aria-label="机械装配">
      <Viewport model={model} view={view} select={select} move={move}/>
      {amount>0 && <button className="label-switch" aria-pressed={showNames} title={showNames?'隐藏部件标注':'显示部件标注'}
        onClick={()=>setShowNames(!showNames)}><Tag size={15}/>部件标注</button>}
      <div className="mech-top">
        <div className="mech-tools">
          <Tool name="撤销布局操作" disabled={!history.past.length} onClick={undo}><ArrowUUpLeft/></Tool>
          <Tool name="重做布局操作" disabled={!history.future.length} onClick={redo}><ArrowUUpRight/></Tool>
          <Tool name="重置初始布局" onClick={reset}><ArrowCounterClockwise/></Tool>
        </div>
        <div className="mech-tools">
          <Tool name="适配整机" onClick={()=>view.current?.fit(true)}><CrosshairSimple/></Tool>
          <Tool name="分解装配" aria-pressed={!!amount} onClick={()=>setAmount(amount?0:1)}>{amount?<ArrowsIn/>:<ArrowsOut/>}</Tool>
          <Tool name="显示实体" aria-pressed={solid} onClick={()=>setSolid(!solid)}><CubeTransparent/></Tool>
        </div>
        <button className="mech-add" disabled={nodes.length>=160 || plan.parts.length>=80} onClick={()=>edit(null)}><Plus weight="bold"/>部件</button>
      </div>
      <div className="mech-corner">
        <button onClick={()=>setModal({type:'layout'})}><ArrowsClockwise/>重建布局</button>
        <button className="make-cad" disabled={!available.length} onClick={()=>cad(picks.length?picks:available)}>
          <Cube/>生成 CAD{picks.length?' · '+picks.length:''}
        </button>
        <button onClick={()=>setModal({type:'images'})}><Image/>参考图</button>
      </div>
      {warning && <button className="mech-alert" onClick={()=>setWarning('')}>{warning} <X/></button>}
      {!available.length && <button className="mech-status" onClick={()=>commit({...data,hidden:[]})}>全部已隐藏 · 显示全部</button>}
      <div className="mech-bottom">
        <div className="mech-tools">
          <Tool name="缩小装配" onClick={()=>view.current?.zoom(.8)}><Minus/></Tool>
          <Tool name="放大装配" onClick={()=>view.current?.zoom(1.25)}><Plus/></Tool>
        </div>
        <div className="explode-bar"><Stack size={16}/>爆炸图
          <input type="range" aria-label="爆炸程度" value={Math.round(amount*100)} min="0" max="100" onChange={e=>setAmount(+e.target.value/100)}/>
          <output>{Math.round(amount*100)}%</output>
          <Tool name="合拢" disabled={!amount} onClick={()=>setAmount(0)}><ArrowsIn size={17}/></Tool>
        </div>
        <Tool name="多选移动" aria-pressed={multi} onClick={()=>setMulti(!multi)}><SelectionAll size={18}/></Tool>
      </div>
      <p className="mech-hint">{labels && current
        ? partNumber(nodes.indexOf(current))+' · '+partName(current)
        : amount?'点击名称或部件可高亮 · 合拢后可移动':multi?'点击部件多选，再关闭多选进行拖动':'拖动空白旋转 · 滚轮缩放 · 拖动部件移动 · Shift 多选'}</p>
    </section>
    <aside className="mech-list" aria-label="装配部件">
      <header><b>部件 · {nodes.length}</b><span>CAD {generated.length}/{nodes.length}</span>
        <Tool name="显示全部" disabled={!hidden.length} onClick={()=>commit({...data,hidden:[]})}><Eye size={16}/></Tool>
      </header>
      {loose.length>0 && <button className="mech-loose" onClick={()=>select(loose[0].id,false)}><WarningCircle size={15}/>{loose.length} 个未连接到主装配</button>}
      <Tree {...{nodes,selected,generated,hidden,select,hide,cad,labels}}/>
      {current && <div className="mech-detail">
        <div><strong>{picks.length>1?'已选 '+picks.length+' 项':labels?partName(current):current.name}</strong>
          <Tool name="编辑零件" onClick={()=>edit(current)}><NotePencil size={16}/></Tool>
          <Tool name="取消选择" onClick={()=>setSelected([])}><X size={15}/></Tool>
        </div>
        <p>{current.source} · {current.size.join(' × ')} mm</p>
        {plan.parts[current.bom] && <p>{plan.parts[current.bom].model} · 物料数量 {plan.parts[current.bom].quantity??'待确认'}</p>}
        <div className="mech-coords">{['X','Y','Z'].map((s,i)=><label key={s}>{s}
          <input type="number" key={current.id+':'+current.position[i]} defaultValue={current.position[i]} step="any" aria-label={s+' 坐标'}
            onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur()}}
            onBlur={e=>{
              const k=e.target.valueAsNumber
              if(!Number.isFinite(k)||Math.abs(k)>10000){e.target.value=current.position[i];return}
              move(selected,[0,1,2].map(a=>i===a?k-current.position[i]:0))
            }}/>
        </label>)}</div>
      </div>}
      <div className="mech-legend">
        {categories.map(name=>{
          const ids=nodes.filter(n=>n.category===name).map(n=>n.id)
          const off=ids.every(id=>hidden.includes(id))
          return <button key={name} style={{color:groups[name]}} aria-label={(off?'显示':'隐藏')+'全部'+name} aria-pressed={!off}
            onClick={()=>hide(ids)}>{off?<EyeSlash/>:<Eye/>}{name} ({ids.length})</button>
        })}
      </div>
      <details className="mech-notes"><summary>装配建议 · 尺寸待核实</summary>
        <ul>{plan.structure.map((s,i)=><li key={i}>{s}</li>)}</ul>
        <p>每个物料行按一组表示，外形参考件不重复计入物料。连接关系为推断，不代表物理装配已验证。</p>
      </details>
    </aside>
    {modal?.type==='part' && <PartForm node={modal.node} nodes={nodes} save={savePart} close={close}/>}
    {modal?.type==='cad' && <CadPanel title={plan.title} nodes={modal.nodes} close={close}
      complete={ids=>commit({...data,generated:[...new Set([...generated,...ids])]},'export')}/>}
    {modal?.type==='layout' && <Panel title="重建装配布局" close={close}>
      <p>让 DeepSeek 根据当前部件、结构说明{cover.source && !cover.stale?'和概览图片':''}重新估算父子关系、尺寸与位置。会调用一次模型并消耗额度。不会改变物料和概览图，结果可撤销。</p>
      {modal.error && <p role="alert">{modal.error}</p>}
      <button className="mech-submit" disabled={loading||nodes.length>100} onClick={rebuild}>{loading?'重建中…':nodes.length>100?'最多支持 100 个部件':'确认 AI 重建'}</button>
    </Panel>}
    {modal?.type==='images' && <dialog className="image-panel" aria-label="结构参考图" ref={el=>{if(el&&!el.open)el.showModal()}} onCancel={close}>
      <button aria-label="关闭参考图" onClick={close}><X size={18}/></button>{children}
    </dialog>}
  </div>
}
