import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import postcss from 'postcss'

const styles = postcss.parse(readFileSync(new URL('../src/street/ui/aero.css', import.meta.url), 'utf8'))

// Cold menu navigation creates two instances of the dock. Neither instance
// should animate its links into place or shrink their hit areas on touch.
test('the shared entrance and press rules leave dock targets stationary', () => {
  const moving = []
  styles.walkDecls(/^(?:animation(?:-name)?|transform|translate|scale)$/, decl => {
    const selector = decl.parent.selector
    if (!selector.includes('.aero-dock') || decl.value === 'none') return
    if (/::(?:before|after)$| svg$/.test(selector)) return
    moving.push(selector)
  })
  assert.deepEqual(moving, [])
})

test('the dock still acknowledges touch on its icon with motion enabled', () => {
  const feedback = []
  styles.walkRules(/\.aero-dock .*:active svg$/, rule => {
    rule.walkDecls('transform', decl => {
      if (decl.value !== 'none') feedback.push(rule.parent.params?.replaceAll(/\s/g,''))
    })
  })
  assert.deepEqual(feedback, ['(prefers-reduced-motion:no-preference)'])
})
