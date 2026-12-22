<script lang="ts">
  import {
    mdiChartBar,
    mdiFilterPlusOutline,
    mdiFire,
    mdiFood,
    mdiHeadHeartOutline,
    mdiLightbulbOnOutline,
    mdiThumbDown,
    mdiThumbUp,
    mdiTrashCanOutline
  } from '@mdi/js'
  import {
    coachMessages,
    commonMessages,
    organizeMessages,
    type SuggestionsPage,
    suggestionsMessages as t,
    trackUsage
  } from '@slowreader/core'

  import { getURL } from '../stores/url-router.ts'
  import Button from '../ui/button.svelte'
  import Feeds from '../ui/feeds.svelte'
  import IconedText from '../ui/iconed-text.svelte'
  import Note from '../ui/note.svelte'
  import PageIcon from '../ui/page-icon.svelte'
  import Page from '../ui/page.svelte'
  import Select from '../ui/select.svelte'
  import Stack from '../ui/stack.svelte'
  import Title from '../ui/title.svelte'

  let { page }: { page: SuggestionsPage } = $props()

  let { categories, groups, opened, params, readings, stats } = $derived(page)
  let category = $derived(params.category)
</script>

<Page padding title={[$t.title, $organizeMessages.feedsTitle]}>
  <Stack gap="xl">
    <Stack gap="l">
      <p>
        {#each
          $t.description.split(/\{(likes|dislikes)\}/) as part, index (index)
        }
          {#if index % 2 === 0}
            {part}
          {:else if part === 'likes'}
            <IconedText color="success" icon={mdiThumbUp}>
              {$t.likes}
            </IconedText>
          {:else}
            <IconedText color="dangerous" icon={mdiThumbDown}>
              {$t.dislikes}
            </IconedText>
          {/if}
        {/each}
      </p>
      {#if !$trackUsage}
        <Note icon={mdiChartBar} variant="warning">
          {$t.statsOff}
          <Button href={getURL('coach')} icon={mdiHeadHeartOutline}>
            {$coachMessages.usageTurnOn}
          </Button>
        </Note>
      {/if}
      <Select
        label={$commonMessages.category}
        onchange={page.setCategory}
        value={$category ?? ''}
        values={$categories}
      />
    </Stack>
    {#if $groups.length === 0}
      <Stack align="center">
        <PageIcon path={mdiLightbulbOnOutline}>{$t.empty}</PageIcon>
      </Stack>
    {:else}
      <Stack gap="xl" role="menu">
        {#each $groups as [action, feeds] (action)}
          <Stack>
            <Stack controls={`${action}-feeds`} gap="xs" role="menuitem">
              <Title
                icon={
                  {
                    filter: mdiFilterPlusOutline,
                    toFun: mdiFood,
                    toUseful: mdiFire,
                    unfollow: mdiTrashCanOutline
                  }[action]
                }
              >
                {$t[action]}
              </Title>
              <p>{$t[`${action}Why`]}</p>
            </Stack>
            <Feeds
              id={`${action}-feeds`}
              current={$opened}
              list={feeds}
              readings={$readings}
              stats={$stats}
            />
          </Stack>
        {/each}
      </Stack>
    {/if}
  </Stack>
</Page>
