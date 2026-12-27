<script lang="ts" module>
  import {
    autoplayVideos,
    markReadOn,
    newFeedPosts,
    openLinksInApp,
    openWarnings,
    removeTrackers,
    saveDataMode,
    showReadFeeds
  } from '@slowreader/core'
  import { defineMeta } from '@storybook/svelte'

  import PostsPage from '../../pages/posts.svelte'
  import { hasInAppBrowser } from '../../stores/links.ts'
  import Scene from '../scene.svelte'

  let { Story } = defineMeta({
    component: PostsPage,
    title: 'Pages/Posts'
  })
</script>

<Story name="Base" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    accounts={[{ service: 'telegram' }]}
    oninit={() => {
      markReadOn.set('none')
      newFeedPosts.set(0)
      openWarnings.set(true)
      removeTrackers.set(false)
      showReadFeeds.set(true)
      autoplayVideos.set('free')
      hasInAppBrowser.set(true)
      openLinksInApp.set(['telegram'])
    }}
    route="posts"
  >
    <PostsPage />
  </Scene>
</Story>

<Story name="Unknown Network" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    network="unknown"
    oninit={() => {
      autoplayVideos.set('always')
      saveDataMode.set('on')
      hasInAppBrowser.set(false)
      openLinksInApp.set([])
    }}
    route="posts"
  >
    <PostsPage />
  </Scene>
</Story>

<Story
  name="iOS"
  asChild
  globals={{ viewport: { value: 'mobile2' } }}
  parameters={{ layout: 'fullscreen' }}
>
  <Scene platform="ios" route="posts">
    <PostsPage />
  </Scene>
</Story>
