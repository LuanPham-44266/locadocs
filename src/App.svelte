<script lang="ts">
  import type { Attachment } from 'svelte/attachments'
  import { tick } from 'svelte'
  import { kindOf } from './kind'
  import { viewers, warmEngine } from './viewers'
  import * as recent from './recent'
  import Home from './Home.svelte'
  import Motif from './Motif.svelte'
  import Wait from './Wait.svelte'
  import { why } from './files'
  import { confetti } from './confetti'
  import { track, uses } from './telemetry'

  // files picked in the static shell before this script loaded
  let { early }: { early: File[] } = $props()

  // the build prerenders this component in Node, where there is no location
  const at = () => globalThis.location?.hash ?? ''
  let hash = $state(at())
  let file = $state<File | null>(null)
  const viewing = $derived(hash === '#view' && !!file)
  let status = $state('')
  let failed = $state(false)
  let dragging = $state(false)
  let printable = $state(false)
  let away = $state(false)
  // decoration, so it stays out of the prerendered page and off the first paint
  let drift = $state(false)
  $effect(() => void (drift = true))
  // the footer's total; plain state, because {#await} alone adds 1.5 KB of runtime to the first load
  let runs = $state<number>()
  uses().then((n) => (runs = n))

  // Starts the viewer chunk fetch the moment a file arrives; a late result for a closed file is cleaned up.
  const show =
    (f: File): Attachment<HTMLElement> =>
    (el) => {
      let closed = false
      let cleanup: void | (() => void)
      let kind = 'none'
      status = 'Loading…'
      failed = false
      printable = false
      kindOf(f)
        .then((k) => {
          if (!k) throw new Error(`Unsupported file: ${f.name}`)
          el.dataset.kind = kind = k
          return viewers[k]()
        })
        .then(async (m) => {
          const c = await m.default(el, f)
          if (!closed) printable = !!m.printable
          return c
        })
        .then((c) => {
          cleanup = c
          if (closed) cleanup?.()
          else {
            status = ''
            track({ kind, ok: true })
            recent.put(f).catch(() => {})
            // a hidden viewer has a 0 width rect, so only a visible load sprinkles
            const r = el.getBoundingClientRect()
            if (r.width) confetti(r.left + r.width / 2, r.top, { n: 24, power: 4, up: 1 })
          }
        })
        .catch((e) => {
          if (closed) return
          status = why(e)
          failed = true
          track({ kind, ok: false })
        })
      return () => {
        closed = true
        cleanup?.()
      }
    }

  // Most opened files are PDFs, the heaviest viewer, so fetch it while the picker or a drag is still open.
  // It is a 3 MB guess, so slow and metered networks wait until a PDF really arrives.
  const warm = () => {
    const net = (navigator as { connection?: { effectiveType: string; saveData: boolean } }).connection
    if (net && (net.saveData || net.effectiveType !== '4g')) return
    warmEngine()
    viewers.pdf().catch(() => {})
  }

  const open = (f?: File) => {
    if (!f) return
    file = f
    location.hash = '#view'
  }
  const close = () => {
    file = null
    location.hash = ''
  }

  // home and viewer cross fade; old browsers just swap
  // diagnostics panel: type its code, tap the logo 23 times, or open #2312
  const diagnostics = () => import('./diag').then((m) => m.open())
  let typed = ''
  let taps = 0
  let lastTap = 0
  if (at() === '#2312') diagnostics()

  const route = () => {
    if (location.hash === '#2312') diagnostics()
    const swap = () => {
      hash = location.hash
      return tick()
    }
    if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) swap()
    // a 2nd change cancels the fade of the 1st, which is fine: only `ready` fails then, errors of `swap` still show
    else document.startViewTransition(swap).ready.catch(() => {})
  }
</script>

<svelte:window
  onhashchange={route}
  onkeydown={(e) => {
    if ((e.target as Element).closest('input, select, textarea')) return
    typed = (typed + e.key).slice(-3).toLowerCase()
    if (typed === 'nhi') diagnostics()
  }}
  ondragover={(e) => {
    e.preventDefault()
    if (!dragging && e.dataTransfer?.items[0]?.type === 'application/pdf') warm()
    dragging = true
  }}
  ondragleave={(e) => {
    if (!e.relatedTarget) dragging = false
  }}
  ondrop={(e) => {
    e.preventDefault()
    dragging = false
    if (e.dataTransfer?.files.length) confetti(e.clientX, e.clientY)
    // Home takes drops into its list; the viewer swaps to the dropped file.
    if (viewing) open(e.dataTransfer?.files[0])
  }}
/>
<svelte:document onvisibilitychange={() => (away = document.hidden)} />

<div class="fx float" class:away aria-hidden="true">
  {#each drift ? (['berry', 'bow', 'heart', 'berry', 'heart', 'bow', 'berry', 'heart'] as const) : [] as m, i}<span style:--i={i}>
      <Motif name={m} />
    </span>{/each}
</div>

<header class:viewing>
  <a
    class="logo"
    href="/"
    onclick={(e) => {
      e.preventDefault()
      taps = e.timeStamp - lastTap < 1500 ? taps + 1 : 1
      lastTap = e.timeStamp
      if (taps === 23) diagnostics()
      close()
    }}
  >
    <Motif name="berry" class="brand" /><b>locadocs</b>
  </a>
  {#if viewing && file}
    <span class="name" title={file.name}>{file.name}</span>
    {#if printable}<button class="btn quiet" onclick={() => window.print()}>Print / PDF</button>{/if}
    <label class="btn quiet">
      Open<input
        class="sr"
        type="file"
        onclick={warm}
        onchange={(e) => {
          open(e.currentTarget.files?.[0])
          e.currentTarget.value = ''
        }}
      />
    </label>
    <button class="btn" onclick={close}>Close</button>
  {:else}
    <span class="grow"></span>
  {/if}
  <a class="ico" href="https://github.com/k1enn/locadocs" target="_blank" rel="noopener noreferrer" aria-label="locadocs on GitHub" title="GitHub">
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <path
        fill="currentColor"
        d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"
      />
    </svg>
  </a>
  <a class="ico" href="https://k1en.me" target="_blank" rel="noopener noreferrer" aria-label="Author website" title="k1en.me">
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </svg>
  </a>
</header>

<!-- both stay mounted, so viewing a file keeps the list and closing keeps the viewer state cheap -->
{#key file}
  {#if file}
    <main class="sheet" hidden={!viewing} {@attach show(file)}></main>
  {/if}
{/key}
{#if viewing}
  <div class="over" role="status">
    {#if status}<Wait {failed}>{status}</Wait>{/if}
  </div>
{/if}
<Home {early} {dragging} active={!viewing} onview={open} />

<footer>
  <p>
    {#if runs != null}Thank you for <b>{runs.toLocaleString()}</b> conversion{runs === 1 ? '' : 's'} ♡{:else}made with love{/if}
  </p>
  <p class="small">
    <a href="https://github.com/k1enn/locadocs" target="_blank" rel="noopener noreferrer">GitHub</a> ♡
    <a href="https://k1en.me" target="_blank" rel="noopener noreferrer">k1en.me</a>
  </p>
</footer>

<style>
  .name {
    flex: 1 1 2rem;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--cocoa-soft);
  }
  /* sits over the blank sheet; viewers own everything inside it */
  .over {
    position: fixed;
    inset: 30% 14px auto;
    pointer-events: none;
  }

  main {
    min-height: 0;
    overflow: auto;
    padding: 24px 28px;
    border: 2px solid var(--pink-100);
  }
  /* page viewers paint their own white pages, so give them a tinted edge to edge canvas */
  main:global(:is([data-kind='pdf'], [data-kind='pptx'], [data-kind='docx'])) {
    padding: 0;
    background: var(--pink-50);
  }
  main > :global(:first-child) {
    margin-top: 0;
  }
  /* prose keeps a readable line, the same width as the exported HTML */
  main:global([data-kind='md']) {
    padding-inline: max(28px, calc(50% - 23rem));
  }
  @media (max-width: 640px) {
    main,
    main:global([data-kind='md']) {
      padding: 18px 16px;
    }
  }

  .float :global(.motif) {
    display: block;
  }

  /* z-index -1 paints above the body gingham but under every sheet */
  .float {
    z-index: -1;
  }
  .float span {
    position: absolute;
    top: 0;
    left: calc(var(--i) * 12% + 3%);
    font-size: 1.2rem;
    opacity: 0.4;
    animation: drift calc(18s + var(--i) * 2.5s) linear calc(var(--i) * -4.3s) infinite;
  }
  .float span:nth-child(odd) {
    font-size: 1.8rem;
    opacity: 0.3;
  }
  .away span {
    animation-play-state: paused;
  }
  @keyframes drift {
    from {
      transform: translate(0, 105vh) rotate(-12deg);
    }
    50% {
      transform: translate(28px, 45vh) rotate(12deg);
    }
    to {
      transform: translate(0, -10vh) rotate(-12deg);
    }
  }

  /* viewer output we lay out ourselves; Word, PowerPoint and PDF pages keep the look of the file */
  main:global(:where(:not([data-kind='docx'], [data-kind='pptx'], [data-kind='pdf']))) :global(:is(h1, h2, h3)) {
    color: var(--berry-ink);
    line-height: 1.3;
  }
  main:global(:where(:not([data-kind='docx'], [data-kind='pptx'], [data-kind='pdf']))) :global(h2:not(:first-child)) {
    margin-top: 2rem;
  }
  main:global(:where(:not([data-kind='docx'], [data-kind='pptx'], [data-kind='pdf']))) :global(pre),
  main:global(:where(:not([data-kind='docx'], [data-kind='pptx'], [data-kind='pdf']))) :global(code) {
    font-family: ui-monospace, monospace;
    font-size: 0.9em;
  }
  main:global(:where(:not([data-kind='docx'], [data-kind='pptx'], [data-kind='pdf']))) :global(pre) {
    margin: 0;
    padding: 1rem 1.2rem;
    border-radius: 14px;
    background: var(--mint);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  main:global(:where(:not([data-kind='docx'], [data-kind='pptx'], [data-kind='pdf']))) :global(:not(pre) > code) {
    padding: 0.1em 0.4em;
    border-radius: 6px;
    background: var(--pink-50);
  }
  main:global(:where(:not([data-kind='docx'], [data-kind='pptx'], [data-kind='pdf']))) :global(blockquote) {
    margin: 1rem 0;
    padding: 0.2rem 1.2rem;
    border: 2px solid var(--pink-100);
    background: var(--pink-50);
    border-radius: 14px;
  }
  main:global(:where(:not([data-kind='docx'], [data-kind='pptx'], [data-kind='pdf']))) :global(img) {
    max-width: 100%;
    border-radius: 12px;
  }
  main:global(:where(:not([data-kind='docx'], [data-kind='pptx'], [data-kind='pdf']))) :global(hr) {
    border: 0;
    border-top: 2px dotted var(--pink-200);
  }
  main:global(:where(:not([data-kind='docx'], [data-kind='pptx'], [data-kind='pdf']))) :global(table) {
    border-collapse: collapse;
    font-size: 0.92rem;
    font-variant-numeric: tabular-nums;
  }
  main > :global(table:not(:first-child)) {
    margin-top: 1rem;
  }
  main:global(:where(:not([data-kind='docx'], [data-kind='pptx'], [data-kind='pdf']))) :global(:is(th, td)) {
    padding: 4px 10px;
    border: 1px solid var(--pink-100);
  }
  /* Markdown tables have a real head; CSV and Excel ones use their first row */
  main:global(:where(:not([data-kind='docx'], [data-kind='pptx'], [data-kind='pdf']))) :global(:is(th, table:not(:has(th)) tr:first-child td)) {
    position: sticky;
    top: 0;
    background: var(--pink-100);
    font-weight: 700;
  }
  main:global(:where(:not([data-kind='docx'], [data-kind='pptx'], [data-kind='pdf']))) :global(tr:nth-child(2n + 3) td) {
    background: var(--cream);
  }
  main:global(:where(:not([data-kind='docx'], [data-kind='pptx'], [data-kind='pdf']))) :global(caption) {
    caption-side: bottom;
    padding-top: 0.5rem;
    color: var(--cocoa-soft);
  }
  main :global(.docx-wrapper) {
    background: transparent;
  }
  main :global(.docx-wrapper > section.docx) {
    border-radius: 8px;
    box-shadow: var(--shadow);
  }
</style>
