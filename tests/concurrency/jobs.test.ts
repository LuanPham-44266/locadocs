import { beforeAll, describe, expect, test, vi } from 'vitest'
import { jobs } from '../../src/convert'
import { newEngine } from '../../src/viewers/pdfium'
import { fileOf, pdf, png, run, write } from '../fixtures'
import { EXACT, check, engine, marker, sample } from '../samples'

// the real module, with a spy on the call that makes the 2nd PDFium engine
vi.mock('../../src/viewers/pdfium', { spy: true })

// A hang shows up as a test timeout: at least 5 times a normal run, and short enough that a red run stays inside the CI job limit.
// The first LibreOffice start is the slow part.
const limit = (ids: string[]) => (ids.some((id) => EXACT.includes(id)) ? 25_000 : 20_000)
const usable = jobs.filter((j) => engine || !EXACT.includes(j.id))
// 1 input type per tool is enough here, the convert suite covers them all
const extFor = { pdf: 'pdf', docx: 'docx', xlsx: 'xlsx', pptx: 'pptx', md: 'md', csv: 'csv', text: 'txt', image: 'png' }
const ext = (id: string) => extFor[jobs.find((j) => j.id === id)!.from[0]]

const once = async (id: string, n: number) => {
  const input = await sample(ext(id), n)
  return async () => check(id, ext(id), n, await run(id, input))
}

// 25 pages: src/pdfconvert.ts then shares the work with a 2nd engine
const lines = (n: number) => Array.from({ length: 25 }, (_, i) => `${marker(n)} trang ${i + 1}`)
const longPdf = (n: number) =>
  pdf(
    lines(n).map((t) => write(t)),
    { name: `long${n}.pdf` },
  )
const pagesOf = async (f: File) =>
  (await f.text())
    .split(/--- Page \d+ ---/)
    .slice(1)
    .map((t) => t.trim())
const readsAll = async (input: File, n: number) => expect(await pagesOf((await run('pdf-text', input))[0])).toEqual(lines(n))

// the engine asks before its first download
beforeAll(() => void vi.spyOn(window, 'confirm').mockReturnValue(true))

describe('The same tool 3 times at once', () => {
  jobs.forEach((job, i) =>
    test.skipIf(!engine && EXACT.includes(job.id))(
      `CON-${20 + i} | ${job.title}, 3 different files at once | each run gets its own result`,
      async () => {
        const runs = await Promise.all([101, 102, 103].map((n) => once(job.id, n)))
        await Promise.all(runs.map((go) => go()))
      },
      limit([job.id]),
    ),
  )
})

describe('A damaged file next to a good one', () => {
  const cut = async (e: string) => {
    const whole = await sample(e, 100)
    return new File([whole.slice(0, whole.size / 2)], `cut.${e}`)
  }
  const damaged = {
    pdf: () => fileOf('%PDF-1.7\njunk', 'bad.pdf'),
    docx: () => cut('docx'),
    xlsx: () => cut('xlsx'),
    pptx: () => cut('pptx'),
    image: () => fileOf(png(30, 20).slice(0, 20), 'bad.png'),
  }
  Object.entries(damaged).forEach(([kind, make], i) => {
    const takers = usable.filter((j) => j.from.includes(kind as keyof typeof damaged))
    test.skipIf(!takers.length)(
      `CON-${11 + i} | damaged ${kind} and a good one at once, every tool that takes it | damaged one rejected, good one and the next run finish`,
      async () => {
        for (const job of takers) {
          const bad = await make()
          const [first, next] = [await once(job.id, 104), await once(job.id, 105)]
          await Promise.all([expect(run(job.id, bad), job.id).rejects.toThrow(), first()])
          await next()
        }
      },
      limit(takers.map((j) => j.id)),
    )
  })
})

describe('Under load', () => {
  test(
    'CON-06 | every tool at once | all finish with the right result',
    async () => {
      const runs = await Promise.all(usable.map((j, i) => once(j.id, 110 + i)))
      await Promise.all(runs.map((go) => go()))
    },
    limit(usable.map((j) => j.id)),
  )

  describe('long PDFs', () => {
    const manyCores = () => vi.spyOn(navigator, 'hardwareConcurrency', 'get').mockReturnValue(8)
    test('CON-07 | 2 PDFs of 25 pages at once | every page of each, in order', async () => {
      const cores = manyCores()
      vi.mocked(newEngine).mockClear()
      const [a, b] = [await longPdf(106), await longPdf(107)]
      await Promise.all([readsAll(a, 106), readsAll(b, 107)])
      expect(newEngine).toHaveBeenCalledTimes(2)
      cores.mockRestore()
    }, 20_000)

    const broken = [
      ['CON-08', 'cannot start', () => Promise.reject(new Error('no 2nd engine'))],
      ['CON-09', 'never answers', () => new Promise(() => {})],
    ] as const
    for (const [id, what, open] of broken)
      test(`${id} | PDF of 25 pages, the 2nd engine ${what} | every page, in order`, async () => {
        const cores = manyCores()
        vi.mocked(newEngine).mockClear()
        vi.mocked(newEngine).mockImplementationOnce(() => ({ open, destroy: () => {} }) as unknown as ReturnType<typeof newEngine>)
        await readsAll(await longPdf(108), 108)
        expect(newEngine).toHaveBeenCalledTimes(1)
        cores.mockRestore()
      }, 20_000)
  })

  // Kept by the app on purpose: the 1st PDFium worker, the LibreOffice iframe, and a warmed AVIF worker. All exist before counting starts.
  test('CON-10 | 40 runs in a row, mixed tools and long PDFs | no extra worker, iframe or object URL stays', async () => {
    const long = await longPdf(109)
    const runs = await Promise.all(usable.map((j, i) => once(j.id, 130 + i)))
    for (const go of runs) await go()

    const live = new Set<Worker>()
    let started = 0
    const Real = Worker
    vi.stubGlobal(
      'Worker',
      class extends Real {
        constructor(url: string | URL, options?: WorkerOptions) {
          super(url, options)
          live.add(this)
          started++
        }
        terminate() {
          live.delete(this)
          super.terminate()
        }
      },
    )
    vi.spyOn(navigator, 'hardwareConcurrency', 'get').mockReturnValue(8)
    const urls = new Set<string>()
    const make = URL.createObjectURL.bind(URL),
      free = URL.revokeObjectURL.bind(URL)
    vi.spyOn(URL, 'createObjectURL').mockImplementation((b) => {
      const u = make(b)
      urls.add(u)
      return u
    })
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((u) => (urls.delete(u), free(u)))
    const frames = document.querySelectorAll('iframe').length

    for (let round = 0; round < 2; round++) {
      for (const go of runs) await go()
      await readsAll(long, 109)
    }

    // AVIF output and the 2nd PDFium engine each start a worker, so 0 would mean nothing was counted
    expect(started).toBeGreaterThanOrEqual(4)
    await vi.waitFor(() => expect([live.size, urls.size]).toEqual([0, 0]))
    expect(document.querySelectorAll('iframe').length).toBeLessThanOrEqual(frames)
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  }, 30_000)
})
