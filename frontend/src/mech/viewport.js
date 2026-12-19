import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {partMesh,disposeParts} from './geometry.js'
import {explode,groups,round} from '../../../shared/mech/model.js'

export async function createViewport(element,events,signal) {
  const canvas=document.createElement('canvas')
  const context=canvas.getContext('webgl2',{alpha:true,antialias:true})
  let renderer
  if (context) {
    renderer=new T.WebGLRenderer({canvas,context,antialias:true,alpha:true})
    renderer.setPixelRatio(Math.min(devicePixelRatio,2))
  } else {
    const {SVGRenderer}=await import('three/addons/renderers/SVGRenderer.js')
    if (signal.aborted) return
    renderer=new SVGRenderer()
    renderer.setClearColor(0xf3f4f5)
    renderer.setPrecision(2)
  }
  if(signal.aborted){renderer.dispose?.();return}
  const scene=new T.Scene(),parts=new T.Group(),camera=new T.OrthographicCamera(-1,1,1,-1,0.01,100000)
  const sun=new T.DirectionalLight(0xffffff,2)
  sun.position.set(2,5,4)
  const grid=new T.GridHelper(40,40,0xabb7c3,0xd7dce1)
  grid.material.transparent=true
  grid.material.opacity=.65
  const axes=new T.AxesHelper(1)
  scene.add(parts,grid,axes,sun,new T.AmbientLight(0xffffff,1.8))
  const surface=renderer.domElement
  element.replaceChildren(surface)
  const controls=new OrbitControls(camera,surface)
  controls.minZoom=.08
  controls.maxZoom=25
  controls.screenSpacePanning=true
  controls.zoomToCursor=true
  const meshes=new Map(),ray=new T.Raycaster()
  let current,drag=null,pendingClick=null,span=1,lastFit=null
  const projected=new T.Vector3()
  function draw(){
    if(signal.aborted)return
    renderer.render(scene,camera)
    if(!current?.amount || !current.labels)return
    const width=element.clientWidth,height=element.clientHeight
    const points=[]
    for(const [index,node] of current.nodes.entries()){
      const mesh=meshes.get(node.id)
      if(!mesh?.visible)continue
      mesh.getWorldPosition(projected).project(camera)
      if(Math.abs(projected.x)>1 || Math.abs(projected.y)>1 || Math.abs(projected.z)>1)continue
      points.push({id:node.id,index,x:(projected.x+1)*width/2,y:(1-projected.y)*height/2})
    }
    events.project({points,width,height})
  }
  controls.addEventListener('change',draw)
  function resize(){
    const w=element.clientWidth,h=element.clientHeight
    if(!w||!h)return
    renderer.setSize(w,h)
    const unit=span/Math.min(w,h)
    Object.assign(camera,{left:-w*unit,right:w*unit,top:h*unit,bottom:-h*unit})
    camera.updateProjectionMatrix()
    draw()
  }
  function fit(reset=false) {
    const box=new T.Box3()
    for(const m of parts.children) if (m.visible)box.expandByObject(m)
    if(box.isEmpty())return
    const center=box.getCenter(new T.Vector3())
    const size=box.getSize(new T.Vector3())
    const direction=reset?new T.Vector3(.84,.62,1.4).normalize():camera.position.clone().sub(controls.target).normalize()
    span=Math.max(1,size.length()*.57)
    camera.zoom=1
    camera.position.copy(center).addScaledVector(direction,span*4)
    controls.target.copy(center)
    controls.update()
    grid.scale.setScalar(span*.13)
    grid.position.set(center.x,box.min.y-span*.025,center.z)
    axes.position.copy(box.min)
    axes.scale.setScalar(span*.43)
    resize()
  }
  function makeMesh(node) {
    const mesh=partMesh(node)
    const edges=new T.LineSegments(new T.EdgesGeometry(mesh.geometry,24),new T.LineBasicMaterial())
    mesh.add(edges)
    parts.add(mesh)
    meshes.set(node.id,mesh)
    return mesh
  }
  function update(state) {
    current=state
    const {nodes,selected,hidden,amount,solid,fitKey}=state
    const ids=new Set(nodes.map(n=>n.id))
    for (const [id,m] of meshes) if (!ids.has(id)) {
      parts.remove(m);disposeParts(m);meshes.delete(id)
    }
    for(const n of explode(nodes,amount)) {
      const signature=[n.shape,...n.size].join(':')
      let m=meshes.get(n.id)
      if(m && m.userData.signature!==signature){parts.remove(m);disposeParts(m);m=null}
      if(!m)m=makeMesh(n)
      m.userData.signature=signature
      m.visible=!hidden.includes(n.id)
      m.position.fromArray(n.position)
      m.rotation.set(...n.rotation.map(T.MathUtils.degToRad))
      const on=selected.includes(n.id)
      const color=groups[n.category]
      m.material.color.set(on?'#ff943e':color)
      m.material.transparent=!solid
      m.material.opacity=solid ? 1 : on ? .84 : .29
      m.material.depthWrite=solid
      m.renderOrder=on?2:0
      m.children[0].material.color.set(on?'#b8470b':color).multiplyScalar(.62)
      m.children[0].renderOrder=3
    }
    if(!amount){
      const box=new T.Box3()
      for(const mesh of parts.children)if(mesh.visible)box.expandByObject(mesh)
      const size=box.getSize(new T.Vector3()).toArray()
      events.measure(box.isEmpty()?'':size.map((v,i)=>'XYZ'[i]+' '+round(v)).join(' · '))
    }
    if(lastFit!==fitKey){lastFit=fitKey;fit(true)}
    else if(state.refit)fit()
    draw()
  }
  function cast(e) {
    const rect=surface.getBoundingClientRect()
    ray.setFromCamera({x:(e.clientX-rect.left)/rect.width*2-1,y:1-(e.clientY-rect.top)/rect.height*2},camera)
    return ray.ray
  }
  function down(e) {
    if(!current || e.button!==0 || !e.isPrimary)return
    cast(e)
    const hit=ray.intersectObjects(parts.children.filter(m=>m.visible),false)[0]
    if(!hit) {pendingClick=[e.clientX,e.clientY];return}
    const id=hit.object.userData.partId
    const multi=e.shiftKey||e.metaKey||e.ctrlKey||current.multi
    const together=current.selected.includes(id)
    if(multi||!together) events.select(id,multi)
    if(current.amount || multi || (e.pointerType==='touch'&&!together)) return
    e.stopImmediatePropagation()
    surface.setPointerCapture(e.pointerId)
    const plane=new T.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(new T.Vector3()),hit.point)
    const ids=together?current.selected.filter(k=>meshes.get(k)?.visible):[id]
    drag={pointer:e.pointerId,plane,start:hit.point,ids,origins:ids.map(k=>meshes.get(k).position.clone()),delta:new T.Vector3()}
  }
  function move(e) {
    if(!drag || drag.pointer!==e.pointerId)return
    const p=cast(e).intersectPlane(drag.plane,new T.Vector3())
    if(!p)return
    drag.delta.copy(p).sub(drag.start)
    drag.ids.forEach((k,i)=>meshes.get(k)?.position.copy(drag.origins[i]).add(drag.delta))
    draw()
  }
  function up(e) {
    if(pendingClick && Math.hypot(e.clientX-pendingClick[0],e.clientY-pendingClick[1])<4)events.select(null,false)
    pendingClick=null
    if(!drag || drag.pointer!==e.pointerId)return
    const {ids,delta}=drag
    drag=null
    if(surface.hasPointerCapture(e.pointerId))surface.releasePointerCapture(e.pointerId)
    if(e.type!=='pointercancel' && delta.length()>.01)events.move(ids,delta.toArray().map(round))
    else update(current)
  }
  surface.addEventListener('pointerdown',down,{capture:true,signal})
  surface.addEventListener('pointermove',move,{signal})
  surface.addEventListener('pointerup',up,{signal})
  surface.addEventListener('pointercancel',up,{signal})
  const observer=new ResizeObserver(resize)
  observer.observe(element)
  signal.addEventListener('abort',()=>{
    observer.disconnect()
    controls.dispose()
    disposeParts(scene)
    renderer.dispose?.()
    renderer.forceContextLoss?.()
    surface.remove()
  },{once:true})
  return {update,fit,zoom(factor){
    camera.zoom=T.MathUtils.clamp(camera.zoom*factor,controls.minZoom,controls.maxZoom)
    camera.updateProjectionMatrix()
    draw()
  }}
}
