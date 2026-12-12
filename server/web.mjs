// Serve the compiled experiment only. Never serve the working tree or database.
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {resolve} from 'node:path'
import {preview} from 'vite'
import {handler, database} from './street.mjs'
const folder=mkdtempSync(resolve(tmpdir(),'runnit-'))
const api=handler(database(resolve(folder,'street.db')))
const app=await preview({configFile:false,build:{outDir:'.street-build'},preview:{host:'0.0.0.0',strictPort:true,port:Number(process.env.STREET_PORT||5173),cors:false,allowedHosts:['.preview.chatgpt.site']},plugins:[{
  name:'street-test-backend',configurePreviewServer(s){s.middlewares.use(api)}
}]})
app.printUrls()
