// Stands in for jszip in docx-preview, mammoth and the PowerPoint renderer, see the alias in vite.config.ts.
// They only read, and the browser inflates by itself, so 1 KB does the work of 28.
type As = 'string' | 'uint8array' | 'blob'
// the renderer checks its size limits against _data
type Entry = { dir: boolean; _data: { uncompressedSize: number }; async: (as: As) => Promise<string | Uint8Array | Blob> }

const [LOCAL, CENTRAL, END, END64] = [0x04034b50, 0x02014b50, 0x06054b50, 0x06064b50]
// jszip keeps a byte order mark, and the libraries strip it themselves
const utf8 = new TextDecoder('utf-8', { ignoreBOM: true })

async function read(data: Uint8Array<ArrayBuffer>, deflated: boolean, as: As) {
  const body = new Blob([data]).stream()
  const r = new Response(deflated ? body.pipeThrough(new DecompressionStream('deflate-raw')) : body)
  if (as === 'blob') return r.blob()
  const bytes = await r.arrayBuffer()
  return as === 'string' ? utf8.decode(bytes) : new Uint8Array(bytes)
}

export async function loadAsync(input: ArrayBuffer | Blob) {
  const buf = input instanceof Blob ? await input.arrayBuffer() : input
  const v = new DataView(buf)
  const u16 = (at: number) => v.getUint16(at, true)
  const u32 = (at: number) => v.getUint32(at, true)
  const u64 = (at: number) => Number(v.getBigUint64(at, true))
  const last = (sig: number) => {
    for (let at = v.byteLength - 20; at >= 0; at--) if (u32(at) === sig) return at
    throw new Error(
      v.byteLength > 4 && u32(0) === LOCAL
        ? "Corrupted zip: can't find end of central directory"
        : "Can't find end of central directory : is this a zip file ? If it is, see https://stuk.github.io/jszip/documentation/howto/read_zip.html",
    )
  }
  let end = last(END)
  let [size, from] = [u32(end + 12), u32(end + 16)]
  if (size === 0xffffffff || from === 0xffffffff || u16(end + 10) === 0xffff) {
    end = last(END64)
    ;[size, from] = [u64(end + 40), u64(end + 48)]
  }
  // bytes put before the archive shift every offset
  const shift = end - size - from
  const files: Record<string, Entry> = Object.create(null)
  for (let at = from + shift; u32(at) === CENTRAL;) {
    if (u16(at + 8) & 1) throw new Error('Encrypted zip are not supported')
    const method = u16(at + 10)
    let [packed, full, local] = [u32(at + 20), u32(at + 24), u32(at + 42)]
    const dir = (u32(at + 38) & 0x10) > 0
    let extra = at + 46 + u16(at + 28)
    const comment = extra + u16(at + 30)
    at = comment + u16(at + 32)
    for (; extra + 4 < comment; extra += 4 + u16(extra + 2)) {
      if (u16(extra) !== 1) continue
      let wide = extra + 4
      const real = (n: number) => (n === 0xffffffff ? u64((wide += 8) - 8) : n)
      ;[full, packed, local] = [real(full), real(packed), real(local)]
    }
    local += shift
    if (u32(local) !== LOCAL) throw new Error('Corrupted zip or bug: unexpected signature')
    const nameEnd = local + 30 + u16(local + 26)
    const name = utf8.decode(new Uint8Array(buf, local + 30, u16(local + 26)))
    if (method && method !== 8) throw new Error(`Corrupted zip : compression ${method} unknown (inner file : ${name})`)
    const data = new Uint8Array(buf, nameEnd + u16(local + 28), packed)
    files[name] = { dir: dir || name.endsWith('/'), _data: { uncompressedSize: full }, async: (as) => read(data, method === 8, as) }
  }
  return { files, file: (name: string) => (files[name]?.dir === false ? files[name] : null) }
}
// mammoth loads this with require, the others with import
export default { loadAsync }
