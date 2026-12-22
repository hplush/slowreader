<script lang="ts" module>
  import { pages, serverInfo } from '@slowreader/core'
  import { defineMeta } from '@storybook/svelte'

  import ForgotPasswordPage from '../../pages/forgot-password.svelte'
  import Scene from '../scene.svelte'

  let { Story } = defineMeta({
    component: ForgotPasswordPage,
    title: 'Pages/Forgot Password'
  })
</script>

<Story name="Base" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene route="forgotPassword" user={false}>
    <ForgotPasswordPage page={pages.forgotPassword()} />
  </Scene>
</Story>

<Story name="Sign Up Disabled" asChild parameters={{ layout: 'fullscreen' }}>
  <Scene
    oninit={() => {
      serverInfo.set({ signUpDisabled: true })
    }}
    route="forgotPassword"
    user={false}
  >
    <ForgotPasswordPage page={pages.forgotPassword()} />
  </Scene>
</Story>
