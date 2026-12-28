<script lang="ts">
  import { mdiHandBackLeft } from '@mdi/js'
  import { busy, type BusyValue, commonMessages as t } from '@slowreader/core'

  import Captioned from '../ui/captioned.svelte'
  import Loader from '../ui/loader.svelte'
  import Note from '../ui/note.svelte'

  let operation: BusyValue = $derived($busy || { label: '' })
  let pageLoading = !busy.get()
</script>

{#snippet warning()}
  <Note icon={mdiHandBackLeft} variant="warning">{$t.dontClose}</Note>
{/snippet}

<Captioned
  id="page"
  busy={pageLoading}
  caption={operation.label}
  labelled
  note={operation.blocking ? warning : undefined}
>
  <Loader
    delayed={pageLoading}
    label={operation.label || undefined}
    track="app"
    value={operation.progress}
  />
</Captioned>
