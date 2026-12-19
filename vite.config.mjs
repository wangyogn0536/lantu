import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { createApi } from './server/api.mjs'
import { createCovers } from './server/covers.mjs'
import { createProjects } from './server/projects.mjs'
import { lanNetwork } from './server/lan.mjs'
import { createTaobaoSearch } from './server/taobao.mjs'
import { createPartCatalog } from './server/partCatalog.mjs'

export default defineConfig(({isPreview, mode}) => {
  // Only share the built app. The Vite source tree and HMR stay on loopback.
  const lan = isPreview && mode === 'lan' ? lanNetwork() : null
  const searchTaobao=createTaobaoSearch(loadEnv(mode,process.cwd(),'TAOBAO_'))
  function install(server) {
    if (lan) server.middlewares.use(lan.guard)
    const covers=createCovers()
    const projects=createProjects()
    const catalog=createPartCatalog({search:searchTaobao || undefined})
    server.httpServer?.once('close',()=>covers.close())
    const api=createApi(undefined, undefined, lan?.host, undefined, covers, projects, searchTaobao, catalog)
    server.httpServer?.once('close',()=>api.close?.())
    server.middlewares.use(api)
  }

  return {
    define:{'import.meta.env.HAS_TAOBAO_SEARCH':JSON.stringify(Boolean(searchTaobao))},
    worker:{format:'es'},
    plugins: [react(), {
      name: 'local-hardware-plans',
      configureServer: install,
      configurePreviewServer: install
    }],
    // Discover the lazy preview chunks before the first form submission.
    optimizeDeps: {include:['three','three/addons/geometries/RoundedBoxGeometry.js','three/addons/renderers/SVGRenderer.js',
      'three/addons/controls/OrbitControls.js','three/addons/exporters/GLTFExporter.js','replicad','replicad-opencascadejs']},
    server: {
      host:'127.0.0.1', cors:false,
      // Keep Vite's default deny list and prevent it from serving the account database.
      fs:{deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/.blueprint-data/**']},
      watch:{ignored:['**/.blueprint-data/**']}
    },
    preview: {host:lan?.host ?? '127.0.0.1', cors:false}
  }
})
