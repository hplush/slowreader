package app.slowreader

import android.app.ActivityManager
import android.content.Context
import android.net.Uri
import android.net.http.HttpEngine
import android.net.http.HttpException
import android.net.http.NetworkException
import android.net.http.UrlRequest
import android.net.http.UrlResponseInfo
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
import java.nio.ByteBuffer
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

  private val engine = HttpEngine.Builder(context)
    .setEnableBrotli(true)
    .setUserAgent(USER_AGENT)
    .build()
  private val executor = Executors.newSingleThreadExecutor()
  private val requests = mutableMapOf<Int, UrlRequest>()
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
    val url = options.getString("url")
    val method = options.getString("method")
    if (Uri.parse(url).scheme !in SCHEMES || method !in METHODS) {
      send("error", "id" to id, "error" to "Not allowed")
      return
    }
    val builder = engine
      .newUrlRequestBuilder(url, executor, Response(id))
      .setHttpMethod(method)
    val headers = options.getJSONArray("headers")
    for (i in 0 until headers.length()) {
      val header = headers.getJSONArray(i)
      if (header.getString(0).lowercase() in HEADERS) {
        builder.addHeader(header.getString(0), header.getString(1))
      }
    }
    requests[id] = builder.build().also { it.start() }
  }

  private inner class Response(private val id: Int) : UrlRequest.Callback {
    override fun onRedirectReceived(
      request: UrlRequest,
      info: UrlResponseInfo,
      url: String
    ) {
      request.followRedirect()
    }

    override fun onResponseStarted(request: UrlRequest, info: UrlResponseInfo) {
      send(
        "head",
        "id" to id,
        "headers" to JSONArray(
          info.headers.asList.map { JSONArray(listOf(it.key, it.value)) }
        ),
        "redirected" to (info.urlChain.size > 1),
        "status" to info.httpStatusCode,
        "url" to info.url
      )
      request.read(ByteBuffer.allocateDirect(CHUNK))
    }

    override fun onReadCompleted(
      request: UrlRequest,
      info: UrlResponseInfo,
      buffer: ByteBuffer
    ) {
      buffer.flip()
      val bytes = ByteArray(buffer.remaining())
      buffer.get(bytes)
      val base64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
      if (send("chunk", "id" to id, "base64" to base64)) {
        buffer.clear()
        request.read(buffer)
      } else {
        request.cancel()
      }
    }

    override fun onSucceeded(request: UrlRequest, info: UrlResponseInfo) {
      requests.remove(id, request)
      send("end", "id" to id)
    }

    override fun onFailed(
      request: UrlRequest,
      info: UrlResponseInfo?,
      error: HttpException
    ) {
      requests.remove(id, request)
      val missing = error is NetworkException &&
        error.errorCode == NetworkException.ERROR_HOSTNAME_NOT_RESOLVED
      send(
        "error",
        "id" to id,
        "error" to if (missing) "ENOTFOUND" else error.message.orEmpty()
      )
    }

    override fun onCanceled(request: UrlRequest, info: UrlResponseInfo?) {
      requests.remove(id, request)
    }
  }
}
