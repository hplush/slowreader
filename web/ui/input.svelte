<script lang="ts">
  import {
    notEmpty,
    commonMessages as t,
    type ValidationError,
    type Validator,
    validUrl
  } from '@slowreader/core'
  import { onMount } from 'svelte'
  import type { HTMLInputAttributes } from 'svelte/elements'
  import { on } from 'svelte/events'

  import Error from './error.svelte'
  import Label from './label.svelte'

  let {
    anchor,
    disabled,
    error,
    errorId,
    font = 'normal',
    input = $bindable(),
    label,
    labelless = false,
    onchange,
    onescape,
    oninput,
    type = 'text',
    validate = () => undefined,
    value = $bindable(''),
    ...props
  }: {
    anchor?: string
    disabled?: boolean
    error?: string
    errorId?: string
    font?: 'mono' | 'normal'
    input?: HTMLInputElement
    label: string
    labelless?: boolean
    onchange?: (v: string, valid: boolean) => void
    onescape?: () => void
    oninput?: (v: string, valid: boolean) => void
    validate?: Validator | Validator[]
  } & Omit<HTMLInputAttributes, 'onchange' | 'oninput'> = $props()

  let id = $props.id()
  let invalid = $state<ValidationError>()
  let errorText = $derived(invalid ? $t[invalid] : error)
  let isValid = $derived(!errorText || !errorId)

  function runValidators(val: string): undefined | ValidationError {
    for (let validator of [
      ...(type === 'url' ? [validUrl] : []),
      ...(props.required ? [notEmpty] : []),
      ...[validate].flat()
    ]) {
      let result = validator(val)
      if (result) return result
    }
    return undefined
  }

  onMount(() => {
    if (input) {
      if (props.autofocus) input.focus()
      return on(input, 'validate', () => {
        invalid = runValidators(value)
      })
    }
  })
</script>

<div class="input">
  {#if !labelless}
    <Label {id}>{label}</Label>
  {/if}
  <input
    bind:this={input}
    {id}
    class={{ 'input_field': true, 'is-mono': font === 'mono' }}
    aria-disabled={disabled}
    aria-errormessage={errorId || (errorText ? `${id}-error` : null)}
    aria-invalid={errorText || errorId ? true : null}
    aria-label={labelless ? label : null}
    data-anchor={anchor ?? null}
    data-invalid={!!runValidators(value)}
    onblur={e => {
      let current = e.currentTarget.value
      if (current !== '') invalid = runValidators(current)
    }}
    onchange={e => {
      let current = e.currentTarget.value
      invalid = runValidators(current)
      if (onchange) onchange(current, isValid)
    }}
    oninput={e => {
      // Chrome fires change and blur on removing the focused field, so only
      // input event can write, or the old field’s text will go to the next one
      value = e.currentTarget.value
      if (oninput) oninput(value, isValid)
    }}
    onkeyup={e => {
      if (e.key === 'Escape' && !e.isComposing) onescape?.()
      if (invalid) invalid = runValidators(e.currentTarget.value)
    }}
    readonly={disabled}
    {type}
    {value}
    {...props}
  />
  {#if errorText}
    <div class="input_error">
      <Error id={`${id}-error`}>{errorText}</Error>
    </div>
  {/if}
</div>

<style>
  :global {
    .input {
      flex-shrink: 1;
      width: stretch;
    }

    .input_field {
      box-sizing: border-box;
      width: stretch;
      height: var(--control-height);
      padding: 0 var(--control-padding);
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

    .input_field::placeholder {
      color: var(--secondary-text-color);
    }

    .input_error {
      margin-top: 0.125rem;
    }
  }
</style>
