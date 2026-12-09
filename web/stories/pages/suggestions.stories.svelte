<script lang="ts" module>
  import {
    currentTime,
    pages,
    type ReactionType,
    trackUsage
  } from '@slowreader/core'
  import { defineMeta } from '@storybook/svelte'

  import SuggestionsPage from '../../pages/suggestions.svelte'
  import Scene from '../scene.svelte'

  let { Story } = defineMeta({
    component: SuggestionsPage,
    title: 'Pages/Suggestions'
  })

  const NOW = Math.round(currentTime() / 1000)

  type Feed = [
    id: string,
    title: string,
    reading: 'fast' | 'slow',
    frequency: number,
    liked: number,
    opened: number,
    disliked: number
  ]

  const FEEDS: Feed[] = [
    ['memes', 'Daily memes', 'fast', 30, 2, 0, 12],
    ['tech', 'Tech news', 'slow', 5, 30, 0, 30],
    [
      'indie',
      'Pneumonoultramicroscopicsilicovolcanoconiosis' +
        'Pneumonoultramicroscopicsilicovolcanoconiosis',
      'fast',
      0.5,
      50,
      0,
      0
    ],
    ['digest', 'Weekly digest', 'slow', 3, 1, 2, 4],
    ...[1, 2, 3, 4, 5, 6].map((i): Feed => {
      return [`friend${i}`, `Friend ${i}`, 'fast', 1, 10, 30, 1]
    }),
    ...[1, 2, 3, 4].map((i): Feed => {
      return [`blog${i}`, `Blog ${i}`, 'slow', 1, 25, 20, 0]
    })
  ]
</script>

<Story name="Empty" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene feeds={[{ createdAt: 1 }]} route="suggestions">
    <SuggestionsPage page={pages.suggestions()} />
  </Scene>
</Story>

{#snippet list(oninit?: () => void)}
  <Scene
    categories={[{ id: 'tech', title: 'Tech' }]}
    feeds={FEEDS.map(([id, title, reading, frequency]) => {
      return { createdAt: 1, frequency, id, reading, title }
    })}
    {oninit}
    reactions={FEEDS.flatMap(([feedId, , , , liked, opened, disliked]) => {
      let types = [
        ...Array<ReactionType>(liked).fill('like'),
        ...Array<ReactionType>(opened).fill('open'),
        ...Array<ReactionType>(disliked).fill('dislike')
      ]
      return types.map((type, i) => {
        return { at: NOW, feedId, id: `${feedId}-${i}`, type }
      })
    })}
    route="suggestions"
    seen={Object.fromEntries(
      FEEDS.map(([id, , , , liked, opened, disliked]) => {
        return [id, (liked + opened + disliked) * 2]
      })
    )}
  >
    <SuggestionsPage page={pages.suggestions()} />
  </Scene>
{/snippet}

<Story name="List" asChild parameters={{ layout: 'fullscreen' }}>
  {@render list()}
</Story>

<Story name="Without Statistics" asChild parameters={{ layout: 'fullscreen' }}>
  {@render list(() => {
    trackUsage.set(false)
  })}
</Story>
