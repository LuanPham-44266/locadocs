import { describe, expect, test, vi } from 'vitest'
import { run } from '../fixtures'
import { check, engine, sample } from '../samples'

const frames = () => document.querySelectorAll('iframe[src="/lo/frame.html"]').length
const both = async () => [run('word-pdf', await sample('docx', 101)), run('excel-pdf', await sample('xlsx', 102))]

// In order, and first in their own file: they need an engine that has not started yet.
describe('Exact PDF used for the first time', () => {
  test.skipIf(!engine)(
    'CON-01 | 2 first Exact PDF calls at once, user says no | both end with nothing made, engine not started',
    async () => {
      const ask = vi.spyOn(window, 'confirm').mockReturnValue(false)
      expect(await Promise.all(await both())).toEqual([[], []])
      expect([ask.mock.calls.length, frames()]).toEqual([2, 0])
      ask.mockRestore()
    },
    30_000,
  )

  test.skipIf(!engine)(
    'CON-02 | 2 first Exact PDF calls at once, user says yes | asked once, 1 engine, both PDFs right',
    async () => {
      const ask = vi.spyOn(window, 'confirm').mockReturnValue(true)
      const [word, excel] = await Promise.all(await both())
      expect([ask.mock.calls.length, frames()]).toEqual([1, 1])
      await check('word-pdf', 'docx', 101, word)
      await check('excel-pdf', 'xlsx', 102, excel)
    },
    30_000,
  )
})
