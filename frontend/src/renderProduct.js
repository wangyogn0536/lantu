import {
  Scene,Group,Mesh,OrthographicCamera,Box3,Vector3,WebGLRenderer,AmbientLight,DirectionalLight,PointLight,
  CylinderGeometry,SphereGeometry,TorusGeometry,PlaneGeometry,CanvasTexture,SRGBColorSpace,
  MeshStandardMaterial,MeshBasicMaterial,MeshLambertMaterial,GridHelper,MathUtils,PCFSoftShadowMap
} from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'

function faceTexture(kind,label) {
  const face=document.createElement('canvas')
  face.width=512
  face.height=256
  const ctx=face.getContext('2d')
  if (kind==='grille') {
    ctx.fillStyle='#182026'
    for(let x=12;x<512;x+=22) for(let y=14;y<256;y+=22) {
      ctx.beginPath()
      ctx.arc(x,y,7,0,Math.PI*2)
      ctx.fill()
    }
  } else {
    const gradient=ctx.createLinearGradient(10,0,130,270)
    gradient.addColorStop(0,'#2e3b47')
    gradient.addColorStop(1,'#0d131f')
    ctx.fillStyle=gradient
    ctx.fillRect(0,0,512,256)
    ctx.font='500 93px sans-serif'
    ctx.textAlign='center'
    ctx.textBaseline='middle'
    ctx.fillStyle='#c3f3ff'
    ctx.fillText(label,256,134,464)
  }
  const texture=new CanvasTexture(face)
  texture.colorSpace=SRGBColorSpace
  return texture
}

function shapeMesh([kind,position,[w,h,d],color,rotation=[0,0,0],label=''],flat) {
  let geometry
  const segments=flat?16:56
  switch(kind) {
    case 'sphere': geometry=new SphereGeometry(.5,segments,segments/2).scale(w,h,d); break
    case 'cone':
    case 'cylinder': geometry=new CylinderGeometry(kind==='cone' ? .28 : .5,.5,h,segments).scale(w,1,d);break
    case 'ring': geometry=new TorusGeometry(.43,.07,flat?6:16,segments).scale(w,h,d/.14);break
    default: geometry=new RoundedBoxGeometry(w,h,d,flat?1:4,Math.min(w,h,d)*.16)
  }
  const material=flat ? new MeshLambertMaterial({color}) :
    new MeshStandardMaterial({color,roughness:kind==='screen' ? .21 : .51,metalness:.08,
      emissive:kind==='light'?color:0,emissiveIntensity:.85})
  const mesh=new Mesh(geometry,material)
  mesh.castShadow=mesh.receiveShadow=true
  mesh.position.set(...position)
  mesh.rotation.set(...rotation.map(MathUtils.degToRad))
  if (!flat && ((kind==='screen' && label) || kind==='grille')) {
    const map=faceTexture(kind,label)
    const face=new Mesh(new PlaneGeometry(w*.93,h*.9),new MeshBasicMaterial({
      map,transparent:kind==='grille',polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1
    }))
    face.position.z=d*.51+Math.min(w,h)*.003
    mesh.add(face)
  }
  return mesh
}

// Contact shadow is projected beneath each component, blurred by distance from
// the surface. This keeps low-profile devices and tall assemblies grounded.
function contactShadow(product) {
  const bitmap=document.createElement('canvas')
  bitmap.width=bitmap.height=512
  const ctx=bitmap.getContext('2d')
  product.updateMatrixWorld(true)
  ctx.fillStyle='#211e1b'
  for(const mesh of product.children) {
    const {min,max}=new Box3().setFromObject(mesh)
    if(min.y>.22) continue
    const y=Math.max(0,min.y)
    for(const [blur,alpha,shift] of [[20,.32,-19],[5,.5,0]]){
      ctx.filter='blur('+(blur+y*28)+'px)'
      ctx.globalAlpha=alpha/(1+y*20)
      ctx.beginPath()
      const width=(max.x-min.x)*192, depth=(max.z-min.z)*192
      const round=mesh.geometry.type==='CylinderGeometry'||mesh.geometry.type==='SphereGeometry'
      ctx.roundRect(256+min.x*192+shift,256+min.z*192+shift/2,width,depth,round?Math.min(width,depth)/2:10)
      ctx.fill()
    }
  }
  const plane=new Mesh(new PlaneGeometry(512/192,512/192),
    new MeshBasicMaterial({map:new CanvasTexture(bitmap),transparent:true,depthWrite:false}))
  plane.rotation.x=-Math.PI/2
  plane.position.y=-.002
  return plane
}

// One static frame unless the user rotates the model or changes the viewport.
export async function mountProduct(container,objects,mechanical,signal) {
  const canvas=document.createElement('canvas')
  const context=canvas.getContext('webgl2',{alpha:true,antialias:true})
  let renderer
  if (context) {
    renderer=new WebGLRenderer({canvas,context,alpha:true,antialias:true})
    renderer.setPixelRatio(Math.min(2,Math.max(1.5,window.devicePixelRatio)))
    renderer.shadowMap.enabled=true
    renderer.shadowMap.type=PCFSoftShadowMap
  } else {
    const {SVGRenderer}=await import('three/addons/renderers/SVGRenderer.js')
    if(signal.aborted) return
    renderer=new SVGRenderer()
    renderer.setPrecision(2)
    renderer.setClearColor(0xe1e1e0)
  }
  const scene=new Scene()
  const product=new Group()
  for(const row of objects) product.add(shapeMesh(row,!context))
  const bounds=new Box3().setFromObject(product)
  const center=bounds.getCenter(new Vector3())
  const size=bounds.getSize(new Vector3())
  const scale=1/Math.max(size.x,size.y,size.z)
  product.scale.setScalar(scale)
  product.position.set(-center.x,-bounds.min.y,-center.z).multiplyScalar(scale)
  size.multiplyScalar(scale)
  scene.add(product)
  if (context) {
    scene.add(contactShadow(product))
    // Keep the lighting budget constant even if the design has an array of LEDs.
    const lamp=objects.find(([kind])=>kind==='light')
    if(lamp) {
      const light=new PointLight(lamp[3],.35,1.45,1.3)
      light.position.set(...lamp[1]).multiplyScalar(scale).add(product.position)
      light.position.y-=lamp[2][1]*scale/2+.02
      scene.add(light)
    }
  }
  if (mechanical) scene.add(new GridHelper(12,120,0xb1b7bf,0xd8dbdf))
  const ambient=new AmbientLight(0xfffefe,context?1.35:.7)
  const key=new DirectionalLight(0xfff6ea,context?2.25:.45)
  key.position.set(2,4,3)
  key.castShadow=true
  key.shadow.mapSize.set(1024,1024)
  Object.assign(key.shadow.camera,{left:-1.5,right:1.5,bottom:-1.5,top:1.5,near:.2,far:10})
  key.shadow.normalBias=.002
  key.shadow.bias=-.0003
  const rim=new DirectionalLight(0xe0ebff,context?1.1:.22)
  rim.position.set(-2,3,-4)
  scene.add(ambient,key,rim)
  container.replaceChildren(renderer.domElement)
  const camera=new OrthographicCamera(-1,1,1,-1,.1,32)
  const start=mechanical ? -.68 : -.52
  const tilt=mechanical ? .43 : .24
  let angle=start, elevation=tilt
  function draw(){
    const {clientWidth:width,clientHeight:height}=container
    if (!width||!height||signal.aborted) return
    const ratio=width/height
    const wide=Math.abs(Math.cos(angle))*size.x+Math.abs(Math.sin(angle))*size.z
    const deep=Math.abs(Math.sin(angle))*size.x+Math.abs(Math.cos(angle))*size.z
    const tall=size.y*Math.cos(elevation)+deep*Math.sin(elevation)
    const span=Math.max(wide/ratio,tall)*(mechanical ? .85 : size.y>size.x*1.45 ? .63 : .73)
    Object.assign(camera,{left:-ratio*span,right:ratio*span,top:span,bottom:-span})
    const target=size.y/2
    camera.position.set(Math.sin(angle)*6,target+Math.tan(elevation)*6,Math.cos(angle)*6)
    camera.lookAt(0,target,0)
    camera.updateProjectionMatrix()
    renderer.render(scene,camera)
  }
  function resize() {
    renderer.setSize(container.clientWidth,container.clientHeight)
    draw()
  }
  const observer=new ResizeObserver(resize)
  signal.addEventListener('abort',()=>{
    observer.disconnect()
    scene.traverse(obj=>{
      obj.geometry?.dispose()
      obj.material?.map?.dispose()
      obj.material?.dispose()
    })
    key.shadow.dispose()
    renderer.dispose?.()
    renderer.forceContextLoss?.()
    renderer.domElement.remove()
  },{once:true})
  resize()
  observer.observe(container)
  return {
    turn(dx,dy=0){
      angle-=dx
      elevation=MathUtils.clamp(elevation+dy,.04,1.33)
      draw()
    },
    reset(){angle=start;elevation=tilt;draw()}
  }
}
