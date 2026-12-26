<script lang="ts">
  import { mdiPencilOutline, mdiServer } from '@mdi/js'
  import { authMessages as t } from '@slowreader/core'

  import { changeServerUrl, serverDomain } from '../wrapper/android.ts'
  import Button from './button.svelte'
  import Stack from './stack.svelte'
</script>

<Stack align="center" gap="s" justify="center" row>
  {#if $serverDomain === 'slowreader.app'}
    <Button
      href={changeServerUrl}
      icon={mdiServer}
      size="pill"
      variant="secondary"
    >
      {$t.changeServer}
    </Button>
  {:else}
    <span class="change-server_domain">{$serverDomain}</span>
    <Button href={changeServerUrl} icon={mdiPencilOutline} size="icon">
      {$t.changeServer}
    </Button>
  {/if}
</Stack>

<style>
  :global {
    .change-server_domain {
      flex-shrink: 1;
      overflow-wrap: anywhere;
    }
  }
</style>
