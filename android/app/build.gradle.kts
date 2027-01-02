plugins {
    id("com.android.application") version "8.11.1"
    id("org.jetbrains.kotlin.android") version "2.2.0"
    id("org.jetbrains.kotlin.plugin.compose") version "2.2.0"
    id("org.jetbrains.kotlin.kapt") version "2.2.0"
}

// Keep the desktop font binaries and their notices as the single source.
val islandFonts = layout.buildDirectory.dir("generated/islandFonts")
val prepareIslandFonts by tasks.registering(Sync::class) {
    into(islandFonts)
    from("../../src/assets/fonts") {
        include("cinzel-variable.ttf", "source-han-serif-cn-semibold.otf")
        rename { it.replace('-', '_') }
        into("res/font")
    }
    from("../../public/licenses") {
        include("Cinzel-OFL.txt", "SourceHanSerif-OFL.txt")
        into("assets/licenses")
    }
}

android {
    namespace = "com.island.companion"
    compileSdk = 36
    buildToolsVersion = "36.1.0"

    defaultConfig {
        applicationId = "com.island.companion"
        minSdk = 26
        targetSdk = 36
        versionCode = 9
        versionName = "4.3.8"
    }

    buildFeatures { compose = true }
    sourceSets.getByName("main") {
        res.srcDir(islandFonts.map { it.dir("res") })
        assets.srcDir(islandFonts.map { it.dir("assets") })
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

tasks.named("preBuild") { dependsOn(prepareIslandFonts) }

kotlin { jvmToolchain(17) }

dependencies {
    implementation(platform("androidx.compose:compose-bom:2025.06.01"))
    implementation("androidx.compose.material3:material3")
    debugImplementation("androidx.compose.ui:ui-tooling-preview")
    debugImplementation("androidx.compose.ui:ui-tooling")
    implementation("androidx.activity:activity-compose:1.10.1")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.9.1")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.9.1")
    implementation("androidx.room:room-runtime:2.7.2")
    implementation("androidx.room:room-ktx:2.7.2")
    kapt("androidx.room:room-compiler:2.7.2")
    implementation("androidx.work:work-runtime-ktx:2.10.3")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("com.journeyapps:zxing-android-embedded:4.3.0")
}
