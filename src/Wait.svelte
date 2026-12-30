<script lang="ts">
  import type { Snippet } from 'svelte'
  import Motif from './Motif.svelte'

  let { failed = false, children }: { failed?: boolean; children: Snippet } = $props()
</script>

<div class="wait" class:failed>
  <Motif name="berry" class="hop" />
  <p>{@render children()}</p>
</div>

<style>
  .wait {
    display: grid;
    justify-items: center;
    align-content: center;
    gap: 0.6rem;
    height: 100%;
    padding: 24px;
    text-align: center;
    color: var(--cocoa-soft);
  }
  .wait > :global(.hop) {
    font-size: 56px;
  }
  .failed > :global(.hop) {
    animation: none;
    filter: grayscale(0.7);
    transform: rotate(18deg);
  }
  .failed {
    color: var(--berry-ink);
  }
  p {
    max-width: 26rem;
    margin: 0;
    text-wrap: balance;
    overflow-wrap: anywhere;
  }
</style>
