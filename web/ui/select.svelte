<script generics="Value extends string" lang="ts">
  import { mdiChevronDown } from '@mdi/js'
  import { commonMessages as t } from '@slowreader/core'

  import Announce from './announce.svelte'
  import ErrorText from './error-text.svelte'
  import Error from './error.svelte'
  import Icon from './icon.svelte'
  import Label from './label.svelte'
  import Loader from './loader.svelte'

  let {
    error,
    label,
    loading,
    onchange,
    value,
    values
  }: {
    error?: unknown
    label: string
    loading?: boolean
    onchange: (value: Value) => void
    value: Value
    values: readonly [Value, string][]
  } = $props()

  let id = $props.id()

  let pointer = $state(false)

  let current = $derived.by(() => {
    let currentOption = values.find(i => i[0] === value)
    return currentOption ? currentOption[1] : ' '
  })
</script>

<div class="select">
  <Label {id}>{label}</Label>
  <div class={{ 'is-pointer': pointer, 'select_fake': true }}>
    <div class="select_overflow">
      <div class="select_text">{current}</div>
    </div>
    {#if loading}
      <div class="select_loader">
        <Loader delayed track="select" />
      </div>
    {:else}
      <Icon path={mdiChevronDown} />
    {/if}
    <select
      {id}
      class="select_select"
      aria-describedby={error ? `${id}-error` : null}
      onblur={() => {
        if (document.hasFocus()) pointer = false
      }}
      onchange={e => {
        onchange(e.currentTarget.value as Value)
      }}
      onkeydown={() => {
        pointer = false
      }}
      onpointerdown={() => {
        pointer = true
      }}
    >
      {#each values as [key, name] (key)}
        <option selected={value === key} value={key}>{name}</option>
      {/each}
    </select>
  </div>
  {#if loading !== undefined}
    <Announce text={loading ? $t.loading : ''} />
  {/if}
  {#if error}
    <div class="select_error">
      <Error id={`${id}-error`}><ErrorText {error} /></Error>
    </div>
  {/if}
</div>

<style lang="postcss">
  :global {
    .select {
      flex-shrink: 1;
      width: stretch;
      min-width: 0;
    }

    .select_fake {
      position: relative;
      box-sizing: border-box;
      display: flex;
      flex-shrink: 1;
      gap: 0.25rem;
      align-items: center;
      justify-content: space-between;
      height: var(--control-height);
      padding: 0 var(--control-padding);
      overflow: hidden;
      font: var(--control-font);
      background: --tune-background(--field);
      border-radius: var(--base-radius);
      box-shadow: var(--field-shadow);

      &:not(.is-pointer):has(.select_select:focus-visible) {
        @mixin focus;
      }

      &:has(.select_select:open) {
        padding-top: var(--min-size);
        box-shadow: var(--pressed-shadow);
      }
    }

    .select_overflow {
      flex-shrink: 1;
      overflow: hidden;
    }

    .select_text {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .select_loader {
      flex-shrink: 0;
      width: 3rem;
    }

    .select_error {
      margin-top: 0.125rem;
    }

    .select_select {
      position: absolute;
      inset: 0;
      font: revert;
      appearance: none;
      opacity: 0%;
    }
  }
</style>
