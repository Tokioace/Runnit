import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
import {resolve} from 'node:path'

// Compile an isolated entry with a same-origin service. No .env file or
// production Supabase client is needed by the personal web experiment.
export default defineConfig({
  envDir:false, envPrefix:'STREET_PREVIEW_',
  plugins:[react(),{
    name:'street-only',enforce:'pre',
    resolveId(id,importer){
      if(importer?.endsWith('/src/main.tsx') && id==='./App') return resolve('src/street/Street.tsx')
      if(/\/supabaseClient(?:\.ts)?$/.test(id)) return resolve('src/street/localClient.ts')
    },
    generateBundle(_,bundle){
      for(const chunk of Object.values(bundle)) if(chunk.type==='chunk' &&
        Object.keys(chunk.modules).some(m=>m.endsWith('/lib/supabaseClient.ts'))) throw Error('Unexpected cloud client')
    }
  }],
  resolve:{alias:{'@':resolve('src')}},
  build:{outDir:'.street-build'}
})
