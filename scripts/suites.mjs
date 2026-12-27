// Prints the test suites from tests/suites.json, and tells CI which ones to run.
import { appendFileSync, readFileSync } from 'node:fs'

const suites = Object.entries(JSON.parse(readFileSync(new URL('../tests/suites.json', import.meta.url), 'utf8')))
const head = ['suite', 'runs in CI', 'what it checks', 'command']
const rows = suites.map(([name, s]) => [name, s.ci ? 'yes' : 'no', s.checks, `npm run test:${name}`])
const wide = head.map((_, i) => Math.max(...[head, ...rows].map((r) => r[i].length)))
for (const r of [head, ...rows]) console.log(r.map((c, i) => c.padEnd(wide[i])).join('  '))

const { GITHUB_STEP_SUMMARY: summary, GITHUB_OUTPUT: output } = process.env
const md = (r) => `| ${r.join(' | ')} |\n`
if (summary) appendFileSync(summary, `## Test suites\n\n${md(head)}${md(head.map(() => '---'))}${rows.map(md).join('')}`)
// coverage is 1 more CI check: it runs the suites together, all but performance
const ci = [
  ...suites.filter(([, s]) => s.ci).map(([suite, { browser, engine }]) => ({ suite, browser, engine })),
  { suite: 'coverage', browser: true, engine: true },
]
if (output) appendFileSync(output, `ci=${JSON.stringify(ci)}\n`)
