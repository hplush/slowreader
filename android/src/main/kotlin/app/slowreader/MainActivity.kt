package app.slowreader

import android.app.Activity
import android.content.ComponentName
import android.os.Bundle
import android.widget.Toast
import androidx.browser.customtabs.CustomTabColorSchemeParams
import androidx.browser.customtabs.CustomTabsClient
import androidx.browser.customtabs.CustomTabsIntent
import androidx.browser.customtabs.CustomTabsServiceConnection
import androidx.browser.trusted.TrustedWebActivityIntentBuilder

class MainActivity : Activity() {
  private var connection: CustomTabsServiceConnection? = null

  override fun onCreate(state: Bundle?) {
    super.onCreate(state)
    val browser = findTwaBrowser(this)
    if (state != null) {
      finish()
    } else if (browser == null) {
      Toast.makeText(this, R.string.no_browser, Toast.LENGTH_LONG).show()
      finish()
    } else {
      open(browser)
    }
  }

  // User closed the browser by Back button
  override fun onRestart() {
    super.onRestart()
    finish()
  }

  override fun onDestroy() {
    super.onDestroy()
    disconnect()
  }

  private fun open(browser: String) {
    val opening = object : CustomTabsServiceConnection() {
      override fun onCustomTabsServiceConnected(
        name: ComponentName,
        client: CustomTabsClient
      ) {
        client.warmup(0)
        val id = SavedSession.create(applicationContext, browser).id
        val bridge = Bridge.connect(applicationContext, client, id)
          ?: return finish()
        TrustedWebActivityIntentBuilder(bridge.site)
          .setDefaultColorSchemeParams(barColor(R.color.bar_light))
          .setColorSchemeParams(
            CustomTabsIntent.COLOR_SCHEME_DARK,
            barColor(R.color.bar_dark)
          )
          .build(bridge.session)
          .launchTrustedWebActivity(this@MainActivity)
      }

      // Android connects again after a browser crash and would open the second tab
      override fun onServiceDisconnected(name: ComponentName) {
        disconnect()
      }
    }
    connection = opening
    CustomTabsClient.bindCustomTabsService(this, browser, opening)
  }

  private fun barColor(id: Int): CustomTabColorSchemeParams {
    return CustomTabColorSchemeParams.Builder()
      .setNavigationBarColor(getColor(id))
      .setNavigationBarDividerColor(getColor(id))
      .build()
  }

  private fun disconnect() {
    connection?.let { unbindService(it) }
    connection = null
  }
}
