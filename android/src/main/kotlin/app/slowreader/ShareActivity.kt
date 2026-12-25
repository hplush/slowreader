package app.slowreader

import android.app.Activity
import android.content.Intent
import android.os.Bundle

class ShareActivity : Activity() {
  override fun onCreate(state: Bundle?) {
    super.onCreate(state)
    val text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)
    ClientActivity.open(this, text?.toString())
    finish()
  }
}
