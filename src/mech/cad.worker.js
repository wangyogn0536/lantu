import init from 'replicad-opencascadejs'
import wasm from 'replicad-opencascadejs/wasm?url'
import {setOC} from 'replicad'
import {exportSolid} from './solid.js'

self.onmessage=async({data:{nodes,format}})=>{
  try {
    setOC(await init({locateFile:()=>wasm,print:()=>{},printErr:()=>{}}))
    const blob=exportSolid(nodes,format)
    if (!blob?.size) throw new Error()
    self.postMessage({blob})
  } catch {
    self.postMessage({error:'无法生成几何文件，请检查零件尺寸或减少选中项后重试。'})
  }
}
