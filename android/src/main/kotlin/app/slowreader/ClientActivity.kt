package app.slowreader

import android.app.Activity
import android.app.ActivityManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.SystemClock
import android.view.View
import android.widget.Button
import androidx.browser.customtabs.CustomTabColorSchemeParams
import androidx.browser.customtabs.CustomTabsClient
import androidx.browser.customtabs.CustomTabsIntent
import androidx.browser.customtabs.CustomTabsServiceConnection
import androidx.browser.trusted.TrustedWebActivityIntentBuilder

private const val CHROME_STORE =
  "https://play.google.com/store/apps/details?id=com.android.chrome"

private const val OPENING_TIME = 10000

private const val REOPENED = "reopened"
private const val SHARED = "shared"

class ClientActivity : Activity() {
  companion object {
    private var lastStart = 0L

    // Slow start makes user to tap the icon again
    fun isOpening(): Boolean {
      return SystemClock.elapsedRealtime() - lastStart < OPENING_TIME
    }

    fun open(context: Context, shared: String? = null) {
      start(context, Intent().putExtra(SHARED, shared))
    }

    fun reopenLastUrl(context: Context) {
      start(context, Intent().putExtra(REOPENED, true))
    }

    fun findTask(context: Context): ActivityManager.AppTask? {
      return context.getSystemService(ActivityManager::class.java)
        .appTasks
        .find {
          it.taskInfo?.baseActivity?.className ==
            ClientActivity::class.java.name
        }
    }

    private fun start(context: Context, intent: Intent) {
      lastStart = SystemClock.elapsedRealtime()
      context.startActivity(
        intent.setClass(context, ClientActivity::class.java).addFlags(NEW_APP)
      )
    }
  }

  private val started = lastStart
  private var browser: String? = null
  private var connection: CustomTabsServiceConnection? = null

  override fun onCreate(state: Bundle?) {
    super.onCreate(state)
    browser = findTwaBrowser(this)
    if (browser != null && state != null) finish() else start()
  }

  override fun onRestart() {
    super.onRestart()
    if (browser == null) {
      browser = findTwaBrowser(this)
      start()
    } else {
      // User closed the browser by Back button
      finish()
    }
  }

  override fun onDestroy() {
    super.onDestroy()
    disconnect()
  }

  private fun start() {
    browser?.let(::open) ?: showNoBrowser()
  }

  private fun showNoBrowser() {
    setContentView(R.layout.no_browser)
    val store = Intent(Intent.ACTION_VIEW, Uri.parse(CHROME_STORE))
    val install = findViewById<Button>(R.id.install)
    if (store.resolveActivity(packageManager) == null) {
      install.visibility = View.GONE
    }
    install.setOnClickListener { startActivity(store) }
  }

  private fun open(browser: String) {
    val opening = object : CustomTabsServiceConnection() {
      override fun onCustomTabsServiceConnected(
        name: ComponentName,
        client: CustomTabsClient
      ) {
        // Newer start will open own tab and only one of them will be connected
        if (started != lastStart) return finish()
        Steps.add(applicationContext, "browser connected")
        client.warmup(0)
        val id = SavedSession.create(applicationContext, browser).id
        val bridge = Bridge.connect(applicationContext, client, id)
        if (bridge == null) {
          Steps.add(applicationContext, "browser refused session")
          return finish()
        }
        TrustedWebActivityIntentBuilder(getPage(bridge.server))
          .setDefaultColorSchemeParams(getColors(R.color.background_light))
          .setColorSchemeParams(
            CustomTabsIntent.COLOR_SCHEME_DARK,
            getColors(R.color.background_dark)
          )
          .build(bridge.session)
          .launchTrustedWebActivity(this@ClientActivity)
        Steps.add(applicationContext, "tab opened")
      }

      // Android connects again after a browser crash and would open the second tab
      override fun onServiceDisconnected(name: ComponentName) {
        Steps.add(applicationContext, "browser disconnected")
        disconnect()
      }
    }
    connection = opening
    CustomTabsClient.bindCustomTabsService(this, browser, opening)
  }

  private fun getPage(server: Uri): Uri {
    val app = Uri.withAppendedPath(server, "app")
    // Android repeats the last intent on opening from recent apps
    if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) {
      return app
    }
    if (intent.getBooleanExtra(REOPENED, false)) {
      return app.buildUpon().encodedQuery("reopen").build()
    }
    val shared = intent.getStringExtra(SHARED) ?: return app
    return Uri.withAppendedPath(server, "later")
      .buildUpon()
      .appendQueryParameter("add", shared)
      .build()
  }

  private fun getColors(background: Int): CustomTabColorSchemeParams {
    return CustomTabColorSchemeParams.Builder()
      .setToolbarColor(getColor(background))
      .setNavigationBarColor(getColor(background))
      .setNavigationBarDividerColor(getColor(background))
      .build()
  }

  private fun disconnect() {
    connection?.let { unbindService(it) }
    connection = null
  }
}
