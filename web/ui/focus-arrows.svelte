<script lang="ts">
  import ListArrows from './list-arrows.svelte'

  let focused = $state.raw<EventTarget | null>()
</script>

<svelte:document
  onfocusin={event => {
    focused = event.target
  }}
/>

<!-- Browsers update the scroll position of the anchor only in a new element -->
{#key focused}
  <div class="focus-arrows"><ListArrows /></div>
{/key}

<style lang="postcss">
  :global {
    .focus-arrows {
      display: none;

      @supports (anchor-name: --focus) {
        position: fixed;

        /* Out of the screen if the focused block took the anchor name away */
        inset-inline-start: calc(anchor(end, 100vw) + 0.125rem);
        top: anchor(center, 0);
        z-index: 30;
        display: block;
        pointer-events: none;
        position-anchor: --focus;
        translate: 0 -50%;

        @media (--mobile) {
          inset-inline: auto calc(anchor(end, -100vw) - 0.1875rem);
        }
      }
    }
  }
</style>
