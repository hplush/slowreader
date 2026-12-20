<script lang="ts">
  import { navbarMessages as t } from '@slowreader/core'

  import NavbarOther from '../ui/navbar/other.svelte'
  import NavbarSync from '../ui/navbar/sync.svelte'
  import Page from '../ui/page.svelte'
</script>

<Page align="center" padding thin title={$t.menu}>
  <NavbarOther />
  <NavbarSync />
</Page>
