package app.slowreader

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Bundle

// Page can’t open another browser without a dialog, and Android blocks it
// for the bridge after our process was restarted in background.
// But the browser is on the screen, so it can start this activity.
class LinkActivity : Activity() {
  override fun onCreate(state: Bundle?) {
    super.onCreate(state)
    val url = intent.data?.getQueryParameter("url")?.let(Uri::parse)
    if (url?.scheme in SCHEMES) {
      startActivity(
        Intent(Intent.ACTION_VIEW, url)
          .addCategory(Intent.CATEGORY_BROWSABLE)
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      )
    }
    finish()
  }
}
