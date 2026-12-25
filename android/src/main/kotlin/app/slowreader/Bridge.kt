package app.slowreader

import android.app.ActivityManager
import android.content.Context
import android.os.Bundle
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.VibrationEffect.Composition
import android.os.VibratorManager
import android.util.Base64
import androidx.browser.customtabs.CustomTabsCallback
import androidx.browser.customtabs.CustomTabsClient
import androidx.browser.customtabs.CustomTabsService
import androidx.browser.customtabs.CustomTabsSession
import java.net.UnknownHostException
import java.util.concurrent.Executors
import org.json.JSONArray
import org.json.JSONObject

private const val VERSION = 1
private const val MIN_VERSION = 1

// Android limits a message to 1 MB and base64 in UTF-16 is 2.7 times bigger
private const val CHUNK = 96 * 1024

val SCHEMES = setOf("http", "https")

// Android’s default one tells sites the phone model
private const val USER_AGENT = "SlowReader/1.0 (+https://slowreader.app)"

private val METHODS = setOf("GET", "HEAD")

private val HEADERS = setOf(
  "accept",
  "accept-language",
  "if-modified-since",
  "if-none-match",
  "user-agent"
)

private val PRIMITIVES = mapOf(
  "click" to Composition.PRIMITIVE_CLICK,
  "lowTick" to Composition.PRIMITIVE_LOW_TICK,
  "quickFall" to Composition.PRIMITIVE_QUICK_FALL,
  "quickRise" to Composition.PRIMITIVE_QUICK_RISE,
  "slowRise" to Composition.PRIMITIVE_SLOW_RISE,
  "spin" to Composition.PRIMITIVE_SPIN,
  "thud" to Composition.PRIMITIVE_THUD,
  "tick" to Composition.PRIMITIVE_TICK
)

class Bridge private constructor(
  private val context: Context
) : CustomTabsCallback() {
  companion object {
    @Volatile
    var current: Bridge? = null
      private set

    fun connect(context: Context, client: CustomTabsClient, id: Int): Bridge? {
      val bridge = Bridge(context)
      bridge.session = client.newSession(bridge, id) ?: return null
      current = bridge
      return bridge
    }
  }

  val server = loadServer(context)

  lateinit var session: CustomTabsSession
    private set

  private val executor = Executors.newSingleThreadExecutor()
  private val downloaders = Executors.newCachedThreadPool()
  private val requests = mutableMapOf<Int, Download>()
  private val vibrator = context
    .getSystemService(VibratorManager::class.java)
    .defaultVibrator

  override fun onNavigationEvent(event: Int, extras: Bundle?) {
    if (event == NAVIGATION_FINISHED) openChannel()
  }

  fun take(message: String) {
    executor.execute { receive(JSONObject(message)) }
  }

  fun isConnected(): Boolean {
    return send("pong")
  }

  fun resume() {
    executor.execute {
      context.getSystemService(ActivityManager::class.java)
        .getHistoricalProcessExitReasons(null, 0, 1)
        .firstOrNull()
        ?.let { send("stopped", "reason" to it.toString()) }
      // Page was reloaded while the app was stopped
      if (!hello()) openChannel()
    }
  }

  private fun openChannel() {
    session.requestPostMessageChannel(server, server, Bundle())
  }

  private fun hello(): Boolean {
    return send(
      "hello",
      "bridge" to VERSION,
      "primitives" to JSONArray(
        PRIMITIVES.filterValues { vibrator.areAllPrimitivesSupported(it) }.keys
      ),
      "version" to context.packageManager
        .getPackageInfo(context.packageName, 0)
        .versionName!!
    )
  }

  private fun receive(message: JSONObject) {
    when (message.getString("type")) {
      "hello" -> {
        // Page was reloaded and will use the same IDs again
        requests.values.forEach { it.cancel() }
        requests.clear()
        SavedSession.saveOnAnotherSite(context, false)
        if (message.getInt("bridge") < MIN_VERSION) {
          ServerActivity.showOutdated(context)
        } else {
          hello()
        }
      }
      "haptic" -> vibrate(message.getJSONArray("steps"))
      "fetch" -> fetch(message.getInt("id"), message.getJSONObject("request"))
      "abort" -> requests.remove(message.getInt("id"))?.cancel()
      "leave" -> SavedSession.saveOnAnotherSite(context, true)
      "ping" -> send("pong")
    }
  }

  private fun send(type: String, vararg fields: Pair<String, Any>): Boolean {
    val message = JSONObject(mapOf("type" to type, *fields)).toString()
    return session.postMessage(message, null) == CustomTabsService.RESULT_SUCCESS
  }

  private fun vibrate(steps: JSONArray) {
    val composition = VibrationEffect.startComposition()
    for (i in 0 until steps.length()) {
      val step = steps.getJSONObject(i)
      composition.addPrimitive(
        PRIMITIVES.getValue(step.getString("primitive")),
        step.getDouble("scale").toFloat(),
        step.getInt("delay")
      )
    }
    vibrator.vibrate(
      composition.compose(),
      VibrationAttributes.createForUsage(VibrationAttributes.USAGE_TOUCH)
    )
  }

  private fun fetch(id: Int, options: JSONObject) {
    val method = options.getString("method")
    if (method !in METHODS) {
      send("error", "id" to id, "error" to "Not allowed")
      return
    }
    val headers = sortedMapOf(
      String.CASE_INSENSITIVE_ORDER,
      "User-Agent" to USER_AGENT
    )
    val list = options.getJSONArray("headers")
    for (i in 0 until list.length()) {
      val name = list.getJSONArray(i).getString(0)
      if (name.lowercase() in HEADERS) {
        headers[name] = list.getJSONArray(i).getString(1)
      }
    }
    val request = Download(options.getString("url"), method, headers)
    requests[id] = request
    downloaders.execute { download(id, request) }
  }

  private fun download(id: Int, request: Download) {
    // Reloaded page uses the same IDs, so canceled request must not answer
    fun answer(type: String, vararg fields: Pair<String, Any>): Boolean {
      return executor.submit<Boolean> {
        requests[id] === request && send(type, "id" to id, *fields)
      }.get()
    }

    try {
      val response = request.open()
      val status = response.responseCode
      answer(
        "head",
        "headers" to JSONArray(
          response.headerFields
            .filterKeys { it != null }
            .flatMap { (name, values) ->
              values.map { JSONArray(listOf(name, it)) }
            }
        ),
        "redirected" to request.redirected,
        "status" to status,
        "url" to response.url.toString()
      )
      val body = if (status < 400) response.inputStream else response.errorStream
      body?.use {
        while (true) {
          val bytes = it.readNBytes(CHUNK)
          if (bytes.isEmpty()) break
          val base64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
          if (!answer("chunk", "base64" to base64)) return
        }
      }
      answer("end")
    } catch (e: Exception) {
      val missing = e is UnknownHostException
      answer("error", "error" to if (missing) "ENOTFOUND" else e.toString())
    } finally {
      executor.execute { requests.remove(id, request) }
    }
  }
}
