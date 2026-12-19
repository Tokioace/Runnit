import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { legacySprintBuild } from './scripts/synthetic-test-target.mjs'
import path from 'path'
import { verifyPreviewBundle, assertSharedCourseBuild, reviewedReplayBuild } from './scripts/build-native-preview-web.mjs'
import { cpSync, readFileSync } from 'node:fs'
import { archivedRunnerAsset, summarizeBundle, assertDeferredScreens, assertRegularAppBundle, assertRunnerBundle, runnerWorkerPlugins } from './scripts/bundle-import-report.mjs'
import { assertExternalBetaBuild } from './src/lib/externalBetaBuild'
import { previewBuildIdentity, matchesPreviewBuildIdentity } from './src/lib/previewBuildIdentity'
import { assertLegalBuildConfiguration } from './src/lib/parseApprovedLegalPages'

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  assertSharedCourseBuild(process.env, env)
  if (command === 'build') {
    assertLegalBuildConfiguration(env.VITE_APPROVED_LEGAL_PAGES_JSON, env.VITE_LEGAL_PAGES_ENABLED)
    assertExternalBetaBuild(process.env, env)
  }
  const identity = command === 'build' ? previewBuildIdentity(process.env) : null
  return {
    define: {
      __RUNNIT_LEGACY_951__: JSON.stringify(legacySprintBuild(process.env, env)),
      __RUNNIT_REVIEWED_REPLAY__: JSON.stringify(command==='build'&&reviewedReplayBuild(process.env,env)),
    },
    build: { copyPublicDir: false },
    worker: { plugins: runnerWorkerPlugins },
    plugins: [react(), {
      name: 'runnit-runtime-assets',
      apply: 'build',
      writeBundle(output) {
        if (!output.dir) return
        const source = path.resolve('public')
        const street = path.join(source, 'street')
        cpSync(source, output.dir, {
          recursive: true, dereference: true,
          filter: file => !archivedRunnerAsset(path.relative(street, file))
        })
      }
    }, {
      name: 'runnit-preview-build-identity',
      apply: 'build',
      generateBundle() {
        if (identity) this.emitFile({ type: 'asset', fileName: 'runnit-build.json', source: JSON.stringify(identity) + '\n' })
      }
    }, {
      name: 'runnit-external-beta-output-validation',
      apply: 'build',
      writeBundle(output) {
        if (process.env.RUNNIT_EXTERNAL_BETA !== 'true') return
        if (!env || !identity || !output.dir) throw Error('External beta output not identifiable')
        // External beta has its own explicit legal and isolation gate above.
        verifyPreviewBundle(output.dir, env, { externalBeta: true })
        const marker = JSON.parse(readFileSync(path.join(output.dir, 'runnit-build.json'), 'utf8'))
        if (!matchesPreviewBuildIdentity(marker, identity.commit)) throw Error('External beta build identity mismatch')
      }
    }, {
      name: 'runnit-bundle-import-report',
      apply: 'build',
      enforce: 'post',
      generateBundle(_options, bundle) {
        assertRegularAppBundle(bundle)
        assertRunnerBundle(bundle)
        const report = summarizeBundle(bundle)
        console.info('[runnit-bundle] ' + JSON.stringify(report))
        assertDeferredScreens(report)
      }
    }],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, 'src')
      }
    },
    server: {
      port: 5173,
      host: true
    }
  }
})
