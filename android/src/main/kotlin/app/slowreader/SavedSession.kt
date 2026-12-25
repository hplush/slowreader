package app.slowreader

import android.content.Context

private const val FILE = "session"

data class SavedSession(
  val browser: String,
  val id: Int,
  val onAnotherSite: Boolean = false
) {
  companion object {
    fun load(context: Context): SavedSession? {
      val file = context.getSharedPreferences(FILE, Context.MODE_PRIVATE)
      val browser = file.getString("browser", null) ?: return null
      return SavedSession(
        browser,
        file.getInt("id", 0),
        file.getBoolean("onAnotherSite", false)
      )
    }

    fun create(context: Context, browser: String): SavedSession {
      val session = SavedSession(browser, (load(context)?.id ?: 0) + 1)
      context.getSharedPreferences(FILE, Context.MODE_PRIVATE)
        .edit()
        .putString("browser", session.browser)
        .putInt("id", session.id)
        .putBoolean("onAnotherSite", false)
        .apply()
      return session
    }

    fun saveOnAnotherSite(context: Context, value: Boolean) {
      context.getSharedPreferences(FILE, Context.MODE_PRIVATE)
        .edit()
        .putBoolean("onAnotherSite", value)
        .apply()
    }
  }
}
