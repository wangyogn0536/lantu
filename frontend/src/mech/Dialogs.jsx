import React,{useEffect,useRef,useState} from 'react'
import {DownloadSimple,X} from '@phosphor-icons/react'
import {childrenOf,groups,shapes,shapeSize,validGeometry} from '../../../shared/mech/model.js'
import {makeDownload} from './export.js'

export function Panel({title,close,children}) {
  const dialog=useRef(null)
  useEffect(()=>{dialog.current.showModal()},[])
  return <dialog ref={dialog} className="modal mech-dialog" aria-label={title} onCancel={close}>
    <div className="modal-heading"><h2>{title}</h2><button aria-label="关闭" onClick={close}><X size={18}/></button></div>
    {children}
  </dialog>
}

export function PartForm({nodes,node,save,close}) {
  const [shape,setShape]=useState(node?.shape||'box')
  const [error,setError]=useState('')
  const descendants=node?childrenOf(nodes,node.id):new Set()
  function submit(e) {
    e.preventDefault()
    const form=new FormData(e.currentTarget)
    const vector=key=>[0,1,2].map(i=>Number(form.get(key+i)))
    const name=form.get('name').trim()
    const item={...node,name,category:form.get('category'),shape,position:vector('position'),rotation:vector('rotation'),
      size:shapeSize(shape,vector('size')),parent:form.get('parent')||null,source:'手动设置'}
    if (!name||!validGeometry(item)){setError('请核对名称、尺寸和坐标。');return}
    save(item)
  }
  return <Panel title={node?'编辑零件':'添加零件'} close={close}>
    <form onSubmit={submit}>
      <label>零件名称<input name="name" required maxLength={72} defaultValue={node?.name} readOnly={!!node && !node.manual} placeholder="例如：显示屏支架"/></label>
      <div className="mech-fields">
        <label>类别<select name="category" defaultValue={node?.category||'结构'}>{Object.keys(groups).map(s=><option key={s}>{s}</option>)}</select></label>
        <label>外形<select value={shape} onChange={e=>setShape(e.target.value)}>{Object.entries(shapes).map(([id,s])=><option key={id} value={id}>{s}</option>)}</select></label>
      </div>
      <label>安装到<select name="parent" defaultValue={node?.parent??(node?'':nodes[0].id)}>
        <option value="">独立零件</option>
        {nodes.filter(n=>!descendants.has(n.id)).map(n=><option key={n.id} value={n.id}>{n.name}</option>)}
      </select></label>
      {[
        ['size',shape==='box'?'外形尺寸 · 毫米':'直径与高度 · 毫米',[20,10,20],.1,5000],
        ['position','中心坐标 · 毫米',[0,5,0],-10000,10000],
        ['rotation','绕轴旋转 · 度',[0,0,0],-360,360]
      ].map(([key,label,defaults,min,max])=><fieldset key={key}>
        <legend>{label}</legend><div className="mech-fields">
          {['X','Y','Z'].map((axis,i)=>{
            const circular=key==='size'&&shape!=='box'
            if(circular && (i===2 || (i===1 && shape==='sphere')))return null
            return <label key={axis}>{circular?(i===0?'直径':'高度'):axis}
              <input type="number" step="any" name={key+i} required min={min} max={max} defaultValue={node?.[key][i]??defaults[i]}/>
            </label>
          })}
        </div>
      </fieldset>)}
      <p>{node?'尺寸和方位仅用于当前结构布局与导出。':'新零件会加入当前方案的物料清单，价格待核实。'} Y 轴朝上。</p>
      {error && <p role="alert">{error}</p>}
      <button className="mech-submit" type="submit">{node?'保存修改':'添加到装配'}</button>
    </form>
  </Panel>
}

export function CadPanel({nodes,title,close,complete}) {
  const [format,setFormat]=useState('step')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [result,setResult]=useState(null)
  const controller=useRef(null)
  useEffect(()=>()=>controller.current?.abort(),[])
  useEffect(()=>()=>{if(result)URL.revokeObjectURL(result)},[result])
  const label=nodes.length===1?nodes[0].name:title+'-'+nodes.length+'件'
  async function build(){
    if(busy)return
    const task=new AbortController()
    controller.current=task
    setError('')
    setBusy(true)
    try {
      const blob=await makeDownload(nodes,format,task.signal)
      if(task.signal.aborted)return
      setResult(URL.createObjectURL(blob))
      complete(nodes.map(n=>n.id))
    }catch(e){if(!task.signal.aborted)setError(e.message||'文件生成失败。')}
    finally{if(!task.signal.aborted)setBusy(false)}
  }
  return <Panel title="生成简化 CAD" close={close}>
    <p>{label} · 使用装配坐标，不含爆炸位移</p>
    <div className="cad-items">{nodes.map(n=><div key={n.id}><strong>{n.name}</strong><span>{n.size.join(' × ')} mm</span></div>)}</div>
    <label>导出格式<select disabled={busy} value={format} onChange={e=>{setFormat(e.target.value);setResult(null);setError('')}}>
      <option value="step">STEP · 实体模型（毫米）</option>
      <option value="stl">STL · 三角网格（毫米）</option>
      <option value="glb">GLB · 三维预览（米）</option>
    </select></label>
    <p>本机按当前几何体和尺寸生成，不消耗 AI 额度。估算包络不含真实孔位和装配公差，不能直接用于加工。</p>
    {error && <p role="alert">{error}</p>}
    {result?<a className="mech-submit" href={result} download={label+'-结构示意.'+format}><DownloadSimple size={17}/>下载 {format.toUpperCase()}</a>
      :<button className="mech-submit" disabled={busy} onClick={build}>{busy?'正在生成…':'生成 '+format.toUpperCase()}</button>}
  </Panel>
}
