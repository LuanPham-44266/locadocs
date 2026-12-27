// The .js endings skip the alias in vite.config.ts.
import { BarChart, CandlestickChart, CustomChart, LineChart, PieChart, RadarChart, ScatterChart } from 'echarts/charts.js'
import { AxisPointerComponent, GraphicComponent, GridComponent, LegendComponent, RadarComponent, TitleComponent, TooltipComponent } from 'echarts/components.js'
import { graphic, init, use } from 'echarts/core.js'
import { LabelLayout } from 'echarts/features.js'
import { CanvasRenderer } from 'echarts/renderers.js'

use([
  BarChart,
  CandlestickChart,
  CustomChart,
  LineChart,
  PieChart,
  RadarChart,
  ScatterChart,
  AxisPointerComponent,
  GraphicComponent,
  GridComponent,
  LegendComponent,
  RadarComponent,
  TitleComponent,
  TooltipComponent,
  LabelLayout,
  CanvasRenderer,
])
export { graphic, init }
