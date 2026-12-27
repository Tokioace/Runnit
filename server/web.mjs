// Serve the compiled experiment only. Never serve the working tree or database.
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {resolve} from 'node:path'
import {preview} from 'vite'
import {handler, database} from './street.mjs'
const folder=mkdtempSync(resolve(tmpdir(),'runnit-'))
const portal=process.env.STREET_PREVIEW_HOST
if(portal&&!/^[a-z0-9-]+--preview\.chatgpt\.site$/.test(portal))throw Error('Invalid preview host')
const api=handler(database(resolve(folder,'street.db')),portal)
const app=await preview({
  configFile:false,build:{outDir:'.street-build'},
  preview:{host:'0.0.0.0',strictPort:true,port:Number(process.env.STREET_PORT||5173),
    cors:false,allowedHosts:portal?[portal]:[]},
  plugins:[{name:'street-test-backend',configurePreviewServer(s){
    s.middlewares.use((_req,res,next)=>{
      res.setHeader('Referrer-Policy','strict-origin-when-cross-origin')
      res.setHeader('X-Content-Type-Options','nosniff')
      next()
    })
    s.middlewares.use(api)
  }}]
})
app.printUrls()
