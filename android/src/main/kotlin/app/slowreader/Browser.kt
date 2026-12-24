package app.slowreader

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import androidx.browser.customtabs.CustomTabsService

private const val CHROME = "com.android.chrome"

private fun findLinkBrowser(context: Context): String? {
  return context.packageManager
    .resolveActivity(
      Intent(Intent.ACTION_VIEW, Uri.parse("https://"))
        .addCategory(Intent.CATEGORY_BROWSABLE),
      PackageManager.MATCH_DEFAULT_ONLY
    )
    ?.activityInfo
    ?.packageName
}

fun findTwaBrowser(context: Context): String? {
  val suitable = context.packageManager
    .queryIntentServices(
      Intent(CustomTabsService.ACTION_CUSTOM_TABS_CONNECTION)
        .addCategory(CustomTabsService.TRUSTED_WEB_ACTIVITY_CATEGORY),
      0
    )
    .map { it.serviceInfo.packageName }
  return listOf(findLinkBrowser(context), CHROME).find { it in suitable }
    ?: suitable.firstOrNull()
}
