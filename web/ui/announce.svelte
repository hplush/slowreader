<script lang="ts">
  let { repeat, text }: { repeat?: object; text: string } = $props()
</script>

<div class="sr-only" aria-live="polite" role="status">
  <!-- Screen reader is silent if the next text is the same -->
  {#key repeat}{text}{/key}
</div>
