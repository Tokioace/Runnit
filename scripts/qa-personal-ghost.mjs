// End-to-end loopback only. Use the compiled Street bundle and the
// in-memory test service. No persistent database or remote project.
import {preview} from 'vite'
import {database,handler} from '../server/street.mjs'
import {access} from 'node:fs/promises'
await access('.street-build/index.html')
const db=database()
let server
try{
  const serve=handler(db)
  server=await preview({
    configFile:false,envDir:false,build:{outDir:'.street-build'},
    preview:{host:'127.0.0.1',strictPort:true,port:5173,cors:false},
    plugins:[{name:'synthetic-ghost',configurePreviewServer(app){app.middlewares.use(serve)}}]
  })
  process.env.STREET_QA_ORIGIN='http://127.0.0.1:5173'
  process.env.STREET_QA_DISTANCE='60'
  process.env.STREET_QA_PERSONAL_GHOST='1'
  process.env.STREET_QA_WIN_GHOST='1'
  await import('./street-qa-browser.mjs')
}finally{
  try{await server?.close()}finally{db.close()}
}
