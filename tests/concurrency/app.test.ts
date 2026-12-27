import { mount, unmount } from 'svelte'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { userEvent } from 'vitest/browser'
import App from '../../src/App.svelte'
import * as recent from '../../src/recent'
import { viewers } from '../../src/viewers'
import { fileOf, textPdf } from '../fixtures'
import { wordFile } from '../samples'

afterEach(() => void vi.restoreAllMocks())

describe('App with fast hands', () => {
  let el: HTMLElement
  let app: ReturnType<typeof mount>
  let saved: string[]
  beforeEach(async () => {
    await recent.clear()
    location.hash = ''
    saved = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      saved.push(this.download)
    })
    el = document.body.appendChild(document.createElement('div'))
    app = mount(App, { target: el, props: { early: [] } })
  })
  afterEach(async () => {
    await unmount(app)
    el.remove()
  })

  const see = (text: string) => vi.waitFor(() => expect(el.innerText).toContain(text), 10_000)
  const button = (name: string) => [...el.querySelectorAll('button')].find((b) => b.innerText.trim().startsWith(name))!
  const files = (list: File[]) => {
    const d = new DataTransfer()
    list.forEach((f) => d.items.add(f))
    return d
  }
  const pick = (list: File[]) => {
    const input = el.querySelector<HTMLInputElement>('.home input[type=file]')!
    input.files = files(list).files
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const drop = (f: File) => window.dispatchEvent(new DragEvent('drop', { dataTransfer: files([f]), bubbles: true, cancelable: true }))

  test('CON-03 | Convert double clicked | each file saved once', async () => {
    pick([await textPdf(['a'], 'a.pdf'), await textPdf(['b'], 'b.pdf')])
    await see('Convert 2 files →')
    await userEvent.dblClick(button('Convert'))
    await see('Your 2 files are ready ♡')
    // a 2nd run would still be saving now
    await new Promise((r) => setTimeout(r, 500))
    expect(saved).toEqual(['a.docx', 'b.docx'])
  }, 20_000)

  test('CON-04 | 3 files opened one right after another | only the last one on screen', async () => {
    const slow = await textPdf(
      Array.from({ length: 20 }, (_, i) => `page ${i}`),
      'a.pdf',
    )
    const middle = await wordFile(['middle'], 'b.docx')
    pick([fileOf('# first', 'first.md')])
    await see('Convert 1 file →')
    button('View').click()
    await see('Print / PDF')
    for (const f of [slow, middle, fileOf('the last one', 'c.txt')]) {
      drop(f)
      // 1 task each, so every viewer really starts to load
      await new Promise((r) => setTimeout(r))
    }
    const shown = () => [...el.querySelectorAll<HTMLElement>('main:not(.home)')].map((m) => [m.dataset.kind, m.textContent])
    await vi.waitFor(() => expect(shown()).toEqual([['text', 'the last one']]), 10_000)
    // give the 2 slower viewers time to arrive late
    await Promise.all([viewers.pdf(), viewers.docx()])
    await new Promise((r) => setTimeout(r, 1000))
    expect([shown(), el.querySelector('header .name')!.textContent]).toEqual([[['text', 'the last one']], 'c.txt'])
  }, 20_000)

  test('CON-16 | viewer opened and closed before the page change ends | list is back, no error left behind', async () => {
    const errors: string[] = []
    const note = (e: PromiseRejectionEvent) => errors.push(String(e.reason))
    addEventListener('unhandledrejection', note)
    pick([fileOf('# first', 'first.md')])
    await see('Convert 1 file →')
    button('View').click()
    for (const hash of ['', '#view', '']) {
      await new Promise((r) => addEventListener('hashchange', r, { once: true }))
      location.hash = hash
    }
    await see('Convert 1 file →')
    // the browser reports an unhandled error 1 task late
    await new Promise((r) => setTimeout(r, 500))
    removeEventListener('unhandledrejection', note)
    expect(errors).toEqual([])
  }, 20_000)
})

describe('Recent files', () => {
  test('CON-05 | 20 files stored, a list and a remove at once | all finish, the newest 8 stay', async () => {
    let clock = 1_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => ++clock)
    await recent.clear()
    const file = (i: number) => new File([`${i}`], `f${i}`, { lastModified: 1 })
    const puts = Array.from({ length: 20 }, (_, i) => recent.put(file(i)))
    // f0 is one of the old ones, so the newest 8 are not touched
    await Promise.all([...puts, recent.list(), recent.remove(`f0:${file(0).size}:1`)])
    expect((await recent.list()).map((r) => r.name)).toEqual(Array.from({ length: 8 }, (_, i) => `f${19 - i}`))
  }, 20_000)
})
