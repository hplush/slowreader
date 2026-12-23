<script lang="ts">
  import type { Snippet } from 'svelte'
  import type { HTMLTextareaAttributes } from 'svelte/elements'

  import Error from './error.svelte'
  import Label from './label.svelte'

  let {
    action,
    error,
    font = 'normal',
    label,
    oninput,
    onsubmit,
    value,
    ...props
  }: {
    action?: Snippet
    error?: string
    font?: 'mono' | 'normal'
    label: string
    oninput: (value: string) => void
    onsubmit?: () => void
    value: string
  } & Omit<HTMLTextareaAttributes, 'oninput' | 'onsubmit' | 'value'> = $props()

  let id = $props.id()
</script>

<div class="textarea">
  <div class="textarea_header">
    <Label {id}>{label}</Label>
    {@render action?.()}
  </div>
  <textarea
    {id}
    class={{ 'is-mono': font === 'mono', 'textarea_field': true }}
    aria-errormessage={error ? `${id}-error` : null}
    aria-invalid={error ? true : null}
    oninput={e => {
      oninput(e.currentTarget.value)
    }}
    onkeydown={e => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && onsubmit) {
        e.preventDefault()
        onsubmit()
      }
    }}
    rows={2}
    {value}
    {...props}
  ></textarea>
  {#if error}
    <div class="textarea_error">
      <Error id={`${id}-error`}>{error}</Error>
    </div>
  {/if}
</div>

<style>
  :global {
    .textarea {
      flex-shrink: 1;
      width: stretch;
    }

    .textarea_header {
      display: flex;
      align-items: end;
      justify-content: space-between;
      margin-bottom: 0.25rem;
    }

    .textarea_field {
      box-sizing: border-box;
      field-sizing: content;
      width: stretch;
      min-height: calc(2lh + 1rem);
      padding: 0.5rem var(--control-padding);
      resize: vertical;
      background: --tune-background(--field);
      border: none;
      border-radius: var(--base-radius);
      box-shadow: var(--field-shadow);

      &[aria-invalid] {
        background: --tune-background(--secondary, --dangerous);
        box-shadow:
          0 0 0 1px var(--dangerous-text-color),
          var(--field-shadow);
      }

      &.is-mono {
        font: var(--mono-font);
      }
    }

    .textarea_field::placeholder {
      color: var(--secondary-text-color);
    }

    .textarea_error {
      margin-top: 0.125rem;
    }
  }
</style>
