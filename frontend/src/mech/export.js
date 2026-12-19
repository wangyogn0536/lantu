import {groups} from '../../../shared/mech/model.js'

export async function makeDownload(nodes,format,signal) {
  if(format==='glb')return (await import('./geometry.js')).exportGLB(nodes)
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./cad.worker.js',import.meta.url),{type:'module'})
    const stop=()=>{worker.terminate();reject(new Error('已停止'))}
    signal.addEventListener('abort',stop,{once:true})
    function finish(){
      signal.removeEventListener('abort',stop)
      worker.terminate()
    }
    worker.onmessage=({data})=>{
      finish()
      if(data.blob)resolve(data.blob)
      else reject(new Error(data.error))
    }
    worker.onerror=()=>{finish();reject(new Error('本地 CAD 组件加载失败，请刷新后再试。'))}
    worker.postMessage({nodes:nodes.map(n=>({...n,color:groups[n.category]})),format})
  })
}
