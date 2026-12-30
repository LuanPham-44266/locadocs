import { PptxViewer, RECOMMENDED_ZIP_LIMITS, buildPresentation, parseZipLazyMedia } from '@aiden0z/pptx-renderer'
import type { Mount } from '.'
import { loadCharts } from './echarts'

// Not printable: slides render windowed (lazy), so print would only catch the visible few; Exact PDF covers it.
const show: Mount = async (el, file) => {
  // the steps of PptxViewer.open, with a stop to fetch the chart library when the deck has a chart
  const zip = await parseZipLazyMedia(await file.arrayBuffer(), RECOMMENDED_ZIP_LIMITS)
  if (zip.charts.size) await loadCharts()
  const v = new PptxViewer(el)
  v.load(buildPresentation(zip, { lazySlides: true }))
  await v.renderList({ windowed: true })
  return () => v.destroy()
}
export default show
