import React, {useEffect,useRef,useState} from 'react'
import {ArrowClockwise,CaretLeft,CaretRight,CircleNotch,DownloadSimple,Image,MagnifyingGlassMinus,MagnifyingGlassPlus,X} from '@phosphor-icons/react'
import DesignPreview from './DesignPreview.jsx'
import {coverRevision,coverURL,currentCoverId,requestCover} from './plan.js'
import {apiURL} from './api.js'
import './previewImages.css'

// Mounted for the lifetime of the project, not the currently selected tab.
// Reads and polling never start a paid render.
export function useProjectImage(project,accountId,url,coverError) {
  const [image,setImage]=useState(null)
  const [revision,setRevision]=useState(0)
  const cover=image && image.url===url && image.owner===accountId ? image : {status:'checking'}
  const inFlight=useRef(null)
  useEffect(()=>{
    if (!url) {setImage(null);return}
    const controller=new AbortController()
    const {signal}=controller
    const setCover=next=>setImage({...next,url,owner:accountId})
    let timer,src
    async function check() {
      try {
        const response=await fetch(apiURL(url),{credentials:'include',signal,cache:'no-store'})
        if (response.ok && response.headers.get('content-type')==='image/jpeg') {
          const blob=await response.blob()
          if (signal.aborted) return
          src=URL.createObjectURL(blob)
          const image=new window.Image()
          image.src=src
          await image.decode()
          if (!signal.aborted) setCover({status:'ready',src,source:response.headers.get('X-Blueprint-Source')})
          return
        }
        const data=await response.json()
        if (signal.aborted) return
        if (!response.ok) {
          setCover({status:'unavailable',error:response.status===401?'登录已失效，请重新登录。':data.error || '暂时无法读取图片。'})
        } else if (data.status==='pending') {
          setCover({status:'pending'})
          timer=setTimeout(check,2000)
        } else if (data.error || coverError) {
          setCover({status:'failed',error:data.error || coverError})
        } else {
          setCover({status:'idle'})
        }
      } catch {
        if (!signal.aborted) setCover({status:'unavailable',error:'暂时无法读取图片。'})
      }
    }
    check()
    return ()=>{
      inFlight.current=null
      controller.abort()
      clearTimeout(timer)
      if (src) URL.revokeObjectURL(src)
    }
  },[url,coverError,revision,accountId])

  async function retry() {
    if (!url || inFlight.current || ['pending','checking','ready'].includes(cover.status)) return
    if (cover.status==='unavailable') {
      setImage({url,owner:accountId,status:'checking'})
      setRevision(n=>n+1)
      return
    }
    setImage({url,owner:accountId,status:'pending'})
    const token={}
    inFlight.current=token
    try {
      await requestCover(project,accountId,url)
      if (inFlight.current===token) setRevision(n=>n+1)
    } catch(e) {
      if (inFlight.current===token) setImage({url,owner:accountId,status:'failed',error:e.message})
    } finally {
      if (inFlight.current===token) inFlight.current=null
    }
  }
  return {...cover,retry}
}

export function useCover(project,accountId) {
  const revision=project?coverRevision(project):0
  const root=project?.id
  const id=project?currentCoverId(project):null
  const [submission,setSubmission]=useState(null)
  const [history,setHistory]=useState(null)
  const job=submission && submission.id===id && submission.owner===accountId?submission:null
  const current=useProjectImage(project,accountId,id && !job?.busy?coverURL(id):null,
    job?.error || (!revision?project?.coverError:null))
  useEffect(()=>{
    if (!root || !revision) {setHistory(null);return}
    const controller=new AbortController()
    fetch(apiURL(coverURL(root)+'&versions=1'),{credentials:'include',signal:controller.signal,cache:'no-store'})
      .then(r=>r.ok?r.json():null)
      .then(data=>{
        if (!controller.signal.aborted && Array.isArray(data?.versions)) {
          setHistory({root,owner:accountId,versions:data.versions})
        }
      }).catch(()=>{ /* The current picture remains usable without the version list. */ })
    return ()=>controller.abort()
  },[root,accountId,revision,current.status==='ready'])

  // Called from the explicit confirmation click only, after saving the proposal.
  // Never re-issue the POST from an effect, even if the page is reopened.
  async function launch(next) {
    const token={id:currentCoverId(next),owner:accountId,busy:true}
    setSubmission(token)
    try {
      await requestCover(next,accountId)
      setSubmission(item=>item===token?null:item)
    } catch(e) {
      setSubmission(item=>item===token?{...token,busy:false,error:e.message}:item)
    }
  }
  const versions=history && history.root===root && history.owner===accountId
    ? history.versions.filter(v=>v.revision<revision):[]
  const ref=project?.imageEdit?.base
  const prior=versions.at(-1)
  const previousId=ref?.id || prior?.id || root
  const stale=revision>0 && !current.src
  const old=useProjectImage(project,accountId,stale?coverURL(previousId):null)
  if (revision && (old.src || ref) && !versions.some(v=>v.id===previousId)) {
    versions.push({id:previousId,revision:previousId===root?0:revision-1})
  }
  if (current.src) versions.push({id,revision})
  const base=current.src?{id,source:current.source,version:revision+1}:
    stale && old.src?{id:previousId,source:old.source,version:(versions.find(v=>v.id===previousId)?.revision??0)+1}:null
  return {...current,status:job?.busy?'pending':current.status,id,stale,base,versions,launch,
    src:current.src || (stale?old.src || (ref && coverURL(previousId)):null)}
}

export function CoverStatus({cover}) {
  const {status,error,retry,stale}=cover
  if (status==='pending' || status==='checking') return <span className="cover-pending">
    <CircleNotch size={15}/>{status==='checking'?'读取概览图…':stale?'正在生成新版本，仍可查看原图…':'正在生成效果图'}
  </span>
  return <>
    <span>{error || (stale?'方案已修改，请先更新概览图。':'当前显示参考预览')}</span>
    <button type="button" onClick={retry}>
      {status==='idle'?<Image size={15}/>:<ArrowClockwise size={15}/>}
      {status==='idle'?(stale?'更新概览图':'生成效果图'):status==='failed'?'重试生图':'重新加载'}
    </button>
  </>
}

function Lightbox({title,appearance,src,caption,filename,index,total,move,close}) {
  const dialog=useRef(null)
  const [zoom,setZoom]=useState(false)
  useEffect(()=>{dialog.current.showModal()},[])
  useEffect(()=>{setZoom(false)},[src])
  function step(delta) { if (index+delta>=0 && index+delta<total) move(index+delta) }
  return <dialog ref={dialog} className="preview-lightbox" aria-label="预览图大图" onClose={close}
    onClick={event=>{if(event.target===dialog.current) dialog.current.close()}}
    onKeyDown={event=>{
      if (event.key==='ArrowLeft') step(-1)
      if (event.key==='ArrowRight') step(1)
    }}>
    <div className="preview-fullbar">
      <strong>{title}</strong>
      <span>{caption}</span>
      <button type="button" aria-label={zoom?'适应窗口':'进一步放大'} onClick={()=>setZoom(!zoom)}>
        {zoom?<MagnifyingGlassMinus size={20}/>:<MagnifyingGlassPlus size={20}/>}
      </button>
      {src && <a href={src} download={filename} aria-label="下载当前图片"><DownloadSimple size={20}/></a>}
      <button type="button" aria-label="关闭大图" onClick={()=>dialog.current.close()}><X size={21}/></button>
    </div>
    <div className={'preview-fullbody'+(zoom?' enlarged':'')} key={src}>
      <button type="button" aria-label={zoom?'缩小图片':'放大图片细节'} onClick={()=>setZoom(!zoom)}>
        <DesignPreview appearance={appearance} title={title} cover={src}/>
      </button>
    </div>
    {total>1 && <div className="preview-switch">
      <button aria-label="上一版" disabled={index<=0} onClick={()=>step(-1)}><CaretLeft size={18}/></button>
      <span>{index+1} / {total}</span>
      <button aria-label="下一版" disabled={index>=total-1} onClick={()=>step(1)}><CaretRight size={18}/></button>
    </div>}
  </dialog>
}

export function OverviewImage({project,appearance,cover}) {
  const {status,versions}=cover
  const [selected,setSelected]=useState(null)
  const [open,setOpen]=useState(false)
  const strip=useRef(null)
  const title=project.plan.title
  const active=versions.find(v=>v.id===selected) || versions.at(-1)
  const index=versions.indexOf(active)
  useEffect(()=>{
    const row=strip.current
    const button=row?.children[index]
    if (!button) return
    const frame=row.getBoundingClientRect(),item=button.getBoundingClientRect()
    if (item.left<frame.left) row.scrollLeft+=item.left-frame.left
    else if (item.right>frame.right) row.scrollLeft+=item.right-frame.right
  },[index])
  const src=active && active.id!==cover.base?.id?coverURL(active.id):cover.src
  const caption=active?(active.revision===0?'初版':'第 '+(active.revision+1)+' 版'):appearance.source
  const filename='蓝图-'+title.slice(0,50)+'-'+caption+'.jpg'
  const move=i=>setSelected(versions[i].id)
  return <figure className="overview-picture">
    <DesignPreview appearance={appearance} title={title} cover={src} onExpand={()=>setOpen(true)}/>
    {versions.length>1 && <div className="preview-versions" ref={strip} role="group" aria-label="预览图版本">
      {versions.map((v,i)=><button key={v.id} type="button" aria-pressed={v.id===active.id}
        onClick={()=>move(i)} title={'查看第 '+(v.revision+1)+' 版'}>
        <img loading="lazy" alt="" src={v.id===cover.base?.id?cover.src:coverURL(v.id)}/>
        <span>{v.revision===0?'初版':'第 '+(v.revision+1)+' 版'}{v.id===cover.id?' · 最新':''}</span>
      </button>)}
    </div>}
    <figcaption aria-live="polite">
      {status==='ready' ? <span>{caption} · AI 效果图</span> : <CoverStatus cover={cover}/>}
      {src && <a href={src} download={filename}><DownloadSimple size={15}/>下载效果图</a>}
    </figcaption>
    {open && <Lightbox {...{title,appearance,src,caption,filename,index,move}} total={versions.length} close={()=>setOpen(false)}/>}
  </figure>
}
