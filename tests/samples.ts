import * as docx from 'docx'
import { localEngine } from '@embedpdf/engine'
import wasmUrl from '@embedpdf/engine-runtime-wasm32/wasm-url'
import workerUrl from '@embedpdf/engine/workers/embedpdf-worker.js?url'
import { strFromU8, unzipSync } from 'fflate'
import readXlsx from 'read-excel-file/browser'
import { expect } from 'vitest'
import { jobs } from '../src/convert'
import { extsOf, type Kind } from '../src/kind'
import { viewers } from '../src/viewers'
import { bytesOf, fileOf, pdf, png, rawXlsx, write } from './fixtures'
import { pptx } from './integration/pptx'

// viewers has 1 entry per kind, so a new kind cannot be left out here.
export const exts = extsOf(Object.keys(viewers) as Kind[])
  .split(',')
  .map((e) => e.slice(1))

// The LibreOffice engine is not in git: without `npm run fetch-lo` the tools that need it are skipped.
export const engine = Object.keys(import.meta.glob('../src/lo.manifest.json')).length > 0
export const EXACT = ['word-pdf', 'excel-pdf', 'ppt-pdf']

// n makes each sample traceable: text files hold this marker, images and PDF pages get a size made from n.
export const marker = (n: number) => `Dâu tây ${n}`
const imageSize = (n: number): [number, number] => [40 + n, 20 + n]
const pageSize = (n: number): [number, number] => [400 + n, 400]

export const canvasImage = async (w: number, h: number, type: string, paint?: (c: OffscreenCanvasRenderingContext2D) => void) => {
  const c = new OffscreenCanvas(w, h)
  const g = c.getContext('2d')!
  g.fillStyle = 'red'
  g.fillRect(0, 0, w, h)
  paint?.(g)
  const blob = await c.convertToBlob({ type })
  if (blob.type !== type) throw new Error(`cannot make a ${type} sample`)
  return bytesOf(blob)
}

// Browsers cannot write GIF, BMP or AVIF, so these 3 are made here.
const le = (v: number, size: number) => Array.from({ length: size }, (_, i) => (v >>> (8 * i)) & 255)
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0))
// 1 red colour. A clear code before every pixel keeps the LZW codes at 3 bits, so no compressor is needed.
const gif = (w: number, h: number) => {
  const codes = Array.from({ length: w * h }, () => [4, 0]).flat()
  codes.push(5)
  const data: number[] = []
  let bits = 0,
    have = 0
  for (const c of codes) {
    bits |= c << have
    for (have += 3; have >= 8; have -= 8, bits >>= 8) data.push(bits & 255)
  }
  if (have) data.push(bits)
  const blocks: number[] = []
  for (let i = 0; i < data.length; i += 255) blocks.push(Math.min(255, data.length - i), ...data.slice(i, i + 255))
  return new Uint8Array([
    ...ascii('GIF89a'),
    ...le(w, 2),
    ...le(h, 2),
    0x80,
    0,
    0,
    255,
    0,
    0,
    0,
    0,
    0,
    0x2c,
    ...le(0, 4),
    ...le(w, 2),
    ...le(h, 2),
    0,
    2,
    ...blocks,
    0,
    0x3b,
  ])
}
// 24 bit, rows padded to 4 bytes.
const bmp = (w: number, h: number) => {
  const row = Math.ceil((w * 3) / 4) * 4
  const head = [...ascii('BM'), ...le(54 + row * h, 4), ...le(0, 4), ...le(54, 4), ...le(40, 4), ...le(w, 4), ...le(h, 4), 1, 0, 24, 0, ...le(0, 24)]
  const b = new Uint8Array(54 + row * h)
  b.set(head)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) b[54 + y * row + x * 3 + 2] = 255
  return b
}
// The encoder library in the app's worker: it needs a worker of its own.
const avif = async (w: number, h: number) => {
  const c = new OffscreenCanvas(w, h).getContext('2d')!
  c.fillStyle = 'red'
  c.fillRect(0, 0, w, h)
  const worker = new Worker(new URL('../src/viewers/avif.worker.ts', import.meta.url), { type: 'module' })
  const buf = await new Promise<ArrayBuffer>((done, fail) => {
    worker.onmessage = (e) => (e.data instanceof ArrayBuffer ? done(e.data) : fail(new Error(e.data)))
    worker.onerror = (e) => fail(new Error(e.message))
    worker.postMessage({ px: c.getImageData(0, 0, w, h), quality: 80 })
  })
  worker.terminate()
  return new Uint8Array(buf)
}

export const wordFile = async (paragraphs: string[], name: string) =>
  new File([await docx.Packer.toBlob(new docx.Document({ sections: [{ children: paragraphs.map((t) => new docx.Paragraph(t)) }] }))], name)
const cell = (ref: string, v: string | number) =>
  typeof v === 'number' ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t>${v}</t></is></c>`
// 1 sheet "S" with 2 columns.
export const excelFile = (rows: [string | number, string | number][], name: string) =>
  rawXlsx({ S: rows.map(([a, b], i) => `<row r="${i + 1}">${cell(`A${i + 1}`, a)}${cell(`B${i + 1}`, b)}</row>`).join('') }, name)

// A real small file of every type the app knows.
export async function sample(ext: string, n: number): Promise<File> {
  const name = `s${n}.${ext}`
  const m = marker(n)
  const [w, h] = imageSize(n)
  const text = (s: string) => fileOf(s, name)
  const make: Record<string, () => File | Promise<File>> = {
    pdf: () => pdf([write(m)], { name, size: pageSize(n) }),
    docx: () => wordFile([m], name),
    xlsx: () =>
      excelFile(
        [
          ['name', 'qty'],
          [m, n],
        ],
        name,
      ),
    pptx: () => fileOf(pptx([m]), name),
    md: () => text(`# ${m}\n\nngọt **lắm**\n`),
    markdown: () => text(`# ${m}\n\nngọt **lắm**\n`),
    csv: () => text(`name,qty\n${m},${n}\n`),
    tsv: () => text(`name\tqty\n${m}\t${n}\n`),
    txt: () => text(`${m}\n`),
    json: () => text(JSON.stringify({ name: m })),
    xml: () => text(`<?xml version="1.0"?><name>${m}</name>`),
    log: () => text(`INFO ${m}\n`),
    png: () => fileOf(png(w, h), name),
    jpg: async () => fileOf(await canvasImage(w, h, 'image/jpeg'), name),
    jpeg: async () => fileOf(await canvasImage(w, h, 'image/jpeg'), name),
    webp: async () => fileOf(await canvasImage(w, h, 'image/webp'), name),
    avif: async () => fileOf(await avif(w, h), name, 'image/avif'),
    gif: () => fileOf(gif(w, h), name),
    bmp: () => fileOf(bmp(w, h), name),
    svg: () =>
      fileOf(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="red"/></svg>`, name, 'image/svg+xml'),
  }
  if (!Object.hasOwn(make, ext)) throw new Error(`tests/samples.ts has no sample for .${ext}`)
  return make[ext]()
}

// The file type by its bytes, not its name.
export async function typeOf(f: File): Promise<string> {
  const b = await bytesOf(f)
  const head = String.fromCharCode(...b.slice(0, 16))
  if (head.startsWith('%PDF-')) return 'pdf'
  if (head.startsWith('PK\x03\x04')) {
    const parts = Object.keys(unzipSync(b))
    return parts.includes('word/document.xml') ? 'docx' : parts.includes('xl/workbook.xml') ? 'xlsx' : 'zip'
  }
  if (head.startsWith('\x89PNG')) return 'png'
  if (head.startsWith('\xff\xd8\xff')) return 'jpg'
  if (head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP') return 'webp'
  if (head.slice(4, 12) === 'ftypavif') return 'avif'
  const s = new TextDecoder('utf-8', { fatal: true }).decode(b)
  if (s.startsWith('<!doctype html>')) return 'html'
  if (/^\s*[[{]/.test(s)) return JSON.parse(s) && 'json'
  return 'text'
}

// PDF outputs are read with PDFium directly, on an engine of the tests' own, not with the app's converters.
let reader: ReturnType<typeof localEngine> | undefined
const pdfPages = async (f: File) => {
  reader ??= localEngine({ worker: new Worker(workerUrl, { type: 'module' }), wasmUrl })
  const doc = await reader.open({ kind: 'bytes', bytes: await f.arrayBuffer() })
  try {
    const out: string[] = []
    for (const p of (await doc.pages.list()).pages) {
      const text = (await doc.page(p.ref).text.get()).text.trim()
      const turned = p.rotation === 90 || p.rotation === 270
      out.push(text || (turned ? `${p.size.height}x${p.size.width}` : `${p.size.width}x${p.size.height}`))
    }
    return out
  } finally {
    await doc.close()
  }
}
const imageShown = async (f: Blob) => {
  const b = await createImageBitmap(f)
  return `${b.width}x${b.height}`
}

// What a user sees on opening an output file, 1 string per page, sheet or picture. A page or picture with no text is its size.
export async function seen(f: File): Promise<string[]> {
  const type = await typeOf(f)
  if (type === 'pdf') return pdfPages(f)
  if (['png', 'jpg', 'webp', 'avif'].includes(type)) return [await imageShown(new Blob([f], { type: `image/${type === 'jpg' ? 'jpeg' : type}` }))]
  if (type === 'zip') {
    const parts = Object.entries(unzipSync(await bytesOf(f)))
    return Promise.all(parts.map(([, b]) => imageShown(new Blob([b as BlobPart], { type: 'image/png' }))))
  }
  if (type === 'docx') {
    const xml = new DOMParser().parseFromString(strFromU8(unzipSync(await bytesOf(f))['word/document.xml']), 'application/xml')
    return [[...xml.getElementsByTagName('w:p')].map((p) => [...p.getElementsByTagName('w:t')].map((t) => t.textContent).join('')).join('\n')]
  }
  if (type === 'xlsx') return (await readXlsx(f)).map(({ data }) => data.map((r) => r.join(',')).join('\n'))
  if (type === 'html') return [new DOMParser().parseFromString(await f.text(), 'text/html').body.textContent!.trim()]
  return [await f.text()]
}

// What each tool must give for sample(ext, n): file name, type by bytes, and what the user sees.
type Want = { name: string; type: string; shows: string }
export function want(job: string, ext: string, n: number): Want {
  const s = `s${n}`
  const m = marker(n)
  const image = extsOf(['image']).includes(`.${ext}`)
  const size = imageSize(n).join('x')
  const merged = image ? size : m
  const [pw, ph] = pageSize(n)
  // the header and the 1 row of the sheet and CSV samples
  const rows = [
    ['name', 'qty'],
    [m, n],
  ]
  const pretty = (v: unknown) => JSON.stringify(v, null, 2)
  const out: Record<string, [string, string, string]> = {
    'pdf-word': [`${s}.docx`, 'docx', m],
    // PDF to images draws each page at twice its size.
    'pdf-images': [`${s}-p1.png`, 'png', `${pw * 2}x${ph * 2}`],
    'pdf-text': [`${s}.txt`, 'text', m],
    merge: [`${s}-merged.pdf`, 'pdf', merged],
    split: [`${s}-p1.pdf`, 'pdf', m],
    'word-pdf': [`${s}.pdf`, 'pdf', m],
    'excel-pdf': [`${s}.pdf`, 'pdf', m],
    'ppt-pdf': [`${s}.pdf`, 'pdf', m],
    'word-html': [`${s}.html`, 'html', m],
    'word-md': [`${s}.md`, 'text', m],
    'excel-csv': [`${s}-S.csv`, 'text', `name,qty\r\n${m},${n}`],
    'excel-json': [`${s}.json`, 'json', pretty({ S: rows })],
    'csv-excel': [`${s}.xlsx`, 'xlsx', `name,qty\n${m},${n}`],
    'csv-json': [`${s}.json`, 'json', pretty([{ name: m, qty: String(n) }])],
    'md-html': [`${s}.html`, 'html', m],
    'img-pdf': [`${s}.pdf`, 'pdf', size],
    'img-png': [`${s}.png`, 'png', size],
    'img-jpg': [`${s}.jpg`, 'jpg', size],
    'img-webp': [`${s}.webp`, 'webp', size],
    'img-avif': [`${s}.avif`, 'avif', size],
  }
  if (!out[job]) throw new Error(`tests/samples.ts does not say what the tool "${job}" must give`)
  const [name, type, shows] = out[job]
  return { name, type, shows }
}

// Fails unless the 1 output is what `want` says.
export async function check(job: string, ext: string, n: number, out: File[]) {
  const w = want(job, ext, n)
  expect(out.map((f) => f.name)).toEqual([w.name])
  expect(await typeOf(out[0])).toBe(w.type)
  const got = await seen(out[0])
  // a size must match as a whole: 141x121 is not 41x121
  if (/^\d+x\d+$/.test(w.shows)) expect(got).toEqual([w.shows])
  else expect(got.join('\n')).toContain(w.shows)
}

export const jobFor = (id: string) => jobs.find((j) => j.id === id)!
