import Plotly from 'plotly.js-cartesian-dist-min'
import createPlotlyComponent from 'react-plotly.js/factory'
import type { Data, Layout } from 'plotly.js'
import { useTheme } from '../lib/auth'

const Plot = createPlotlyComponent(Plotly)

// Palett: dataviz-oskuse vaikepalett (valideeritud värvipimeduse suhtes).
export const COLORS = {
  light: { s1: '#257de0', s2: '#f47230', s3: '#00b894', pos: '#0aac23', neg: '#dc3c3d', ink: '#191919', ink2: '#666666', grid: '#e7e7e7', axis: '#c2c2c2', muted: '#a3a3a3' },
  dark: { s1: '#338ced', s2: '#e76624', s3: '#00a888', pos: '#0aac23', neg: '#dc3c3d', ink: '#efefef', ink2: '#9c9c9c', grid: '#303030', axis: '#474747', muted: '#6b6b6b' },
}

export function useChartColors() {
  const { dark } = useTheme()
  return dark ? COLORS.dark : COLORS.light
}

export function Chart({ data, layout = {}, height = 280 }: { data: Data[]; layout?: Partial<Layout>; height?: number }) {
  const c = useChartColors()
  const axis = {
    gridcolor: c.grid,
    linecolor: c.axis,
    zerolinecolor: c.axis,
    tickfont: { color: c.ink2, size: 11 },
    title: { font: { color: c.ink2, size: 12 } },
    automargin: true,
  }
  const merged: Partial<Layout> = {
    height,
    margin: { l: 8, r: 12, t: 12, b: 8 },
    paper_bgcolor: 'rgba(0,0,0,0)',
    plot_bgcolor: 'rgba(0,0,0,0)',
    font: { family: 'IBM Plex Sans, system-ui, sans-serif', color: c.ink, size: 12 },
    separators: ', ',
    hovermode: 'closest',
    hoverlabel: { font: { family: 'IBM Plex Sans, system-ui, sans-serif', size: 12 } },
    legend: { orientation: 'h', y: 1.12, x: 0, font: { color: c.ink2, size: 11 } },
    bargap: 0.04,
    ...layout,
    xaxis: { ...axis, ...(layout.xaxis ?? {}), title: { ...axis.title, ...((layout.xaxis?.title as object) ?? {}) } },
    yaxis: { ...axis, ...(layout.yaxis ?? {}), title: { ...axis.title, ...((layout.yaxis?.title as object) ?? {}) } },
  }
  return (
    <Plot
      data={data}
      layout={merged}
      config={{ displaylogo: false, responsive: true, modeBarButtonsToRemove: ['select2d', 'lasso2d', 'autoScale2d'] }}
      useResizeHandler
      style={{ width: '100%', height }}
    />
  )
}
