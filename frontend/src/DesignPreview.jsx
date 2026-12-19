import React, {useEffect,useRef,useState} from 'react'
import {ArrowCounterClockwise,ArrowLeft,ArrowRight,ArrowsOutSimple,Cube} from '@phosphor-icons/react'

function Product({appearance,mechanical,title}){
  const surface=useRef(null)
  const view=useRef(null)
  const [state,setState]=useState('loading')
  useEffect(()=>{
    const controller=new AbortController()
    const {signal}=controller
    import('./renderProduct.js')
      .then(module=>signal.aborted ? null : module.mountProduct(surface.current,appearance.objects,mechanical,signal))
      .then(renderer=>{
        if(signal.aborted) return
        view.current=renderer
        setState('ready')
      }).catch(()=>{
        if(!signal.aborted) setState('failed')
      })
    return ()=>{controller.abort();view.current=null}
  },[appearance,mechanical])
  return <div className={'product-view'+(mechanical?' mechanical':'')}>
    <div ref={surface} className="product-surface" role="img" aria-label={title+' · '+appearance.source}
      onPointerDown={e=>{if(mechanical)e.currentTarget.setPointerCapture(e.pointerId)}}
      onPointerMove={e=>{
        if(mechanical && e.currentTarget.hasPointerCapture(e.pointerId)) view.current?.turn(e.movementX/120,e.movementY/160)
      }}/>
    {state!=='ready' && <div role="status" className="product-status">
      <Cube size={25}/>{state==='loading'?'正在绘制外观…':'暂时无法渲染，请查看结构说明'}
    </div>}
    {mechanical && state==='ready' && <div className="view-controls">
      <button title="向左旋转" aria-label="向左旋转" onClick={()=>view.current.turn(-.52)}><ArrowLeft/></button>
      <button title="恢复视角" aria-label="恢复视角" onClick={()=>view.current.reset()}><ArrowCounterClockwise/></button>
      <button title="向右旋转" aria-label="向右旋转" onClick={()=>view.current.turn(.52)}><ArrowRight/></button>
    </div>}
  </div>
}

export default function DesignPreview({appearance,title,mechanical=false,onExpand,cover}){
  if (mechanical) return <Product appearance={appearance} title={title} mechanical/>
  const content=cover ? <img src={cover} alt={title+' · AI 产品效果图'}/>
    : appearance.reference ? <img src={'/blueprint/'+appearance.reference+'.png'} alt={title+' · 同类外观参考'}/>
    : <Product appearance={appearance} title={title} mechanical={false}/>
  if (!onExpand) return content
  return <button type="button" className="design-preview" aria-label="放大预览图" title="放大预览图" onClick={onExpand}>
    {content}
    <span className="preview-expand"><ArrowsOutSimple size={17}/></span>
  </button>
}
