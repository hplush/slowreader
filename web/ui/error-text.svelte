<script lang="ts">
  import { errorToMessage } from '@slowreader/core'

  let { error }: { error: unknown } = $props()

  let text = $derived(errorToMessage(error))
</script>

{$text}
