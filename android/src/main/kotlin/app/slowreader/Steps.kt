package app.slowreader

import android.app.ActivityManager
import android.content.Context
import java.time.Instant
import org.json.JSONArray
import org.json.JSONObject

private const val FILE = "steps"
private const val LIMIT = 40

fun getLastExit(context: Context): String? {
  return context.getSystemService(ActivityManager::class.java)
    .getHistoricalProcessExitReasons(null, 0, 1)
    .firstOrNull()
    ?.toString()
}

object Steps {
  private var started = false

  @Synchronized
  fun add(context: Context, step: String) {
    val steps = load(context)
    if (!started) {
      started = true
      steps.put(create("process started after ${getLastExit(context)}"))
    }
    steps.put(create(step))
    while (steps.length() > LIMIT) steps.remove(0)
    context.getSharedPreferences(FILE, Context.MODE_PRIVATE)
      .edit()
      .putString("steps", steps.toString())
      .apply()
  }

  fun load(context: Context): JSONArray {
    val saved = context.getSharedPreferences(FILE, Context.MODE_PRIVATE)
      .getString("steps", null)
    return if (saved == null) JSONArray() else JSONArray(saved)
  }

  private fun create(step: String): JSONObject {
    return JSONObject(mapOf("step" to step, "time" to Instant.now().toString()))
  }
}
