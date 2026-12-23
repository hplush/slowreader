package app.slowreader

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import kotlin.concurrent.thread

private const val OUTDATED = "outdated"

private const val NEW_APP =
  Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK

class ServerActivity : Activity() {
  companion object {
    fun showOutdated(context: Context) {
      context.startActivity(
        Intent(context, ServerActivity::class.java)
          .putExtra(OUTDATED, true)
          .addFlags(NEW_APP)
      )
    }
  }

  private lateinit var domain: EditText
  private lateinit var error: TextView
  private lateinit var submit: Button

  override fun onCreate(state: Bundle?) {
    super.onCreate(state)
    setContentView(R.layout.server)
    domain = findViewById(R.id.domain)
    error = findViewById(R.id.error)
    submit = findViewById(R.id.submit)

    val current = loadServer(this)
    if (intent.getBooleanExtra(OUTDATED, false)) {
      setTitle(R.string.outdated_title)
      val outdated = findViewById<TextView>(R.id.outdated)
      outdated.text =
        getString(R.string.outdated_description, current.authority)
      outdated.visibility = View.VISIBLE
    }
    findViewById<TextView>(R.id.title).text = title
    if (state == null) domain.setText(current.authority)

    submit.setOnClickListener { check() }
    domain.setOnEditorActionListener { _, _, _ ->
      if (submit.isEnabled) check()
      true
    }

    val default = getDefaultServer(this)
    if (current != default) {
      val reset = findViewById<Button>(R.id.reset)
      reset.text = getString(R.string.use_server, default.authority)
      reset.visibility = View.VISIBLE
      reset.setOnClickListener { open(default) }
    }
  }

  private fun check() {
    showChecking(true)
    val server = parseServer(domain.text.toString()) ?: return showError()
    thread {
      val trusted = trustsApp(this, server)
      runOnUiThread {
        if (isFinishing) return@runOnUiThread
        if (trusted) open(server) else showError()
      }
    }
  }

  private fun showChecking(checking: Boolean) {
    submit.isEnabled = !checking
    submit.setText(if (checking) R.string.checking else R.string.open)
    if (checking) error.visibility = View.GONE
  }

  private fun showError() {
    showChecking(false)
    error.visibility = View.VISIBLE
  }

  private fun open(server: Uri) {
    saveServer(this, server)
    startActivity(Intent(this, MainActivity::class.java).addFlags(NEW_APP))
  }
}
