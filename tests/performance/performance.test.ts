import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { commands } from 'vitest/browser'
import { jobs } from '../../src/convert'
import { fileOf, pdf, run, write } from '../fixtures'
import { pptx } from '../integration/pptx'
import { EXACT, canvasImage, engine, excelFile, seen, wordFile } from '../samples'

// only letters that the PDF fonts of the fixtures can write
const WORDS = 'Dâu tây ngon hái vào sáng nay'
const times = <T>(n: number, make: (i: number) => T) => Array.from({ length: n }, (_, i) => make(i))
const sentences = (n: number) => times(n, (i) => `${i} ${WORDS}`)

const textPages = async (pages: number) =>
  pdf(
    times(pages, (p) => write(...sentences(20).map((s) => `${p} ${s}`))),
    { name: 'a.pdf' },
  )
const table = (n: number) => excelFile([['name', 'qty'], ...times(n, (i): [string, number] => [`${WORDS} ${i}`, i])], 'a.xlsx')
const csv = (n: number) => fileOf(`name,qty,price\n${times(n, (i) => `${WORDS} ${i},${i},${i * 1.5}`).join('\n')}\n`, 'a.csv')
const markdown = (n: number) =>
  fileOf(times(n, (i) => `## Mục ${i}\n\n**${WORDS}** [link](https://example.com/${i}) và \`code\`\n\n- một\n- hai\n`).join('\n'), 'a.md')
// Shades with a little grain, closer to a photo than 1 flat colour.
const photo = async (w: number, h: number) =>
  fileOf(
    await canvasImage(w, h, 'image/png', (c) => {
      const px = c.createImageData(w, h)
      for (let i = 0; i < px.data.length; i++) px.data[i] = i % 4 === 3 ? 255 : (((i >> 2) % w) >> 3) + ((i * 7919) % 17)
      c.putImageData(px, 0, 0)
    }),
    'a.png',
  )

// The tools. score = job time / time of the reference loop next to it. How to set a limit: see AGENTS.md.
type Row = { id: string; input: string; make: () => Promise<File[]> | File[]; limit: number; files?: number; shows: string }
const rows: Row[] = [
  { id: 'pdf-word', input: '15 page PDF', make: async () => [await textPages(15)], limit: 7.5, shows: 'Dâu tây ngon' },
  { id: 'pdf-images', input: '15 page PDF', make: async () => [await textPages(15)], limit: 7.5, shows: '800x800' },
  { id: 'pdf-text', input: '60 page PDF', make: async () => [await textPages(60)], limit: 11, shows: 'Dâu tây ngon' },
  { id: 'merge', input: '20 PDFs of 20 pages', make: async () => Array<File>(20).fill(await textPages(20)), limit: 10, shows: 'Dâu tây ngon' },
  { id: 'split', input: '400 page PDF', make: async () => [await textPages(400)], limit: 6, files: 400, shows: 'Dâu tây ngon' },
  { id: 'word-pdf', input: '500 paragraphs', make: async () => [await wordFile(sentences(500), 'a.docx')], limit: 8.5, shows: 'Dâu tây ngon' },
  { id: 'excel-pdf', input: '1500 row sheet', make: () => [table(1500)], limit: 7, shows: 'Dâu tây' },
  { id: 'ppt-pdf', input: '30 slides', make: () => [fileOf(pptx(sentences(30)), 'a.pptx')], limit: 7, shows: 'Dâu tây ngon' },
  { id: 'word-html', input: '8000 paragraphs', make: async () => [await wordFile(sentences(8000), 'a.docx')], limit: 7, shows: `7999 ${WORDS}` },
  { id: 'word-md', input: '6000 paragraphs', make: async () => [await wordFile(sentences(6000), 'a.docx')], limit: 6.5, shows: `5999 ${WORDS}` },
  { id: 'excel-csv', input: '20000 row sheet', make: () => [table(20_000)], limit: 5, shows: `${WORDS} 19999,19999` },
  { id: 'excel-json', input: '20000 row sheet', make: () => [table(20_000)], limit: 5, shows: `${WORDS} 19999` },
  { id: 'csv-excel', input: '10000 row CSV', make: () => [csv(10_000)], limit: 8, shows: `${WORDS} 9999,9999` },
  { id: 'csv-json', input: '100000 row CSV', make: () => [csv(100_000)], limit: 7, shows: `${WORDS} 99999` },
  { id: 'md-html', input: '8000 section Markdown', make: () => [markdown(8000)], limit: 11, shows: 'Mục 7999' },
  { id: 'img-pdf', input: '2000x1500 PNG', make: async () => [await photo(2000, 1500)], limit: 16.5, shows: '2000x1500' },
  { id: 'img-png', input: '4000x3000 image', make: async () => [await photo(4000, 3000)], limit: 9.5, shows: '4000x3000' },
  { id: 'img-jpg', input: '4000x3000 image', make: async () => [await photo(4000, 3000)], limit: 10.5, shows: '4000x3000' },
  { id: 'img-webp', input: '2000x1500 image', make: async () => [await photo(2000, 1500)], limit: 15, shows: '2000x1500' },
  { id: 'img-avif', input: '1200x900 image', make: async () => [await photo(1200, 900)], limit: 51, shows: '1200x900' },
]

// A fixed piece of CPU work, about 22 ms on a Ryzen 7535HS core. It turns milliseconds into a number that means the same on a slower machine.
let sink = 0
const spin = () => {
  const t = performance.now()
  let x = 1
  for (let i = 0; i < 6_000_000; i++) x = (x * 31 + i) % 1_000_003
  sink += x
  return performance.now() - t
}
const timed = async <T>(fn: () => Promise<T>) => {
  const t = performance.now()
  const out = await fn()
  return { ms: performance.now() - t, out }
}

const results = new Map<string, string>()
const ratios = new Map<string, string>()

// the engine asks before its first download
beforeAll(() => void vi.spyOn(window, 'confirm').mockReturnValue(true))
afterAll(async () => {
  const report = [
    '## Performance',
    '',
    '| job | input | best ms | median ms | range | score | limit |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...results.values(),
    '',
    ...ratios.values(),
    '',
  ].join('\n')
  console.log(report, `\nreference loop result ${sink}`)
  await commands.writeFile('tests/.results/performance.md', report)
})

describe('Speed', () => {
  test('PRF-01 | every convert tool | has a performance row', () => expect(jobs.map((j) => j.id).filter((id) => !rows.some((r) => r.id === id))).toEqual([]))

  rows.forEach((row, i) =>
    test.skipIf(!engine && EXACT.includes(row.id))(
      `PRF-${String(i + 2).padStart(2, '0')} | ${row.id} on ${row.input} | score at most ${row.limit}`,
      async () => {
        const input = await row.make()
        const real = async (out: File[]) => {
          expect(out.length).toBe(row.files ?? 1)
          expect((await seen(out.at(-1)!)).join('\n')).toContain(row.shows)
        }
        // warm up: tools and engines load on their first run
        await real(await run(row.id, input))
        const ms: number[] = [],
          scores: number[] = []
        for (let round = 0; round < 5; round++) {
          const before = spin()
          const job = await timed(() => run(row.id, input))
          const after = spin()
          ms.push(job.ms)
          scores.push(job.ms / ((before + after) / 2))
          await real(job.out)
        }
        ms.sort((a, b) => a - b)
        const best = Math.min(...scores)
        results.set(
          row.id,
          `| ${row.id} | ${row.input} | ${ms[0].toFixed(0)} | ${ms[2].toFixed(0)} | ${ms[0].toFixed(0)}-${ms[4].toFixed(0)} | ${best.toFixed(2)} | ${row.limit} |`,
        )
        // the best round: noise only ever adds time
        expect(best, 'score').toBeLessThanOrEqual(row.limit)
      },
      120_000,
    ),
  )
})

// Catches code that is quadratic, on any machine: twice the input must not take far more than twice the time.
describe('Growth', () => {
  const growth: [string, string, number, (n: number) => Promise<File[]> | File[]][] = [
    ['PRF-40', 'pdf-text', 40, async (n) => [await textPages(n)]],
    ['PRF-41', 'csv-excel', 5000, (n) => [csv(n)]],
    ['PRF-42', 'md-html', 5000, (n) => [markdown(n)]],
    ['PRF-43', 'merge', 40, async (n) => Array<File>(n).fill(await textPages(10))],
  ]
  for (const [id, job, n, make] of growth)
    test(`${id} | ${job} with twice the input | at most 2.6 times as long`, async () => {
      const [small, big] = [await make(n), await make(n * 2)]
      await run(job, small)
      await run(job, big)
      const ms = [Infinity, Infinity]
      for (let round = 0; round < 5; round++)
        for (const [i, input] of [small, big].entries()) {
          const r = await timed(() => run(job, input))
          expect(r.out[0].size).toBeGreaterThan(1000)
          ms[i] = Math.min(ms[i], r.ms)
        }
      ratios.set(id, `- ${id} ${job}: ${ms[0].toFixed(0)} ms, twice the input ${ms[1].toFixed(0)} ms, ratio ${(ms[1] / ms[0]).toFixed(2)} (limit 2.6)`)
      expect(ms[1] / ms[0]).toBeLessThanOrEqual(2.6)
    }, 120_000)
})
