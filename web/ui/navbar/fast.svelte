<script lang="ts">
  import {
    GENERAL_CATEGORY,
    router,
    commonMessages as t,
    visibleFastMenu
  } from '@slowreader/core'

  import { getURL } from '../../stores/url-router.ts'
  import NavbarItem from './item.svelte'
</script>

<div class="navbar-fast">
  {#each $visibleFastMenu as category (category.id)}
    <NavbarItem
      name={
        category.id === GENERAL_CATEGORY ? $t.generalCategory : category.title
      }
      current={
        $router.route === 'fast' && $router.params.category === category.id
      }
      href={getURL({ params: { category: category.id }, route: 'fast' })}
    />
  {/each}
</div>

<style>
  :global {
    .navbar-fast {
      padding-top: 0.25rem;

      @media (--no-desktop) {
        padding-top: 0.375rem;
      }
    }
  }
</style>
