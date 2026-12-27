import type * as E from 'echarts/core.js'

// The PowerPoint renderer imports all of echarts up front, but only a deck with a chart needs it.
// vite.config.ts points those imports here, so the other decks skip 210 KB. Every name the renderer imports must exist in this file.
export let init: typeof E.init
export let graphic: typeof E.graphic
export const loadCharts = async () => void ({ init, graphic } = await import('./echarts.real'))
// echarts.real.ts registers the parts
export const use = () => {}
export const [BarChart, CandlestickChart, CustomChart, LineChart, PieChart, RadarChart, ScatterChart]: undefined[] = []
export const [AxisPointerComponent, GraphicComponent, GridComponent, LegendComponent, RadarComponent, TitleComponent, TooltipComponent]: undefined[] = []
export const [LabelLayout, CanvasRenderer]: undefined[] = []
