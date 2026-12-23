<script lang="ts">
  import {
    mdiCancel,
    mdiCloudSync,
    mdiFilterPlusOutline,
    mdiFire,
    mdiFood,
    mdiPuzzleOutline,
    mdiTrashCanOutline
  } from '@mdi/js'
  import {
    cloudMessages,
    type CoachRow,
    deadFeedsMessages,
    filtersMessages,
    getCoachRows,
    getPopupId,
    organizeMessages,
    postMessages,
    type ReaderPost,
    router,
    type SuggestionAction,
    suggestionsMessages,
    coachMessages as t
  } from '@slowreader/core'

  import { getPopupHash, getURL } from '../../stores/url-router.ts'
  import Announce from '../announce.svelte'
  import Button from '../button.svelte'
  import Error from '../error.svelte'
  import PostOpenNote from './open-note.svelte'

  let {
    post,
    title
  }: {
    post: Pick<ReaderPost, 'id' | 'loaderData' | 'publishedAt'>
    title?: string
  } = $props()

  let coach = $derived(getCoachRows(post))
  let { busy, error, rows } = $derived(coach)

  let pressed = $state<{ id: string; kind: 'keep' | 'move' | 'unfollow' }>()
  let announce = $state('')

  function nameId(row: CoachRow): string {
    return `post-coach-${post.id}-${row.id}`
  }

  function press(row: CoachRow, kind: 'keep' | 'move' | 'unfollow'): void {
    pressed = { id: row.id, kind }
    void coach[kind](row.id).finally(() => {
      if ($error) pressed = undefined
    })
  }

  function unfollow(row: CoachRow): void {
    let text = row.finalUnfollow
      ? $organizeMessages.deleteFinalConform
      : $organizeMessages.deleteConform
    if (confirm(text)) press(row, 'unfollow')
  }

  // Buttons disappear after the press, so the focus goes to the same row
  $effect(() => {
    if (!('groups' in $rows) || !pressed) return
    let id = pressed.id
    let done = $rows.groups
      .flatMap(([, list]) => list)
      .find(row => row.id === id && row.result)
    if (done) {
      announce = done.result!
      pressed = undefined
      document.getElementById(nameId(done))?.focus()
    }
  })
</script>

{#snippet pageLink(text: string, page: 'deadFeeds' | 'suggestions')}
  {let [before, after] = $derived(text.split('{page}'))}
  {before}<a class="post-coach_link" href={getURL(page)}>
    {page === 'suggestions'
      ? $suggestionsMessages.title
      : $deadFeedsMessages.title}
  </a>{after}
{/snippet}

{#snippet feedRow(row: CoachRow, advice: 'dead' | SuggestionAction)}
  <li class="post-coach_row">
    {#if row.feed}
      <a
        id={nameId(row)}
        class="post-coach_feed post-coach_link"
        aria-controls={getPopupId('feed', row.feed.url)}
        aria-haspopup="dialog"
        href={getPopupHash($router, 'feed', row.feed.url)}
      >
        {row.title}
      </a>
    {:else}
      <span id={nameId(row)} class="post-coach_feed" tabindex="-1">
        {row.title}
      </span>
    {/if}
    {#if row.result}
      <span class="post-coach_result">{row.result}</span>
    {:else if 'loading' in $rows && !$rows.loading}
      <span class="post-coach_buttons">
        {#if advice === 'unfollow' || advice === 'dead'}
          <Button
            aria-label={`${$organizeMessages.unfollow} ${row.title}`}
            color="dangerous"
            disabled={$busy === row.id}
            icon={mdiTrashCanOutline}
            loader={$busy === row.id && pressed?.kind === 'unfollow'}
            onclick={() => {
              unfollow(row)
            }}
          >
            {$organizeMessages.unfollow}
          </Button>
        {:else if advice === 'filter'}
          <Button
            aria-controls={getPopupId('filter', `new:feed:${row.id}`)}
            aria-haspopup="dialog"
            aria-label={`${$filtersMessages.add} ${row.title}`}
            href={getPopupHash($router, 'filter', `new:feed:${row.id}`)}
            icon={mdiFilterPlusOutline}
          >
            {$filtersMessages.add}
          </Button>
        {:else}
          <Button
            aria-label={`${$suggestionsMessages.move} ${row.title}`}
            disabled={$busy === row.id}
            icon={advice === 'toUseful' ? mdiFire : mdiFood}
            loader={$busy === row.id && pressed?.kind === 'move'}
            onclick={() => {
              press(row, 'move')
            }}
          >
            {$suggestionsMessages.move}
          </Button>
        {/if}
        <Button
          aria-label={`${$suggestionsMessages.keep} ${row.title}`}
          disabled={$busy === row.id}
          icon={mdiCancel}
          loader={$busy === row.id && pressed?.kind === 'keep'}
          onclick={() => {
            press(row, 'keep')
          }}
          variant="plain"
        >
          {$suggestionsMessages.keep}
        </Button>
      </span>
    {/if}
  </li>
{/snippet}

<div class="post-coach">
  {#if title}
    <h1 class="post-coach_title">{title}</h1>
  {/if}
  {#if $rows.type === 'unsupported'}
    <PostOpenNote
      icon={mdiPuzzleOutline}
      text={$postMessages.unsupported}
      url={undefined}
      variant="warning"
    />
  {:else if $rows.type === 'localData'}
    <p>{$t.localDataText}</p>
    <div class="post-coach_actions">
      <Button href={getURL('signUp')} icon={mdiCloudSync} variant="main">
        {$cloudMessages.createAccount}
      </Button>
    </div>
  {:else if $rows.type === 'suggestions'}
    <p>{@render pageLink($t.suggestionsText, 'suggestions')}</p>
    {#each $rows.groups as [action, list] (action)}
      <h3 class="post-coach_group">{$suggestionsMessages[action]}</h3>
      <p>{$suggestionsMessages[`${action}Why`]}</p>
      <ul class="post-coach_list">
        {#each list as row (row.id)}
          {@render feedRow(row, action)}
        {/each}
      </ul>
    {/each}
  {:else}
    <p>{$t.deadFeedsText}</p>
    {#each $rows.groups as [reason, list] (reason)}
      <h3 class="post-coach_group">{$deadFeedsMessages[reason]}</h3>
      <ul class="post-coach_list">
        {#each list as row (row.id)}
          {@render feedRow(row, 'dead')}
        {/each}
      </ul>
    {/each}
    {#if $rows.more > 0}
      <p>
        {@render pageLink(
          $t.deadFeedsMore.replace('{count}', String($rows.more)),
          'deadFeeds'
        )}
      </p>
    {/if}
  {/if}
  {#if $error}
    <Error>{$error}</Error>
  {/if}
  <Announce text={announce} />
</div>

<style>
  :global {
    .post-coach {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }

    .post-coach_title {
      font: var(--post-popup-title-font);
    }

    .post-coach_group {
      margin-top: 0.5rem;
      font-weight: var(--semibold-weight);
    }

    .post-coach_list {
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }

    .post-coach_row {
      display: flex;
      flex-wrap: wrap;
      gap: 0.25rem 0.75rem;
      align-items: center;
      justify-content: space-between;
    }

    .post-coach_feed {
      flex-shrink: 1;
      min-width: 0;
      overflow-wrap: anywhere;
    }

    .post-coach_link {
      color: var(--url-color);
      text-decoration: underline;

      &:hover {
        text-decoration: none;
      }
    }

    .post-coach_buttons {
      position: relative;
      z-index: 2;
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem 0.125rem;
      margin-inline-start: auto;
    }

    .post-coach_actions {
      position: relative;
      z-index: 2;
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }

    .post-coach_result {
      margin-inline-start: auto;
      font: var(--secondary-font);
      color: var(--secondary-text-color);
    }
  }
</style>
