plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("com.google.gms.google-services")
}

android {
    namespace = "nl.brandwijk.gezinsplanner"
    compileSdk = 35
    defaultConfig {
        applicationId = "nl.brandwijk.gezinsplanner"
        minSdk = 31
        targetSdk = 35
        versionCode = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()
        versionName = "1.$versionCode"
    }
    signingConfigs {
        create("echt") {
            val pad = System.getenv("SLEUTEL_PAD")
            if (pad != null) {
                storeFile = file(pad)
                storeType = "pkcs12"
                storePassword = System.getenv("SLEUTEL_WACHTWOORD")
                keyAlias = System.getenv("SLEUTEL_ALIAS") ?: "widget"
                keyPassword = System.getenv("SLEUTEL_WACHTWOORD")
            }
        }
    }
    buildTypes { release { signingConfig = signingConfigs.getByName("echt") } }
    buildFeatures { compose = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation("androidx.glance:glance-appwidget:1.1.1")
    implementation(platform("com.google.firebase:firebase-bom:33.7.0"))
    implementation("com.google.firebase:firebase-messaging")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-play-services:1.9.0")
    implementation("androidx.work:work-runtime-ktx:2.10.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
}
