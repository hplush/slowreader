<script lang="ts">
  import { mdiAlertOutline, mdiEyeOffOutline, mdiEyeOutline } from '@mdi/js'
  import { openWarnings, postMessages as t } from '@slowreader/core'
  import type { Snippet } from 'svelte'

  import Button from '../button.svelte'
  import FormattedText from '../formatted-text.svelte'
  import Icon from '../icon.svelte'

  let {
    children,
    lang,
    photos,
    warning
  }: {
    children: Snippet<[boolean]>
    lang: null | string | undefined
    photos: boolean
    warning: null | string | undefined
  } = $props()

  let shown = $state(openWarnings.get())
  let clicked = $state(false)
</script>

{#if warning}
  <div class="post-warning">
    <div class="post-warning_text">
      <span class="post-warning_icon">
        <Icon path={mdiAlertOutline} />
      </span>
      <FormattedText html={warning} {lang} simple />
    </div>
    <div class="post-warning_button">
      <Button
        aria-expanded={shown}
        data-photo={photos && !shown ? '' : null}
        icon={shown ? mdiEyeOffOutline : mdiEyeOutline}
        onclick={() => {
          shown = !shown
          clicked = true
        }}
        size="wide"
      >
        {shown ? $t.hideWarning : $t.showWarning}
      </Button>
    </div>
  </div>
{/if}
{#if !warning || shown}
  {@render children(clicked)}
{/if}

<style lang="postcss">
  :global {
    .post-warning {
      position: relative;
      z-index: 2;
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      align-items: flex-start;
      width: stretch;
      padding: 0.25rem;
      border: 0.0625rem solid;
      border-color: --tune-background(--note);
      border-radius: calc(var(--base-radius) + 0.3125rem);

      @mixin background var(--note-warning-background);
    }

    .post-warning_text {
      display: flex;
      flex: 1 1 6rem;
      gap: 0.25rem;
      align-items: center;
      align-self: center;
      padding-inline-start: 0.25rem;
      font: var(--secondary-font);
      line-height: 1.3;
    }

    .post-warning_icon {
      --icon-size: 1.25rem;

      color: --tune-background(--note-icon);
    }

    .post-warning_button {
      display: flex;
      flex: 0 0 8rem;
    }
  }
</style>
