package app.slowreader

import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import org.json.JSONArray
import org.json.JSONException

private const val FILE = "server"
private const val TIMEOUT = 10000

fun getDefaultServer(context: Context): Uri {
  return Uri.parse(context.getString(R.string.default_server))
}

fun loadServer(context: Context): Uri {
  return context.getSharedPreferences(FILE, Context.MODE_PRIVATE)
    .getString("url", null)
    ?.let(Uri::parse)
    ?: getDefaultServer(context)
}

fun saveServer(context: Context, server: Uri) {
  context.getSharedPreferences(FILE, Context.MODE_PRIVATE)
    .edit()
    .putString("url", server.toString())
    .apply()
}

fun parseServer(text: String): Uri? {
  val url = Uri.parse("https://" + text.trim().substringAfter("://"))
  val host = url.host?.lowercase()
  if (host.isNullOrEmpty()) return null
  return Uri.Builder()
    // Browser trusts sites without HTTPS only on localhost
    .scheme(if (host == "localhost") "http" else "https")
    .encodedAuthority(if (url.port == -1) host else "$host:${url.port}")
    .build()
}

// Browser does the same check before opening the bridge. Without the bridge
// user would be locked on a page, which can’t change the server back.
fun trustsApp(context: Context, server: Uri): Boolean {
  return try {
    val links = JSONArray(load("$server/.well-known/assetlinks.json"))
    (0 until links.length())
      .map { links.getJSONObject(it).getJSONObject("target") }
      .any {
        it.optString("package_name") == context.packageName &&
          getFingerprint(context) in
          it.getJSONArray("sha256_cert_fingerprints").join(",")
      }
  } catch (_: IOException) {
    false
  } catch (_: JSONException) {
    false
  }
}

private fun load(url: String): String {
  val connection = URL(url).openConnection() as HttpURLConnection
  connection.connectTimeout = TIMEOUT
  connection.readTimeout = TIMEOUT
  connection.instanceFollowRedirects = false
  return connection.inputStream.bufferedReader().use { it.readText() }
}

private fun getFingerprint(context: Context): String {
  val signer = context.packageManager
    .getPackageInfo(
      context.packageName,
      PackageManager.GET_SIGNING_CERTIFICATES
    )
    .signingInfo!!
    .apkContentsSigners
    .first()
  return MessageDigest.getInstance("SHA-256")
    .digest(signer.toByteArray())
    .joinToString(":") { "%02X".format(it) }
}
