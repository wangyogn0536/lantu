import {defineConfig,loadEnv} from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({mode})=>{
  const env=loadEnv(mode,process.cwd(),'')
  const apiTarget=env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:5174'
  const hasTaobaoSearch=env.VITE_HAS_TAOBAO_SEARCH === 'true'
  const proxy={
    '/api':{
      target:apiTarget,
      changeOrigin:false
    }
  }
  return {
    define:{'import.meta.env.HAS_TAOBAO_SEARCH':JSON.stringify(hasTaobaoSearch)},
    worker:{format:'es'},
    plugins:[react()],
    optimizeDeps:{include:['three','three/addons/geometries/RoundedBoxGeometry.js','three/addons/renderers/SVGRenderer.js',
      'three/addons/controls/OrbitControls.js','three/addons/exporters/GLTFExporter.js','replicad','replicad-opencascadejs']},
    server:{host:'127.0.0.1',port:5173,cors:false,proxy},
    preview:{host:'127.0.0.1',port:4173,cors:false,proxy}
  }
})
