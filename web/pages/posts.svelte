<script lang="ts">
  import {
    mdiAlertOutline,
    mdiCancel,
    mdiCheckboxMultipleMarkedOutline,
    mdiDownloadOff,
    mdiEyeCheckOutline,
    mdiEyeOutline,
    mdiOpenInApp,
    mdiPlayCircleOutline,
    mdiPlusCircleOutline,
    mdiSend,
    mdiShieldCheckOutline,
    mdiSignal,
    mdiWifi
  } from '@mdi/js'
  import {
    addMessages,
    autoplayVideos,
    canDetectNetwork,
    getOpenLinksInAppSwitches,
    markReadOn,
    newFeedPostsOn,
    openWarnings,
    removeTrackers,
    saveData,
    settingsMessages,
    showReadFeeds,
    showSensitiveMedia,
    switchOf,
    postsMessages as t,
    wrapperState
  } from '@slowreader/core'

  import { hasInAppBrowser, openLinksInBrowser } from '../stores/links.ts'
  import { onlyTouch } from '../stores/media-queries.ts'
  import Note from '../ui/note.svelte'
  import Page from '../ui/page.svelte'
  import Radio from '../ui/radio.svelte'
  import Stack from '../ui/stack.svelte'
  import Switch from '../ui/switch.svelte'
  import { isIos } from '../wrapper/ios.ts'

  let autoplayOn = switchOf(autoplayVideos, 'always', 'never')
  let appLinks = getOpenLinksInAppSwitches()
</script>

<Page padding thin title={[$t.pageTitle, $settingsMessages.commonTitle]}>
  <Stack gap="l">
    <Radio
      label={$t.markReadOn}
      onchange={value => {
        markReadOn.set(value)
      }}
      size="wide"
      value={$markReadOn}
      values={[
        ['open', $t.markReadOnOpen, mdiEyeCheckOutline],
        ['none', $t.markReadOnNone, mdiCancel]
      ]}
    />
    <Stack>
      {#if canDetectNetwork()}
        <Radio
          label={$t.autoplayVideos}
          onchange={value => {
            autoplayVideos.set(value)
          }}
          size="wide"
          value={$autoplayVideos}
          values={[
            ['always', $t.autoplayAlways, mdiSignal],
            ['free', $t.autoplayFree, mdiWifi],
            ['never', $t.autoplayNever, mdiCancel]
          ]}
        />
      {:else}
        <Switch
          icon={mdiPlayCircleOutline}
          label={$t.autoplayVideos}
          note={$t.autoplayVideosNote}
          store={autoplayOn}
        />
      {/if}
      {#if $saveData && $autoplayVideos !== 'never'}
        <Note icon={mdiDownloadOff} variant="neutral">
          {$t.autoplaySaveData}
        </Note>
      {/if}
    </Stack>
    <Stack>
      <Switch
        icon={mdiPlusCircleOutline}
        label={$t.newFeedPosts}
        note={$t.newFeedPostsNote}
        store={newFeedPostsOn}
      />
      <Switch
        icon={mdiCheckboxMultipleMarkedOutline}
        label={$t.showReadFeeds}
        note={$t.showReadFeedsNote}
        store={showReadFeeds}
      />
      <Switch
        icon={mdiAlertOutline}
        label={$t.openWarnings}
        note={$t.openWarningsNote}
        store={openWarnings}
      />
      <Switch
        disabled={$isIos}
        icon={mdiEyeOutline}
        label={$t.showSensitiveMedia}
        note={$isIos ? $t.showSensitiveMediaIos : $t.showSensitiveMediaNote}
        store={showSensitiveMedia}
      />
      <Switch
        icon={mdiShieldCheckOutline}
        label={$t.removeTrackers}
        note={$t.removeTrackersNote}
        store={removeTrackers}
      />
      {#if $hasInAppBrowser}
        <Switch
          icon={mdiOpenInApp}
          label={$t.inAppBrowser}
          note={$t.inAppBrowserLimit}
          reverseStore={openLinksInBrowser}
        />
      {/if}
      {#if !$onlyTouch || $wrapperState}
        {#each $appLinks as [name, store] (name)}
          {let service = $derived($addMessages[`${name}Loader`])}
          <Switch
            icon={mdiSend}
            label={$t.openLinksInApp({ service })}
            note={$t.openLinksInAppNote({ service })}
            {store}
          />
        {/each}
      {/if}
    </Stack>
  </Stack>
</Page>
