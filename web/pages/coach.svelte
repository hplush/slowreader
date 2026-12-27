<script lang="ts">
  import { mdiCellphoneLock, mdiChartBar, mdiScaleBalance } from '@mdi/js'
  import {
    type CoachPage,
    formatDuration,
    formatHour,
    getPopupId,
    i18nFormat,
    remindUseful,
    router,
    settingsMessages,
    showUsageBalance,
    solveNightTask,
    coachMessages as t,
    themeWarmth,
    trackUsage
  } from '@slowreader/core'

  import { getPopupHash } from '../stores/url-router.ts'
  import Button from '../ui/button.svelte'
  import Card from '../ui/card.svelte'
  import NightTask from '../ui/night-task.svelte'
  import Note from '../ui/note.svelte'
  import Page from '../ui/page.svelte'
  import Radio from '../ui/radio.svelte'
  import ReadingNumbers from '../ui/reading-numbers.svelte'
  import Select from '../ui/select.svelte'
  import Stack from '../ui/stack.svelte'
  import Switch from '../ui/switch.svelte'
  import Title from '../ui/title.svelte'
  import UsageTimeline from '../ui/usage-timeline.svelte'
  import { isIos } from '../wrapper/ios.ts'

  let { page }: { page: CoachPage } = $props()
  let {
    locked,
    nightLockEnabled,
    nightLockFrom,
    nightLockTo,
    usageSum,
    usageTimeline
  } = $derived(page)

  let hours = $derived(
    Array.from({ length: 24 }, (_, hour): [string, string] => [
      String(hour),
      formatHour($i18nFormat, hour)
    ])
  )
</script>

<Page padding thin title={[$t.pageTitle, $settingsMessages.commonTitle]}>
  <Stack gap="xl">
    <Card width="stretch">
      <Stack gap="m">
        <Switch
          label={$t.usageTitle}
          note={$t.usageNote}
          store={trackUsage}
          variant="title"
        />
        {#if $trackUsage}
          <Stack align="stretch" gap="l">
            <Stack align="stretch" gap="s">
              <ReadingNumbers
                fast={formatDuration($i18nFormat, $usageSum.fast)}
                legend
                slow={formatDuration($i18nFormat, $usageSum.slow)}
              />
              <UsageTimeline
                marks={$usageTimeline.marks}
                parts={$usageTimeline.parts}
              />
            </Stack>
            <Button
              aria-controls={getPopupId('usage', '1')}
              href={getPopupHash($router, 'usage', '1')}
              icon={mdiChartBar}
              size="wide"
            >
              {$t.usageCategories}
            </Button>
          </Stack>
          {#if !$isIos}
            <Switch
              icon={mdiScaleBalance}
              label={$t.showBalance}
              note={$t.showBalanceNote}
              store={showUsageBalance}
            />
          {/if}
        {/if}
      </Stack>
    </Card>
    <Card width="stretch">
      <Stack gap="m">
        <Switch
          disabled={$locked.locked}
          label={$t.nightLock}
          note={$t.nightLockNote}
          store={nightLockEnabled}
          variant="title"
        />
        {#if $locked.locked}
          <Stack align="center" gap="l">
            {$t.settingsLocked({
              time: formatHour($i18nFormat, $locked.until)
            })}
            <NightTask
              onsolve={solveNightTask}
              task={$locked.task}
              wrong={$locked.wrong}
            />
          </Stack>
        {:else if $nightLockEnabled}
          <Stack row>
            <Select
              label={$t.from}
              onchange={value => {
                page.changeNightLockFrom(Number(value))
              }}
              value={String($nightLockFrom)}
              values={hours}
            />
            <Select
              label={$t.to}
              onchange={value => {
                page.changeNightLockTo(Number(value))
              }}
              value={String($nightLockTo)}
              values={hours}
            />
          </Stack>
        {/if}
        {#if $isIos}
          <Note icon={mdiCellphoneLock} variant="neutral">
            {$t.focusLockNote}
          </Note>
        {/if}
      </Stack>
    </Card>
    <Card width="stretch">
      <Stack gap="m">
        <Stack gap="s">
          <Title>{$t.themeWarmth}</Title>
          {$t.themeWarmthNote}
        </Stack>
        <Radio
          label={$t.themeWarmth}
          labelless
          onchange={value => {
            themeWarmth.set(value)
          }}
          size="wide"
          value={$themeWarmth}
          values={[
            ['warm', $t.themeWarmthWarm],
            ['auto', $t.themeWarmthAuto],
            ['neutral', $t.themeWarmthNeutral]
          ]}
        />
      </Stack>
    </Card>
    <Card width="stretch">
      <Switch
        label={$t.remindUseful}
        note={$t.remindUsefulNote}
        store={remindUseful}
        variant="title"
      />
    </Card>
  </Stack>
</Page>
