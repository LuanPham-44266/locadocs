import encode, { init } from '@jsquash/avif/encode.js'

let ready: Promise<unknown> | undefined

// The page terminates this worker when it is done with it, which frees the wasm heap and pthreads.
onmessage = async (e: MessageEvent<{ px: ImageData; quality: number } | null>) => {
  // No image yet: AVIF was only picked, so load the encoder. reportError reaches the page as onerror.
  if (!e.data) return void (ready ??= init()).catch(reportError)
  try {
    await ready
    const buf = await encode(e.data.px, { quality: e.data.quality })
    postMessage(buf, { transfer: [buf] })
  } catch (err) {
    postMessage(String(err))
  }
}
