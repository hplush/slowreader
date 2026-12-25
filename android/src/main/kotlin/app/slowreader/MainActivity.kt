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
    if (task == null) {
      ClientActivity.open(this)
    } else if (intent.data?.host == "reopen" || !isTabWorking()) {
      ClientActivity.reopenLastUrl(this)
    } else {
      task.moveToFront()
    }
    finish()
  }

  private fun isTabWorking(): Boolean {
    return Bridge.current?.isConnected() == true ||
      SavedSession.load(this)?.onAnotherSite == true
  }
}
