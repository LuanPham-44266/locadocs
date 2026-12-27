<script lang="ts">
  import { engine } from './pdfium'
  import { why } from '../files'
  import { DocumentGate, Viewer } from '@embedpdf/svelte/runtime'
  import { RenderLayer, renderPlugin } from '@embedpdf/svelte/render'
  import { Stage, stagePlugin } from '@embedpdf/svelte/stage'
  import { interactionPlugin } from '@embedpdf/svelte/interaction'
  import { SelectionClipboard, SelectionLayer, selectionPlugin } from '@embedpdf/svelte/selection'
  import { AnnotationLayer, annotationPlugin } from '@embedpdf/svelte/annotation'
  import { redactionPlugin } from '@embedpdf/svelte/redaction'
  import { pageEditPlugin } from '@embedpdf/svelte/page-edit'
  import { historyPlugin } from '@embedpdf/svelte/history'
  import PdfBar from './PdfBar.svelte'
  import Wait from '../Wait.svelte'

  let { file }: { file: File } = $props()
  const plugins = [
    stagePlugin(),
    renderPlugin(),
    interactionPlugin(),
    selectionPlugin(),
    // each stroke commits at once, so Undo right after drawing removes that stroke.
    annotationPlugin({ tools: [{ id: 'ink', ink: { groupStrokesMs: 0 } }] }),
    redactionPlugin(),
    pageEditPlugin(),
    historyPlugin(),
  ]
  const source = async () => ({ kind: 'bytes' as const, id: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })
</script>

<Viewer {engine} {plugins} initialDocuments={[{ source }]}>
  {#snippet fallback()}<Wait>Getting the PDF tools ready… They are about 3 MB, only the first time.</Wait>{/snippet}
  {#snippet error(e)}<Wait failed>PDF engine failed: {why(e)}</Wait>{/snippet}
  <DocumentGate>
    {#snippet fallback()}<Wait>Opening…</Wait>{/snippet}
    {#snippet locked()}<Wait failed>This PDF is locked with a password, so it cannot be opened here.</Wait>{/snippet}
    {#snippet error(d)}<Wait failed>Cannot open PDF: {d.error.message}</Wait>{/snippet}
    <div class="pdf">
      <PdfBar name={file.name} />
      <Stage style="flex: 1; min-height: 0">
        <RenderLayer />
        <SelectionLayer />
        <AnnotationLayer />
      </Stage>
    </div>
    <SelectionClipboard />
  </DocumentGate>
</Viewer>

<style>
  .pdf {
    display: flex;
    flex-direction: column;
    height: 100%;
  }
</style>
