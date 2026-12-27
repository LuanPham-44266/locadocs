import workerUrl from '@embedpdf/engine/workers/embedpdf-worker.js?url'
import type { Kind } from '../kind'

// Every viewer owns its library and fills `el`; the cleanup it returns runs when the file closes.
export type Mount = (el: HTMLElement, file: File) => Promise<void | (() => void)>
export type Viewer = { default: Mount; printable?: boolean }

export const viewers: Record<Kind, () => Promise<Viewer>> = {
  pdf: () => import('./pdf'),
  docx: () => import('./docx'),
  xlsx: () => import('./xlsx'),
  pptx: () => import('./pptx'),
  md: () => import('./md'),
  csv: () => import('./csv'),
  text: () => import('./text'),
  image: () => import('./image'),
}

// The engine's worker script downloads beside ./pdfium instead of after it.
let worker: Worker | undefined
export const engineWorker = () => {
  if (!worker) {
    worker = new Worker(workerUrl, { type: 'module' })
    worker.onerror = () => (worker = undefined)
  }
  return worker
}

// PDFium is 3 MB of wasm: boot it while the user is still picking a file. Errors resurface on the real open.
let booting: Promise<void> | undefined
export const warmEngine = () => {
  if (booting) return booting
  engineWorker()
  return (booting = import('./pdfium').then(
    (m) => m.engine.warmup(),
    () => (booting = undefined),
  ))
}
