// Verify each file's individual TAP summary on offline builders where
// subprocess IPC can collapse all cases into one file-level TAP result.
// This does not replace HTTP, browser, SQL, Swift or device acceptance.
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, open, readdir, rmdir, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { text } from 'node:stream/consumers'
import { verifyTestSummary } from './verify-test-summary.mjs'

const files = (await readdir('tests')).filter(file=>file.endsWith('.test.mjs')).sort()
if (!files.length) throw Error('No test files found')
// A surrounding node --test worker requests binary events. Each child
// here must produce its own plain TAP stream.
const env = {...process.env, NO_COLOR:'1'}
delete env.NODE_TEST_CONTEXT
const dir = await mkdtemp(join(tmpdir(),'runnit-tap-'))
let index = 0, passed = 0, failed = 0
async function worker() {
  while (index < files.length) {
    const file = files[index++]
    const path = join(dir,file+'.tap')
    let out
    try {
      out = await open(path,'wx+',0o600)
      // Only the retained handle is needed. Leave no path for a test to replace.
      await unlink(path)
      const child = spawn(process.execPath,
        ['--experimental-strip-types','--test-reporter=tap','tests/'+file],
        {stdio:['ignore',out.fd,'ignore'],timeout:180_000,env})
      const [code] = await once(child,'close')
      if (code!==0) throw Error('Test process failed')
      // The child shares the file offset. Read from byte zero even at EOF.
      const tap = out.createReadStream({start:0,autoClose:false})
      const summary = verifyTestSummary(await text(tap))
      passed += summary.pass
    } catch {
      // Report only filenames by default. Do not print arbitrary fixtures.
      failed++
      console.error('Failed or incomplete TAP:',file)
    } finally {
      await out?.close()
    }
  }
}
const results = await Promise.allSettled(Array.from({length:4},worker))
await rmdir(dir)
for (const result of results) if (result.status==='rejected') throw result.reason
console.log(files.length+' files, '+passed+' test cases in passing files, '+failed+' failed or incomplete files.')
if (failed) process.exitCode = 1
