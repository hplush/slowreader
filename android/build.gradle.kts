plugins {
  id("com.android.application") version "9.5.3"
}

android {
  namespace = "app.slowreader"
  compileSdk {
    version = release(37) {
      minorApiLevel = 2
    }
  }
  buildToolsVersion = "37.0.0"

  defaultConfig {
    applicationId = "app.slowreader"
    minSdk = 35
    targetSdk = 37
    versionCode = 7
    versionName = "7"
  }

  buildTypes {
    create("beta") {
      applicationIdSuffix = ".beta"
    }
    debug {
      applicationIdSuffix = ".debug"
    }
  }
}

dependencies {
  implementation("androidx.browser:browser:1.10.0")
}
