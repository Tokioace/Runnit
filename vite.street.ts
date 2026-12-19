import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
import {cpSync} from 'node:fs'
import {relative,resolve} from 'node:path'
import {archivedRunnerAsset,assertRunnerBundle,runnerWorkerPlugins} from './scripts/bundle-import-report.mjs'

// Compile an isolated entry with a same-origin service. No .env file or
// production Supabase client is needed by the personal web experiment.
export default defineConfig({
  envDir:false, envPrefix:'STREET_PREVIEW_',
  worker:{plugins:runnerWorkerPlugins},
  plugins:[react(),{
    name:'street-only',enforce:'pre',
    transformIndexHtml(html) {
      return html.replace('/manifest.webmanifest','/street/app.webmanifest')
    },
    resolveId(id,importer){
      if(importer?.endsWith('/src/main.tsx') && id==='./App') return resolve('src/street/Street.tsx')
      if(/\/supabaseClient(?:\.ts)?$/.test(id)) return resolve('src/street/localClient.ts')
    },
    writeBundle(options){
      // Keep the old beta soundtrack out of the Street distribution.
      if(options.dir)cpSync(resolve('public'),options.dir,{dereference:true,recursive:true,
        filter:path=>path!==resolve('public/system-rock.mp3')&&!archivedRunnerAsset(relative(resolve('public/street'),path))})
    },
    generateBundle(_,bundle){
      assertRunnerBundle(bundle)
      for(const chunk of Object.values(bundle)) if(chunk.type==='chunk' &&
        Object.keys(chunk.modules).some(m=>m.endsWith('/lib/supabaseClient.ts'))) throw Error('Unexpected cloud client')
    }
  }],
  resolve:{alias:{'@':resolve('src')}},
  build:{copyPublicDir:false,outDir:'.street-build'}
})
