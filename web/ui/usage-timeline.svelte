<script lang="ts">
  import {
    commonMessages,
    formatDuration,
    formatShortHour,
    formatTime,
    i18nFormat,
    coachMessages as t,
    type UsageMark,
    type UsagePart
  } from '@slowreader/core'

  let { marks, parts }: { marks: UsageMark[]; parts: UsagePart[] } = $props()

  function describe(part: UsagePart): string {
    let type = $commonMessages[part.type]
    let duration = formatDuration($i18nFormat, (part.to - part.from) / 1000)
    let from = formatTime($i18nFormat, part.from)
    let to = formatTime($i18nFormat, part.to)
    if (from === to) return $t.usagePartAt({ duration, time: from, type })
    return $t.usagePart({ duration, from, to, type })
  }
</script>

<div class="usage-timeline">
  <ol class="usage-timeline_line" aria-label={$t.usageSessions} role="list">
    {#each parts as part, index (index)}
      {let label = $derived(describe(part))}
      <li
        style:--usage-space="{part.spaceAfter}cqi"
        style:--usage-width="max({part.width}cqi, var(--min-size))"
        class={{
          'is-fast': part.type === 'fast',
          'is-slow': part.type === 'slow',
          'usage-timeline_part': true
        }}
        title={label}
      >
        <span class="sr-only">{label}</span>
      </li>
    {/each}
  </ol>
  <div class="usage-timeline_scale" aria-hidden="true">
    <span class="usage-timeline_mark is-start">{$t.usageDayAgo}</span>
    {#each marks as mark (mark.time)}
      <span style:inset-inline-start="{mark.left}%" class="usage-timeline_mark">
        {formatShortHour($i18nFormat, mark.time)}
      </span>
    {/each}
    <span class="usage-timeline_mark is-end">{$t.usageNow}</span>
  </div>
</div>

<style>
  :global {
    .usage-timeline {
      display: flex;
      flex-direction: column;
      gap: 0.375rem;
    }

    .usage-timeline_line {
      container-type: inline-size;
      display: flex;
      flex-direction: row-reverse;
      height: 0.75rem;
      overflow: hidden;
      background: var(--border-color);
      border-radius: var(--base-radius);
    }

    .usage-timeline_part {
      position: relative;
      flex: 0 1 calc(var(--usage-width) + var(--usage-space));
      min-width: var(--usage-width);

      &::before {
        position: absolute;
        inset-block: 0;
        inset-inline-start: 0;
        width: var(--usage-width);
        content: '';
      }

      &.is-slow::before {
        background: var(--usage-slow-color);
      }

      &.is-fast::before {
        background: var(--usage-fast-color);
      }
    }

    .usage-timeline_scale {
      position: relative;
      height: 1lh;
      font: var(--tertiary-font);
      color: var(--secondary-text-color);
    }

    .usage-timeline_mark {
      position: absolute;
      top: 0;
      white-space: nowrap;
      translate: -50% 0;

      &.is-start {
        inset-inline-start: 0;
        translate: none;
      }

      &.is-end {
        inset-inline-end: 0;
        translate: none;
      }
    }
  }
</style>
