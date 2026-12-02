<script lang="ts">
  import { coachMessages as t, type UsageCategory } from '@slowreader/core'

  import UsageBar from './usage-bar.svelte'

  let { categories }: { categories: readonly UsageCategory[] } = $props()
</script>

{#if categories.length > 0}
  <div class="usage-categories">
    <ul
      class="usage-categories_list"
      aria-label={$t.usageCategories}
      role="list"
    >
      {#each categories as category (category.id)}
        <li>
          <div class="usage-categories_title">
            <span class="usage-categories_name">{category.title}</span>
            <span>{category.perDay}</span>
          </div>
          <UsageBar parts={category.parts} />
        </li>
      {/each}
    </ul>
    <p class="usage-categories_period">{$t.usageWeek}</p>
  </div>
{/if}

<style>
  :global {
    .usage-categories {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }

    .usage-categories_list {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }

    .usage-categories_period {
      font: var(--secondary-font);
      color: var(--secondary-text-color);
    }

    .usage-categories_title {
      display: flex;
      gap: 0.5rem;
      justify-content: space-between;
      font: var(--secondary-font);
      color: var(--secondary-text-color);
    }

    .usage-categories_name {
      flex-shrink: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }
</style>
