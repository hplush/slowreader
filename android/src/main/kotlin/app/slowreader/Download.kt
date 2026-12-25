package app.slowreader

import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

private const val MAX_REDIRECTS = 20
private const val TIMEOUT = 30_000

private val REDIRECTS = setOf(301, 302, 303, 307, 308)

// LiveJournal blocks the phone for a while after TLS handshake of HttpEngine
class Download(
  private val url: String,
  private val method: String,
  private val headers: Map<String, String>
) {
  var redirected = false
    private set

  @Volatile
  private var connection: HttpURLConnection? = null

  fun open(): HttpURLConnection {
    var next = URL(url)
    repeat(MAX_REDIRECTS) {
      val response = request(next)
      val location = response.getHeaderField("Location")
      if (response.responseCode !in REDIRECTS || location == null) {
        return response
      }
      response.inputStream.close()
      next = URL(next, location)
      redirected = true
    }
    throw IOException("Too many redirects")
  }

  fun cancel() {
    connection?.disconnect()
  }

  private fun request(target: URL): HttpURLConnection {
    if (target.protocol !in SCHEMES) throw IOException("Not allowed")
    val request = target.openConnection() as HttpURLConnection
    connection = request
    request.requestMethod = method
    request.connectTimeout = TIMEOUT
    request.readTimeout = TIMEOUT
    // It does not follow redirects from HTTP to HTTPS
    request.instanceFollowRedirects = false
    headers.forEach { (name, value) -> request.setRequestProperty(name, value) }
    return request
  }
}
