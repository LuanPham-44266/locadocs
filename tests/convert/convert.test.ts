import { beforeAll, describe, expect, test, vi } from 'vitest'
import { jobs } from '../../src/convert'
import { kindOf } from '../../src/kind'
import { run } from '../fixtures'
import { EXACT, check, engine, exts, sample } from '../samples'

const pairs = await Promise.all(
  exts.map(async (ext) => {
    const kind = (await kindOf(new File([], `a.${ext}`)))!
    return { ext, kind, takers: jobs.filter((j) => j.from.includes(kind)) }
  }),
)

describe('Real conversion', () => {
  // the engine asks before its first download
  beforeAll(() => void vi.spyOn(window, 'confirm').mockReturnValue(true))

  test('CNV-01 | every file type that has a tool | a sample exists and the app reads it as that type', async () => {
    for (const { ext, kind, takers } of pairs) if (takers.length) expect([ext, await kindOf(await sample(ext, 100))]).toEqual([ext, kind])
  })

  let id = 1
  for (const { ext, takers } of pairs)
    for (const job of takers) {
      const n = 100 + id++
      const name = String(id).padStart(2, '0')
      test.skipIf(!engine && EXACT.includes(job.id))(
        `CNV-${name} | .${ext} file through ${job.title} | ${job.to} with the right name, type and content`,
        async () => check(job.id, ext, n, await run(job.id, await sample(ext, n))),
        // LibreOffice starts on its first use
        EXACT.includes(job.id) ? 120_000 : 30_000,
      )
    }
})
