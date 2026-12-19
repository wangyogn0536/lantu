import React, {useRef,useState} from 'react'
import {
  ArrowsInSimple,ArrowsOutSimple,CircleNotch,Cube,CubeTransparent,
  DownloadSimple,Minus,Plus,Stack
} from '@phosphor-icons/react'
import {CoverStatus,useProjectImage} from './OverviewImage.jsx'
import Assembly from './mech/Assembly.jsx'
import {coverURL} from './plan.js'
import './structure.css'

const views=[
  {id:'cover',name:'整机透视',icon:Cube,description:'与概览使用同一张原图。'},
  {id:'exploded',name:'爆炸图',icon:Stack,description:'沿装配方向拆开主要模块，查看各部件的相对位置。'},
  {id:'cutaway',name:'内部透视',icon:CubeTransparent,description:'局部透视外壳，结合当前方案推测内部布局。'}
]

function Drawing({src,original,title,view}) {
  const full=useRef(null)
  const start=useRef(null)
  const [scale,setScale]=useState(1)
  const [offset,setOffset]=useState({x:0,y:0})
  const [compare,setCompare]=useState(false)
  const label=compare?'概览原图':view.name
  const image=compare?original:src
  function zoom(next) {
    setScale(next)
    setOffset({x:0,y:0})
  }
  function begin(e) {
    if (scale===1) return
    e.currentTarget.setPointerCapture(e.pointerId)
    start.current={x:e.clientX-offset.x,y:e.clientY-offset.y}
  }
  function pan(e) {
    const frame=e.currentTarget
    if (!start.current || !frame.hasPointerCapture(e.pointerId)) return
    const img=frame.firstElementChild
    const fit=Math.min(frame.clientWidth/img.naturalWidth,frame.clientHeight/img.naturalHeight)
    const clamp=(distance,size,available)=>{
      const max=Math.max(0,(size*fit*scale-available)/2)
      return Math.max(-max,Math.min(max,distance))
    }
    setOffset({
      x:clamp(e.clientX-start.current.x,img.naturalWidth,frame.clientWidth),
      y:clamp(e.clientY-start.current.y,img.naturalHeight,frame.clientHeight)
    })
  }
  function render(large) {
    return <>
      <div className={'structure-canvas'+(scale>1?' enlarged':'')} onPointerDown={begin} onPointerMove={pan}
        onDoubleClick={()=>zoom(scale===1?2:1)}>
        <img src={image} alt={title+' · '+label} draggable={false}
          style={{transform:'translate('+offset.x+'px,'+offset.y+'px) scale('+scale+')'}}/>
      </div>
      <div className="drawing-tools">
        <button title="缩小" aria-label="缩小结构图" disabled={scale<=1} onClick={()=>zoom(scale-.5)}><Minus size={16}/></button>
        <button title="恢复原始大小" aria-label="重置缩放" onClick={()=>zoom(1)}>{Math.round(scale*100)}%</button>
        <button title="放大" aria-label="放大结构图" disabled={scale>=4} onClick={()=>zoom(scale+.5)}><Plus size={16}/></button>
        {view.id!=='cover' && <button className="compare-image" aria-pressed={compare}
          onClick={()=>{zoom(1);setCompare(!compare)}}>{compare?'返回'+view.name:'对照原图'}</button>}
        <a title={'下载'+label} aria-label={'下载'+label} download={'蓝图-'+title.slice(0,46)+'-'+label+'.jpg'}
          href={image}><DownloadSimple size={18}/></a>
        <button title={large?'退出大图':'查看大图'} aria-label={large?'退出大图':'查看大图'}
          onClick={()=>{zoom(1);large?full.current.close():full.current.showModal()}}>
          {large?<ArrowsInSimple size={18}/>:<ArrowsOutSimple size={18}/>}
        </button>
      </div>
    </>
  }
  return <>
    {render(false)}
    <dialog className="structure-full" ref={full} aria-label={label+'大图'} onClose={()=>zoom(1)}>
      {render(true)}
    </dialog>
  </>
}

function DerivedDrawing({project,accountId,view,cover}) {
  const url=coverURL(cover.id,view.id,cover.source)
  const {status,error,src,retry}=useProjectImage(project,accountId,url)
  if (src) return <Drawing src={src} original={cover.src} title={project.plan.title} view={view}/>
  const busy=status==='checking'||status==='pending'
  return <div className="structure-empty">
    <img src={cover.src} alt="用于生成结构图的概览原图"/>
    <strong>{busy && <CircleNotch size={18}/>}
      {busy?(status==='checking'?'读取':'正在生成')+view.name:'基于概览原图生成'+view.name}
    </strong>
    <p role="status">{error || (status==='pending'?'可先查看其他页面，完成后会自动保存。':view.description)}</p>
    {!busy && <button className="draw-action" onClick={retry}>
      {status==='unavailable'?'重新加载':(status==='failed'?'重试生成':'生成')+view.name}
    </button>}
    {!busy && status!=='unavailable' && <small>本次生成 1 张图，按张计费。</small>}
  </div>
}

export default function StructureViewer(props) {
  return <Assembly {...props}><ReferenceImages {...props}/></Assembly>
}

function ReferenceImages({project,accountId,cover,appearance}) {
  const [selected,setSelected]=useState(views[0])
  const ready=cover.status==='ready' && !!cover.source && !cover.stale
  const view=ready?selected:views[0]
  return <section className="structure-viewer" aria-label="结构视图">
    <nav aria-label="切换结构视图">
      {views.map(item=><button key={item.id} aria-pressed={view.id===item.id}
        disabled={item.id!=='cover' && !ready} onClick={()=>setSelected(item)}
        title={item.id!=='cover' && !ready?'请先生成当前方案的概览图':item.description}>
        <item.icon size={16} weight={item===view?'duotone':'regular'}/>{item.name}
      </button>)}
    </nav>
    {view.id!=='cover'
      ? <DerivedDrawing key={view.id} view={view} project={project} accountId={accountId} cover={cover}/>
      : cover.src
        ? <Drawing key={cover.src} src={cover.src} title={project.plan.title} view={view}/>
        : <div className="model-space structure-fallback">
            {appearance.reference ? <img src={'/blueprint/'+appearance.reference+'.png'} alt="同类外观参考"/>
              : <span className="model-label">生成概览图后，可基于原图生成拆解和内部透视示意。</span>}
          </div>}
    <div className="structure-note">
      {ready ? <span>{view.id==='cover'?view.description:'AI 参考示意 · 非实测投影，内部结构及装配关系待核实。'}</span>
        : cover.status==='ready' ? '请刷新页面重新加载概览原图。' : <CoverStatus cover={cover}/>}
    </div>
  </section>
}
