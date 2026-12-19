import * as T from 'three'
import {groups} from '../../../shared/mech/model.js'

export function geometryOf(node) {
  const [x,y,z]=node.size
  if(node.shape==='cylinder') return new T.CylinderGeometry(x/2,x/2,y,32)
  if(node.shape==='sphere') return new T.SphereGeometry(x/2,32,20)
  if(node.shape==='tube') {
    const ring=new T.Shape(),hole=new T.Path()
    ring.absarc(0,0,x/2,0,Math.PI*2,false)
    hole.absarc(0,0,x*.34,0,Math.PI*2,true)
    ring.holes.push(hole)
    return new T.ExtrudeGeometry(ring,{depth:y,bevelEnabled:false,curveSegments:20}).translate(0,0,-y/2).rotateX(-Math.PI/2)
  }
  return new T.BoxGeometry(x,y,z)
}

export function partMesh(node) {
  const geometry=geometryOf(node)
  const material=new T.MeshStandardMaterial({color:groups[node.category],roughness:.66})
  const mesh=new T.Mesh(geometry,material)
  mesh.name=node.name
  mesh.position.fromArray(node.position)
  mesh.rotation.set(...node.rotation.map(T.MathUtils.degToRad))
  mesh.userData.partId=node.id
  return mesh
}

export function disposeParts(root) {
  root.traverse(o=>{o.geometry?.dispose();o.material?.dispose()})
}

export async function exportGLB(nodes) {
  const {GLTFExporter}=await import('three/addons/exporters/GLTFExporter.js')
  const group=new T.Group()
  for (const node of nodes)group.add(partMesh(node))
  group.scale.setScalar(.001) // glTF uses metres.
  group.updateMatrixWorld(true)
  try {
    const buffer=await new GLTFExporter().parseAsync(group,{binary:true})
    return new Blob([buffer],{type:'model/gltf-binary'})
  } finally {disposeParts(group)}
}
