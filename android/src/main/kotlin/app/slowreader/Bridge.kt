package app.slowreader

import android.content.Context
import android.net.Uri
import android.os.Bundle
import android.os.IBinder
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.VibrationEffect.Composition
import android.os.VibratorManager
import android.support.customtabs.ICustomTabsCallback
import android.util.Base64
import androidx.browser.customtabs.CustomTabsCallback
import androidx.browser.customtabs.CustomTabsClient
import androidx.browser.customtabs.CustomTabsIntent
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

private val executor = Executors.newSingleThreadExecutor()
private val downloaders = Executors.newCachedThreadPool()

class Bridge private constructor(
  private val context: Context
) : CustomTabsCallback() {
  companion object {
    // Closing tab could still send messages after opening of the new one
    @Volatile
    private var bridges = listOf<Bridge>()

    val current: Bridge?
      get() = bridges.lastOrNull()

    fun connect(context: Context, client: CustomTabsClient, id: Int): Bridge? {
      val bridge = Bridge(context)
      bridge.session = client.newSession(bridge, id) ?: return null
      bridges = (bridges + bridge).takeLast(2)
      return bridge
    }

    fun isConnected(): Boolean {
      return bridges.any { it.send("pong") }
    }

    fun receive(callback: ICustomTabsCallback?, message: String) {
      val sender = callback?.asBinder()
      // Browser keeps the callback from the process before the restart
      val bridge = bridges.find { it.binder == sender } ?: current ?: return
      executor.execute { bridge.receive(JSONObject(message)) }
    }
  }

  val server = loadServer(context)

  lateinit var session: CustomTabsSession
    private set

  private val binder: IBinder? by lazy {
    CustomTabsIntent.Builder(session).build().intent.extras
      ?.getBinder(CustomTabsIntent.EXTRA_SESSION)
  }
  private val requests = mutableMapOf<Int, Download>()
  private val vibrator = context
    .getSystemService(VibratorManager::class.java)
    .defaultVibrator

  override fun onNavigationEvent(event: Int, extras: Bundle?) {
    if (event == NAVIGATION_FINISHED) openChannel()
  }

  override fun onRelationshipValidationResult(
    relation: Int,
    requestedOrigin: Uri,
    result: Boolean,
    extras: Bundle?
  ) {
    Steps.add(context, "site check: $result")
  }

  fun resume() {
    executor.execute {
      Steps.add(context, "return to opened tab")
      getLastExit(context)?.let { send("stopped", "reason" to it) }
      // Page was reloaded while the app was stopped
      if (!hello()) openChannel()
    }
  }

  private fun openChannel() {
    val requested =
      session.requestPostMessageChannel(server, server, Bundle())
    Steps.add(context, "page loaded, channel requested: $requested")
  }

  private fun hello(): Boolean {
    send("steps", "steps" to Steps.load(context))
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
        Steps.add(context, "page connected")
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
      "ping" -> {
        val result = post("pong")
        if (result != CustomTabsService.RESULT_SUCCESS) {
          Steps.add(context, "answer failed: $result")
        }
      }
    }
  }

  private fun send(type: String, vararg fields: Pair<String, Any>): Boolean {
    return post(type, *fields) == CustomTabsService.RESULT_SUCCESS
  }

  private fun post(type: String, vararg fields: Pair<String, Any>): Int {
    val message = JSONObject(mapOf("type" to type, *fields)).toString()
    return session.postMessage(message, null)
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
