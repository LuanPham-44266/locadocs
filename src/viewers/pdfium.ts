import { localEngine } from '@embedpdf/engine'
import wasmUrl from '@embedpdf/engine-runtime-wasm32/wasm-url'
import { engineWorker } from '.'

// No bundled Arabic and Hebrew fallback fonts: 212 KB gzip on every boot, needed only for PDFs that leave those fonts out.
const defaultFallbackFonts = false
export const newEngine = () => localEngine({ defaultFallbackFonts })
// PDFium boots in its own worker on first use and stays warm across files, the viewer and the converters. Node, for the unit tests, has no Worker.
export const engine = globalThis.Worker ? localEngine({ defaultFallbackFonts, worker: engineWorker(), wasmUrl }) : newEngine()
