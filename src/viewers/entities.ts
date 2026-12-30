// Stands in for the entities package in markdown-it, see the alias in vite.config.ts: the browser already knows every name, so its 15 KB table can go.
const el = document.createElement('textarea')

// markdown-it passes 1 whole "&name;". A name that only starts like a known one ("&ampx;") must stay as it is, and the browser leaves its end behind.
export const decodeHTMLStrict = (s: string) => {
  el.innerHTML = s
  return el.value.length > 1 && el.value.endsWith(';') ? s : el.value
}
