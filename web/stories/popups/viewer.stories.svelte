<script lang="ts" module>
  import {
    type Popup,
    popups,
    type PostValue,
    viewerAlt,
    viewerThumbnails
  } from '@slowreader/core'
  import { defineMeta } from '@storybook/addon-svelte-csf'

  import ViewerPopupComponent from '../../popups/viewer.svelte'
  import videoExample from '../assets/example.webm'
  import imgExample from '../assets/long_width_example.avif'
  import emojiExample from '../assets/short_width_example.avif'
  import LoadedPopup from '../loaded-popup.svelte'
  import Scene from '../scene.svelte'

  let { Story } = defineMeta({
    component: ViewerPopupComponent,
    title: 'Popups/Viewer'
  })

  function album(urls: string[], extra: Partial<PostValue> = {}): PostValue[] {
    return [
      {
        feedId: 'feed',
        full: '<p>Album</p>',
        media: urls.map((url, index) => ({
          alt: `Photo ${index + 1}`,
          type: 'image',
          // Album skips the same URL
          url: `${url}#${index}`
        })),
        mediaSizes: urls.map(() => ({ height: 441, width: 700 })),
        ...extra
      } as PostValue
    ]
  }
</script>

<script lang="ts">
  let popup: Popup<'viewer'> | undefined = $state()
</script>

{#snippet viewer()}
  {#if popup}
    <LoadedPopup {popup}>
      {#snippet loaded(loadedPopup)}
        <ViewerPopupComponent popup={loadedPopup} />
      {/snippet}
    </LoadedPopup>
  {/if}
{/snippet}

<Story name="Album" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    feeds={[{ id: 'feed', title: 'Example' }]}
    oninit={() => {
      viewerThumbnails.set(false)
      viewerAlt.set(true)
      popup = popups.viewer('3:id:post-1')
    }}
    posts={album([imgExample, emojiExample, imgExample, imgExample], {
      media: [imgExample, emojiExample, imgExample, imgExample].map(
        (url, index) => ({
          alt:
            index === 2
              ? 'Aerial view of a mountain coast at sunset. ' +
                'A long bay curves to the right, and small towns line ' +
                'the shore under green hills.\nTaken from a plane window.'
              : `Photo ${index + 1}`,
          type: 'image',
          url: `${url}#${index}`
        })
      )
    })}
    route="slow"
  >
    {@render viewer()}
  </Scene>
</Story>

<Story name="Video" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    feeds={[{ id: 'feed', title: 'Example' }]}
    oninit={() => {
      viewerThumbnails.set(true)
      viewerAlt.set(false)
      popup = popups.viewer('2:id:post-1')
    }}
    posts={album([imgExample], {
      media: [
        { alt: 'Photo', type: 'image', url: imgExample },
        { alt: 'Video', poster: imgExample, type: 'video', url: videoExample }
      ],
      mediaSizes: [
        { height: 441, width: 700 },
        { height: 441, width: 700 }
      ]
    })}
    route="slow"
  >
    {@render viewer()}
  </Scene>
</Story>

<Story
  name="Telegram"
  asChild
  globals={{ viewport: { value: 'mobile2' } }}
  parameters={{ layout: 'fullscreen' }}
>
  <Scene
    feeds={[{ id: 'feed', loader: 'telegram', title: 'Channel' }]}
    oninit={() => {
      viewerThumbnails.set(true)
      viewerAlt.set(true)
      popup = popups.viewer('1:id:post-1')
    }}
    posts={album([imgExample, imgExample], {
      media: [
        {
          alt: 'Photo',
          placeholder: emojiExample,
          type: 'image',
          url: 'telegram:1/1'
        },
        { type: 'image', url: 'telegram:1/2' }
      ]
    })}
    route="slow"
  >
    {@render viewer()}
  </Scene>
</Story>

<Story name="Sensitive" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    feeds={[{ id: 'feed', title: 'Example' }]}
    oninit={() => {
      viewerThumbnails.set(true)
      popup = popups.viewer('1:id:post-1')
    }}
    posts={album([imgExample, imgExample], {
      media: [
        { sensitive: true, type: 'image', url: imgExample },
        { sensitive: true, type: 'image', url: `${imgExample}#2` }
      ]
    })}
    route="slow"
  >
    {@render viewer()}
  </Scene>
</Story>

<Story name="Protected" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    feeds={[{ id: 'feed', protected: true, title: 'Protected' }]}
    oninit={() => {
      popup = popups.viewer('1:id:post-1')
    }}
    posts={album([imgExample])}
    route="slow"
  >
    {@render viewer()}
  </Scene>
</Story>
