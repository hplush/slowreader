<script lang="ts">
  import { mdiArrowLeft } from '@mdi/js'
  import {
    currentPage,
    getLocalePath,
    locale,
    authMessages as t,
    userId
  } from '@slowreader/core'

  import { hasLanding } from '../lib/landing.ts'
  import { isIos } from '../wrapper/ios.ts'
  import Button from './button.svelte'

  let hideMenu = $derived($currentPage.hideMenu)
</script>

{#if hasLanding && !$isIos && (!$userId || $hideMenu)}
  <div class="home-button">
    <Button
      href={getLocalePath($locale, '/')}
      icon={mdiArrowLeft}
      rel="external"
      variant="plain"
    >
      {$t.home}
    </Button>
  </div>
{/if}

<style>
  :global {
    .home-button {
      position: absolute;
      inset-block-start: var(--navbar-padding);
      inset-inline-start: var(--navbar-padding);
    }
  }
</style>
