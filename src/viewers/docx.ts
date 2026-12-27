import { renderAsync } from 'docx-preview'
import type { Mount } from '.'

const show: Mount = async (el, file) => {
  await renderAsync(file, el)
  // docx-preview never frees the object URLs of its pictures and fonts
  return () => new Set(el.innerHTML.match(/blob:[\w:/.-]+/g)).forEach((u) => URL.revokeObjectURL(u))
}
export default show

export const printable = true
