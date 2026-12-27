<script lang="ts">
  import {
    accountsNeedSignIn,
    menuSlider,
    refreshStatus,
    syncStatusType,
    navbarMessages as t
  } from '@slowreader/core'
  import { onDestroy } from 'svelte'

  import { setIosMenu } from '../../wrapper/ios.ts'

  $effect(() => {
    setIosMenu({
      current: $menuSlider === 'other' ? 'menu' : $menuSlider,
      tabs: [
        { dot: false, name: $t.slow, tab: 'slow' },
        { dot: false, name: $t.fast, tab: 'fast' },
        {
          dot:
            $refreshStatus === 'error' ||
            $refreshStatus === 'refreshingError' ||
            $syncStatusType === 'error' ||
            $accountsNeedSignIn,
          name: $t.menuTab,
          tab: 'menu'
        }
      ],
      visible: true
    })
  })

  onDestroy(() => {
    setIosMenu({ visible: false })
  })
</script>
