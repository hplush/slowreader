<script lang="ts">
  import { laterCount, router, laterMessages as t } from '@slowreader/core'

  import { PAGE_ICONS } from '../../lib/page-icons.ts'
  import { getURL } from '../../stores/url-router.ts'
  import NavbarItem from './item.svelte'
</script>

<div class="navbar-later">
  <NavbarItem
    name={$t.title}
    current={$router.route === 'later'}
    href={getURL('later')}
    icon={PAGE_ICONS.later}
    number={$laterCount}
  />
</div>

<style>
  :global {
    .navbar-later {
      padding-block: 0.25rem;

      @media (--no-desktop) {
        padding-top: 1.5rem;
      }
    }
  }
</style>
