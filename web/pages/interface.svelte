<script lang="ts">
  import {
    mdiAnimationOutline,
    mdiButtonCursor,
    mdiDockBottom,
    mdiKeyboardOutline,
    mdiThemeLightDark,
    mdiVibrate,
    mdiWeatherNight,
    mdiWeatherSunny
  } from '@mdi/js'
  import { type Locale, LOCALES } from '@slowreader/api'
  import {
    changeLocale,
    customPostFont,
    disableHaptics,
    disableHotkeyHints,
    floatingMenu,
    formatPercent,
    getLanguageName,
    i18nFormat,
    layoutType,
    locale,
    localeError,
    localeLoading,
    POST_FONTS,
    type PostFont,
    postFont,
    postLineHeight,
    settingsMessages,
    interfaceMessages as t,
    textSize,
    theme,
    useQuietCursor,
    useReducedMotion
  } from '@slowreader/core'

  import { systemReducedMotion } from '../stores/media-queries.ts'
  import FontPreview from '../ui/font-preview.svelte'
  import FrozenPosition from '../ui/frozen-position.svelte'
  import Input from '../ui/input.svelte'
  import Page from '../ui/page.svelte'
  import Radio from '../ui/radio.svelte'
  import Select from '../ui/select.svelte'
  import Slider from '../ui/slider.svelte'
  import Stack from '../ui/stack.svelte'
  import Switch from '../ui/switch.svelte'
  import Title from '../ui/title.svelte'
  import { hasHaptics } from '../wrapper/index.ts'
  import { isIos } from '../wrapper/ios.ts'

  let fontNames: Record<PostFont, string> = $derived({
    'atkinson': 'Atkinson Hyperlegible',
    'bitter': 'Bitter',
    'custom': $t.postFontCustom,
    'default': $t.postFontDefault,
    'inter': 'Inter',
    'lexend': 'Lexend',
    'literata': 'Literata',
    'merriweather': 'Merriweather',
    'noto-sans': 'Noto Sans',
    'noto-serif': 'Noto Serif',
    'opendyslexic': 'OpenDyslexic',
    'source-serif': 'Source Serif 4',
    'system': $t.postFontSystem
  })
</script>

<Page padding thin title={[$t.pageTitle, $settingsMessages.commonTitle]}>
  <Stack gap="xxl">
    <Stack gap="m">
      <Title>{$t.fontGroup}</Title>
      <FrozenPosition>
        <Slider
          buttons={{
            decrease: $t.textSizeDecrease,
            increase: $t.textSizeIncrease
          }}
          label={$t.textSize}
          mark={100}
          max={150}
          min={80}
          oninput={value => {
            textSize.set(value)
          }}
          output={formatPercent($i18nFormat, $textSize / 100)}
          step={10}
          value={$textSize}
        />
      </FrozenPosition>
      <Select
        label={$t.postFont}
        onchange={value => {
          postFont.set(value)
        }}
        value={$postFont}
        values={POST_FONTS.map(font => [font, fontNames[font]])}
      />
      {#if $postFont === 'custom'}
        <Input
          autocomplete="off"
          label={$t.postFontCustomName}
          oninput={value => {
            customPostFont.set(value)
          }}
          value={$customPostFont}
        />
      {/if}
      <Radio
        label={$t.postLineHeight}
        onchange={value => {
          postLineHeight.set(value)
        }}
        size="wide"
        value={$postLineHeight}
        values={[
          ['compact', $t.postLineHeightCompact],
          ['normal', $t.postLineHeightNormal],
          ['relaxed', $t.postLineHeightRelaxed]
        ]}
      />
      <FontPreview
        text={$t.postFontPreviewText}
        title={$t.postFontPreviewTitle}
      />
    </Stack>
    <Stack gap="m">
      <Title>{$t.applicationGroup}</Title>
      {#if LOCALES.length > 1}
        <Select
          error={$localeError}
          label={$t.language}
          loading={!!$localeLoading}
          onchange={value => {
            void changeLocale(value)
          }}
          value={($localeLoading ?? $locale) as Locale}
          values={LOCALES.map(code => [code, getLanguageName(code)])}
        />
      {/if}
      <Radio
        label={$t.theme}
        onchange={value => {
          theme.set(value)
        }}
        size="wide"
        value={$theme}
        values={[
          ['light', $t.themeLight, mdiWeatherSunny],
          ['system', $t.themeSystem, mdiThemeLightDark],
          ['dark', $t.themeDark, mdiWeatherNight]
        ]}
      />
      {#if $layoutType !== 'desktop' && !$isIos}
        <Switch
          icon={mdiDockBottom}
          label={$t.floatingMenu}
          store={floatingMenu}
        />
      {/if}
      <Switch
        icon={mdiButtonCursor}
        label={$t.usePointer}
        reverseStore={useQuietCursor}
      />
      <Switch
        icon={mdiKeyboardOutline}
        label={$t.hotkeyHints}
        reverseStore={disableHotkeyHints}
      />
      {#if $systemReducedMotion}
        <Switch
          disabled
          icon={mdiAnimationOutline}
          label={$t.systemDisabledAnimations}
        />
      {:else}
        <Switch
          icon={mdiAnimationOutline}
          label={$t.useAnimations}
          reverseStore={useReducedMotion}
        />
      {/if}
      {#if $hasHaptics}
        <Switch
          icon={mdiVibrate}
          label={$t.haptics}
          reverseStore={disableHaptics}
        />
      {/if}
    </Stack>
  </Stack>
</Page>
