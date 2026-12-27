package app.slowreader

import android.app.AppComponentFactory
import android.app.Service
import android.content.ComponentName
import android.content.Intent
import android.os.Binder
import android.os.Bundle
import android.os.IBinder
import android.support.customtabs.ICustomTabsCallback
import android.support.customtabs.IPostMessageService
import androidx.browser.customtabs.CustomTabsClient
import androidx.browser.customtabs.CustomTabsServiceConnection

// Browser keeps this service bound while the page is open. So after stopping
// our process Android starts it again, and we return to the same page.
class BridgeService : Service() {
  private var connection: CustomTabsServiceConnection? = null

  override fun onCreate() {
    super.onCreate()
    if (Bridge.current == null) reconnect()
  }

  override fun onDestroy() {
    super.onDestroy()
    connection?.let { unbindService(it) }
  }

  // Browser would send messages of the restarted app to the callback
  // from the old process, so we take them here instead of the callback
  override fun onBind(intent: Intent): IBinder {
    return object : IPostMessageService.Stub() {
      override fun onMessageChannelReady(
        callback: ICustomTabsCallback?,
        extras: Bundle?
      ) {}

      override fun onPostMessage(
        callback: ICustomTabsCallback?,
        message: String,
        extras: Bundle?
      ) {
        if (isBrowser(Binder.getCallingUid())) Bridge.receive(callback, message)
      }

      override fun getInterfaceVersion(): Int = IPostMessageService.VERSION
    }
  }

  private fun isBrowser(uid: Int): Boolean {
    val packages = packageManager.getPackagesForUid(uid) ?: return false
    return SavedSession.load(this)?.browser in packages
  }

  private fun reconnect() {
    val saved = SavedSession.load(this) ?: return
    val opening = object : CustomTabsServiceConnection() {
      override fun onCustomTabsServiceConnected(
        name: ComponentName,
        client: CustomTabsClient
      ) {
        // User could open a new tab while we were waiting for the browser
        if (Bridge.current != null) return
        Bridge.connect(applicationContext, client, saved.id)?.resume()
      }

      override fun onServiceDisconnected(name: ComponentName) {}
    }
    connection = opening
    CustomTabsClient.bindCustomTabsService(this, saved.browser, opening)
  }
}

// Browser starts the service only by the class name from the library
class ServiceFactory : AppComponentFactory() {
  override fun instantiateService(
    loader: ClassLoader,
    name: String,
    intent: Intent?
  ): Service = BridgeService()
}
