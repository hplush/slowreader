<script lang="ts">
  import {
    mdiAlertCircleOutline,
    mdiArrowDown,
    mdiArrowUp,
    mdiCheckCircleOutline,
    mdiChevronDown,
    mdiContentSave,
    mdiFire,
    mdiFood,
    mdiHelpCircleOutline,
    mdiScriptTextOutline,
    mdiTrashCanOutline
  } from '@mdi/js'
  import {
    type FilterPopup,
    getPopupId,
    organizeMessages as organize,
    router,
    filtersMessages as t
  } from '@slowreader/core'

  import { getPopupHash } from '../stores/url-router.ts'
  import Announce from '../ui/announce.svelte'
  import Button from '../ui/button.svelte'
  import Form from '../ui/form.svelte'
  import Icon from '../ui/icon.svelte'
  import Links from '../ui/links.svelte'
  import Popup from '../ui/popup.svelte'
  import Radio from '../ui/radio.svelte'
  import Stack from '../ui/stack.svelte'
  import Textarea from '../ui/textarea.svelte'

  let { popup }: { popup: FilterPopup } = $props()
  let {
    action,
    canSave,
    changes,
    check,
    focused,
    place,
    query,
    queryError,
    reacted,
    saving
  } = $derived(popup)

  let moved = $state(false)

  const TONE_ICONS = {
    bad: mdiAlertCircleOutline,
    good: mdiCheckCircleOutline,
    unknown: mdiHelpCircleOutline
  }
</script>

<Popup id={getPopupId(popup.name, popup.param)}>
  {#snippet header(iconsOnly)}
    {#if $place && $place.count > 1}
      <Stack gap="none" row width="auto">
        <Button
          disabled={$place.number === 1}
          icon={mdiArrowUp}
          joined="start"
          onclick={() => {
            moved = true
            popup.moveUp()
          }}
          size="icon"
          variant="toolbar"
        >
          {$t.moveUp($place)}
        </Button>
        <Button
          disabled={$place.number === $place.count}
          icon={mdiArrowDown}
          joined="end"
          onclick={() => {
            moved = true
            popup.moveDown()
          }}
          size="icon"
          variant="toolbar"
        >
          {$t.moveDown($place)}
        </Button>
      </Stack>
      <Announce text={moved ? $t.moved($place) : ''} />
    {/if}
    {#if popup.exists}
      <Button
        color="dangerous"
        icon={mdiTrashCanOutline}
        onclick={popup.remove}
        size={iconsOnly ? 'icon' : undefined}
        variant="toolbar"
      >
        {$t.deleteFilter}
      </Button>
    {/if}
  {/snippet}
  <Stack gap="l">
    <Form loading={$saving} onsubmit={popup.save}>
      <Stack gap="l">
        <Textarea
          error={$queryError}
          font="mono"
          label={$t.query}
          onblur={() => {
            focused.set(false)
          }}
          onfocus={() => {
            focused.set(true)
          }}
          oninput={value => {
            query.set(value)
          }}
          onsubmit={popup.save}
          placeholder={'"erid" or "#ad"'}
          spellcheck="false"
          value={$query}
        >
          {#snippet action()}
            <Button
              href="/docs/filters"
              icon={mdiScriptTextOutline}
              size="pill"
              target="_blank"
              variant="secondary"
            >
              {$t.help}
            </Button>
          {/snippet}
        </Textarea>
        <div class="filter-popup_actions">
          <div class="filter-popup_action">
            <Radio
              label={$t.action}
              onchange={value => {
                action.set(value)
              }}
              size="wide"
              value={$action}
              values={[
                ['delete', $t.delete, mdiTrashCanOutline],
                ['slow', $organize.slow, mdiFire],
                ['fast', $organize.fast, mdiFood]
              ]}
            />
          </div>
          <div class="filter-popup_save">
            <Button
              disabled={!$canSave}
              icon={mdiContentSave}
              loader={$saving}
              type="submit"
              variant="main"
            >
              {$t.save}
            </Button>
          </div>
        </div>
      </Stack>
    </Form>
    {#if $check.length > 0}
      <Stack gap="s">
        <ul class="filter-popup_check">
          {#each $check as line (line.text)}
            <li
              class={{
                'filter-popup_line': true,
                'is-bad': line.tone === 'bad',
                'is-good': line.tone === 'good'
              }}
            >
              <Icon path={TONE_ICONS[line.tone]} />
              {line.text}
            </li>
          {/each}
        </ul>
        <Links
          id="filter-reacted-posts"
          anchor="post"
          links={$reacted.posts.map(post => ({
            controls: getPopupId('post', post.param),
            hint: post.hint,
            href: getPopupHash($router, 'post', post.param),
            id: post.id,
            item: post,
            variant: post.tone === 'bad' ? 'dangerous' : 'normal'
          }))}
        >
          {#snippet item(post)}
            {post.title}
          {/snippet}
        </Links>
        {#if $reacted.hasMore}
          <Button
            icon={mdiChevronDown}
            onclick={popup.showMoreReacted}
            size="wide"
          >
            {$organize.morePosts}
          </Button>
        {/if}
      </Stack>
    {/if}
    {#each $changes as group (group.action)}
      <Stack gap="s">
        <p>{group.text}</p>
        <Links
          id={`filter-${group.action}-posts`}
          anchor="post"
          links={group.posts.map(post => ({
            controls: getPopupId('post', post.param),
            href: getPopupHash($router, 'post', post.param),
            id: post.id,
            item: post,
            reading: group.action === 'delete' ? undefined : group.action,
            variant: group.action === 'delete' ? 'dangerous' : 'normal'
          }))}
        >
          {#snippet item(post)}
            {post.title}
          {/snippet}
        </Links>
        {#if group.hasMore}
          <Button
            icon={mdiChevronDown}
            onclick={() => {
              popup.showMore(group.action)
            }}
            size="wide"
          >
            {$organize.morePosts}
          </Button>
        {/if}
      </Stack>
    {/each}
  </Stack>
</Popup>

<style>
  :global {
    .filter-popup_actions {
      display: flex;
      flex-wrap: wrap;
      gap: 1rem;
      align-items: end;
      width: stretch;
    }

    .filter-popup_action {
      min-width: 0;
    }

    .filter-popup_save {
      margin-inline-start: auto;
    }

    .filter-popup_check {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      list-style: none;
    }

    .filter-popup_line {
      display: flex;
      gap: 0.5rem;
      align-items: center;
      color: var(--secondary-text-color);

      &.is-bad {
        color: var(--dangerous-text-color);
      }

      &.is-good {
        color: var(--success-text-color);
      }
    }
  }
</style>
