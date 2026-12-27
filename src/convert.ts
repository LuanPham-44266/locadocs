import type { Kind } from './kind'
import { htmlPage, rename } from './files'
import { FORMATS, reencode, warmAvif } from './imagekit'
import { warmEngine } from './viewers'

export type Tag = 'PDF' | 'Office' | 'Images' | 'Data'
export type Job = {
  id: string
  title: string
  tag: Tag
  from: Kind[]
  to: string
  run: (files: File[], tick: Tick) => Promise<File[]>
  warm?: () => unknown
}
export type Tick = (frac: number, label: string) => void

export const tags: Tag[] = ['PDF', 'Office', 'Images', 'Data']

// Sequential on purpose: the LibreOffice engine has 1 MessagePort, so parallel calls would steal each other's replies.
const each = (fn: (f: File, tick: Tick) => Promise<File | File[]>) => async (files: File[], tick: Tick) => {
  const out: File[] = []
  for (const [i, f] of files.entries()) {
    const n = files.length
    const at: Tick = (frac, stage) => tick((i + frac) / n, `${stage} · ${f.name}${n > 1 ? ` (${i + 1}/${n})` : ''}`)
    at(0, 'Converting')
    out.push(...[await fn(f, at)].flat())
  }
  return out
}

const pdfconvert = () => import('./pdfconvert')
const pdfkit = () => import('./pdfkit')
const warmKit = () => pdfkit().catch(() => {})
const warmRead = () => {
  warmEngine()
  pdfconvert().catch(() => {})
}
// An empty result means the user declined the engine download, so stop instead of asking again per file.
const exact = async (files: File[], tick: Tick) => {
  const { exactPdf } = await import('./lo')
  const out: File[] = []
  for (const [i, f] of files.entries()) {
    const r = await exactPdf(f, tick, i / files.length)
    if (!r.length) break
    out.push(...r)
  }
  return out
}
const docxHtml = async (f: File) => {
  const { value } = await (await import('mammoth')).default.convertToHtml({ arrayBuffer: await f.arrayBuffer() })
  const { body } = new DOMParser().parseFromString(value, 'text/html')
  // mammoth copies links as they are, and the exported page has no CSP to stop one that runs code
  for (const a of body.querySelectorAll('a')) if (/^(javascript|vbscript|data):/.test(a.protocol)) a.removeAttribute('href')
  return body.innerHTML
}
// Numbers land as numbers in Excel, not text cells. A leading zero means an id or a phone number, so it stays text; so does what a double cannot hold.
const typed = (v: string) => {
  if (/^(true|false|TRUE|FALSE)$/.test(v)) return v.toLowerCase() === 'true'
  return /^\s*-?((0|[1-9]\d*)(\.\d*)?|\.\d+)(e[-+]?\d+)?\s*$/i.test(v) && Math.abs(+v) < 2 ** 53 ? +v : v || null
}
const json = (data: unknown, name: string) => new File([JSON.stringify(data, null, 2)], rename(name, '', 'json'), { type: 'application/json' })

export const jobs: Job[] = [
  {
    id: 'pdf-word',
    title: 'PDF to Word',
    tag: 'PDF',
    from: ['pdf'],
    to: 'DOCX',
    warm: warmRead,
    run: each(async (f, tick) => (await pdfconvert()).toWord(f, tick)),
  },
  {
    id: 'pdf-images',
    title: 'PDF to images',
    tag: 'PDF',
    from: ['pdf'],
    to: 'PNG',
    warm: warmRead,
    run: each(async (f, tick) => (await pdfconvert()).toImages(f, tick)),
  },
  {
    id: 'pdf-text',
    title: 'PDF to text',
    tag: 'PDF',
    from: ['pdf'],
    to: 'TXT',
    warm: warmRead,
    run: each(async (f, tick) => (await pdfconvert()).toText(f, tick)),
  },
  {
    id: 'merge',
    title: 'Merge PDFs',
    tag: 'PDF',
    from: ['pdf', 'image'],
    to: 'PDF',
    warm: warmKit,
    run: async (files, tick) => [await (await pdfkit()).merge(files, rename(files[0].name, '-merged', 'pdf'), tick)],
  },
  {
    id: 'split',
    title: 'Split PDF',
    tag: 'PDF',
    from: ['pdf'],
    to: 'PDF',
    warm: warmKit,
    run: each(async (f, tick) => (await pdfkit()).split(f, tick)),
  },

  { id: 'word-pdf', title: 'Word to PDF', tag: 'Office', from: ['docx'], to: 'PDF', run: exact },
  { id: 'excel-pdf', title: 'Excel to PDF', tag: 'Office', from: ['xlsx'], to: 'PDF', run: exact },
  { id: 'ppt-pdf', title: 'PowerPoint to PDF', tag: 'Office', from: ['pptx'], to: 'PDF', run: exact },
  {
    id: 'word-html',
    title: 'Word to HTML',
    tag: 'Office',
    from: ['docx'],
    to: 'HTML',
    run: each(async (f) => htmlPage(f.name, await docxHtml(f))),
  },
  {
    id: 'word-md',
    title: 'Word to Markdown',
    tag: 'Office',
    from: ['docx'],
    to: 'MD',
    run: each(async (f) => {
      const Turndown = (await import('turndown')).default
      const md = new Turndown({ headingStyle: 'atx', codeBlockStyle: 'fenced' }).turndown(await docxHtml(f))
      return new File([md], rename(f.name, '', 'md'), { type: 'text/markdown' })
    }),
  },
  {
    id: 'excel-csv',
    title: 'Excel to CSV',
    tag: 'Office',
    from: ['xlsx'],
    to: 'CSV',
    run: each(async (f) => {
      const [{ default: read }, { default: Papa }] = await Promise.all([import('read-excel-file/browser'), import('papaparse')])
      return (await read(f)).map(({ sheet, data }) => new File([Papa.unparse(data)], rename(f.name, `-${sheet}`, 'csv'), { type: 'text/csv' }))
    }),
  },
  {
    id: 'excel-json',
    title: 'Excel to JSON',
    tag: 'Office',
    from: ['xlsx'],
    to: 'JSON',
    run: each(async (f) => {
      const read = (await import('read-excel-file/browser')).default
      return json(Object.fromEntries((await read(f)).map(({ sheet, data }) => [sheet, data])), f.name)
    }),
  },

  {
    id: 'csv-excel',
    title: 'CSV to Excel',
    tag: 'Data',
    from: ['csv'],
    to: 'XLSX',
    run: each(async (f) => {
      const [{ parse }, { default: write }] = await Promise.all([import('./viewers/csv'), import('write-excel-file/browser')])
      return new File([await write(await parse<unknown[]>(f, { transform: typed })).toBlob()], rename(f.name, '', 'xlsx'))
    }),
  },
  {
    id: 'csv-json',
    title: 'CSV to JSON',
    tag: 'Data',
    from: ['csv'],
    to: 'JSON',
    run: each(async (f) => json(await (await import('./viewers/csv')).parse(f, { header: true }), f.name)),
  },
  {
    id: 'md-html',
    title: 'Markdown to HTML',
    tag: 'Data',
    from: ['md'],
    to: 'HTML',
    run: each(async (f) => htmlPage(f.name, (await import('./viewers/md')).md.render(await f.text()))),
  },

  {
    id: 'img-pdf',
    title: 'Images to PDF',
    tag: 'Images',
    from: ['image'],
    to: 'PDF',
    warm: warmKit,
    run: async (files, tick) => [await (await pdfkit()).merge(files, rename(files[0].name, '', 'pdf'), tick)],
  },
  ...FORMATS.map((format): Job => {
    const ext = format === 'jpeg' ? 'jpg' : format
    return {
      id: `img-${ext}`,
      title: `Image to ${ext.toUpperCase()}`,
      tag: 'Images',
      from: ['image'],
      to: ext.toUpperCase(),
      warm: format === 'avif' ? warmAvif : undefined,
      run: each((f) => reencode(f, format)),
    }
  }),
]
