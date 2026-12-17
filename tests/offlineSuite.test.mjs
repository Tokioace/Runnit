import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const suite=fileURLToPath(new URL('../scripts/qa-offline-suite.mjs',import.meta.url))

test('the offline suite validates the private report from its beginning and cleans up on failure',t=>{
  const cwd=mkdtempSync(join(tmpdir(),'runnit-suite-'))
  t.after(()=>rmSync(cwd,{recursive:true,force:true}))
  const reports=join(cwd,'reports')
  mkdirSync(reports)
  mkdirSync(join(cwd,'tests'))
  function run(source){
    writeFileSync(join(cwd,'tests/sample.test.mjs'),source)
    const result=spawnSync(process.execPath,[suite],{cwd,stdio:'ignore',timeout:15000,
      env:{...process.env,TMPDIR:reports,TEMP:reports,TMP:reports}})
    assert.ifError(result.error)
    assert.deepEqual(readdirSync(reports),[])
    return result.status
  }
  assert.equal(run(`
    import test from 'node:test'
    import assert from 'node:assert/strict'
    import { fstatSync } from 'node:fs'
    test('private output',()=>{
      const report=fstatSync(1)
      assert.ok(report.isFile())
      if(process.platform!=='win32')assert.equal(report.nlink,0)
    })
  `),0)
  assert.equal(run("process.stdout.write('incomplete')"),1)
  assert.equal(run("import test from 'node:test'; test.skip('no result',()=>{})"),1)
  assert.equal(run('process.exitCode=1'),1)
})
