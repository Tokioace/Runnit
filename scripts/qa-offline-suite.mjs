// Verify each file's individual TAP summary on offline builders where
// subprocess IPC can collapse all cases into one file-level TAP result.
// This does not replace HTTP, browser, SQL, Swift or device acceptance.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, open, readFile, readdir, rmdir, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { verifyTestSummary } from './verify-test-summary.mjs'

const files = (await readdir('tests')).filter(file=>file.endsWith('.test.mjs')).sort()
if (!files.length) throw Error('No test files found')
const dir = await mkdtemp(join(tmpdir(),'runnit-tap-'))
let index = 0, passed = 0, failed = 0
async function worker() {
  while (index < files.length) {
    const file = files[index++]
    const path = join(dir,file+'.tap')
    const out = await open(path,'wx',0o600)
    try {
      const child = spawn(process.execPath,
        ['--experimental-strip-types','--test-reporter=tap','tests/'+file],
        {stdio:['ignore',out.fd,'ignore'],timeout:180_000,env:{...process.env,NO_COLOR:'1'}})
      const [code] = await once(child,'close')
      if (code!==0) throw Error('Test process failed')
      const summary = verifyTestSummary(await readFile(path,'utf8'))
      passed += summary.pass
    } catch {
      // Report only filenames by default. Do not print arbitrary fixtures.
      failed++
      console.error('Failed or incomplete TAP:',file)
    } finally {
      await out.close()
      await unlink(path)
    }
  }
}
await Promise.all(Array.from({length:4},worker))
await rmdir(dir)
console.log(files.length+' files, '+passed+' test cases in passing files, '+failed+' failed or incomplete files.')
if (failed) process.exitCode = 1
