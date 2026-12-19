import {makeBox,makeCylinder,makeSphere,makeCompound,exportSTEP} from 'replicad'
import {validGeometry} from '../../../shared/mech/model.js'

// Build independent solids from the same primitives and transforms used in the viewport.
// The estimate is an envelope, not a vendor part including holes and manufacturing fits.
export function buildSolid(node) {
  if(!validGeometry(node))throw new Error('零件几何参数无效。')
  const [x,y,z]=node.size
  const cylinder=(r,h)=>makeCylinder(r,h,[0,-h/2,0],[0,1,0])
  let solid
  if(node.shape==='sphere')solid=makeSphere(x/2)
  else if(node.shape==='tube')solid=cylinder(x/2,y).cut(cylinder(x*.34,y+2))
  else if(node.shape==='cylinder')solid=cylinder(x/2,y)
  else solid=makeBox([-x/2,-y/2,-z/2],[x/2,y/2,z/2])
  // THREE.Euler XYZ applies Z, then Y, then X to a column vector.
  for(const axis of [2,1,0]){
    if(node.rotation[axis])solid=solid.rotate(node.rotation[axis],[0,0,0],[0,1,2].map(i=>i===axis?1:0))
  }
  return solid.translate(node.position)
}

export function exportSolid(nodes,format) {
  if (!nodes.length || nodes.length>160) throw new Error('请选择零件。')
  const entries=nodes.map((node,i)=>({shape:buildSolid(node),name:'Part-'+(i+1)+'-'+node.name,color:node.color}))
  if (format==='step') return exportSTEP(entries,{unit:'MM',modelUnit:'MM'})
  if (format==='stl') return makeCompound(entries.map(e=>e.shape)).blobSTL({binary:true})
  throw new Error('未知文件类型')
}
