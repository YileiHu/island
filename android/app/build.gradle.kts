plugins {
    id("com.android.application") version "8.11.1"
    id("org.jetbrains.kotlin.android") version "2.2.0"
    id("org.jetbrains.kotlin.plugin.compose") version "2.2.0"
    id("org.jetbrains.kotlin.kapt") version "2.2.0"
}

// Share the desktop fonts, licences and rank artwork without maintaining Android copies.
val islandResources = layout.buildDirectory.dir("generated/islandResources")
val prepareIslandResources by tasks.registering(Sync::class) {
    into(islandResources)
    from("../../src/components/assets") {
        include("rank-seals.json", "rank-seals*.png", "seal-*.png")
        into("assets/seals")
    }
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
        versionCode = 13
        versionName = "4.3.10"
    }

    buildFeatures { compose = true }
    sourceSets.getByName("main") {
        res.srcDir(islandResources.map { it.dir("res") })
        assets.srcDir(islandResources.map { it.dir("assets") })
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

tasks.named("preBuild") { dependsOn(prepareIslandResources) }

kotlin { jvmToolchain(17) }

dependencies {
    implementation(platform("androidx.compose:compose-bom:2025.06.01"))
    implementation("androidx.compose.material3:material3")
    debugImplementation("androidx.compose.ui:ui-tooling-preview")
    debugImplementation("androidx.compose.ui:ui-tooling")
    implementation("androidx.activity:activity-compose:1.10.1")
    implementation("androidx.core:core-splashscreen:1.2.0")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.9.1")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.9.1")
    implementation("androidx.room:room-runtime:2.7.2")
    implementation("androidx.room:room-ktx:2.7.2")
    kapt("androidx.room:room-compiler:2.7.2")
    implementation("androidx.work:work-runtime-ktx:2.10.3")
    val commonmark = "0.33.0"
    implementation("org.commonmark:commonmark:$commonmark")
    implementation("org.commonmark:commonmark-ext-autolink:$commonmark")
    implementation("org.commonmark:commonmark-ext-gfm-tables:$commonmark")
    implementation("org.commonmark:commonmark-ext-gfm-strikethrough:$commonmark")
    implementation("org.commonmark:commonmark-ext-task-list-items:$commonmark")
    implementation("io.noties:prism4j:2.0.0") {
        // Kotlin already supplies the JetBrains annotations.
        exclude(group = "org.jetbrains", module = "annotations-java5")
    }
    kapt("io.noties:prism4j-bundler:2.0.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("com.journeyapps:zxing-android-embedded:4.3.0")
}
