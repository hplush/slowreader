package app.slowreader

import android.app.Activity
import android.os.Bundle

// Browser never connects us again to the tab, which lost the connection.
// So we check it before showing the tab. It needs a separate task, because
// Android shows the existing task without running our code.
class MainActivity : Activity() {
  override fun onCreate(state: Bundle?) {
    super.onCreate(state)
    val task = ClientActivity.findTask(this)
    if (intent.data?.host == "reopen") {
      Steps.add(this, "restart by web client")
      ClientActivity.reopenLastUrl(this)
    } else if (task == null) {
      Steps.add(this, "open")
      ClientActivity.open(this)
    } else if (ClientActivity.isOpening() || isTabWorking()) {
      Steps.add(this, "show opened tab")
      task.moveToFront()
    } else {
      Steps.add(this, "restart, because tab is not connected")
      ClientActivity.reopenLastUrl(this)
    }
    finish()
  }

  private fun isTabWorking(): Boolean {
    return Bridge.isConnected() ||
      SavedSession.load(this)?.onAnotherSite == true
  }
}
