<script lang="ts">
  import { navbarMessages as t } from '@slowreader/core'

  import { tabStop } from '../lib/tab-stop.ts'
  import NavbarOther from '../ui/navbar/other.svelte'
  import NavbarSync from '../ui/navbar/sync.svelte'
  import Page from '../ui/page.svelte'
</script>

<Page padding thin title={$t.menu}>
  <div {@attach tabStop()} aria-label={$t.menu} role="menu">
    <NavbarOther />
  </div>
  <NavbarSync />
</Page>
