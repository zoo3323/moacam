plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

android {
    namespace = "dev.njkim.moacam"
    // flutter_local_notifications 23·androidx.core 1.19 가 37 이상을 요구한다.
    compileSdk = 37
    ndkVersion = flutter.ndkVersion

    compileOptions {
        // flutter_local_notifications 가 요구한다.
        isCoreLibraryDesugaringEnabled = true
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        // TODO: Specify your own unique Application ID (https://developer.android.com/studio/build/application-id.html).
        applicationId = "dev.njkim.moacam"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        // Uses the version code from pubspec.yaml. When using split APKs, 1000 * ABI_VERSION
        // is added automatically by Flutter. (https://developer.android.com/studio/build/configure-apk-splits#configure-APK-versions)
        // You can force using the value of versionCode by specifying the `-P force-version-code-ignoring-abi=true`
        // flag during build.
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    // 스토어에 올릴 때 쓰는 업로드 키. 경로와 비밀번호는 빌드할 때 환경 변수로만 받고 소스에 두지 않는다.
    val uploadStore = System.getenv("MOACAM_KEYSTORE_PATH")
    signingConfigs {
        if (!uploadStore.isNullOrBlank()) {
            create("upload") {
                storeFile = file(uploadStore)
                storePassword = System.getenv("MOACAM_KEYSTORE_PASSWORD")
                keyAlias = System.getenv("MOACAM_KEY_ALIAS") ?: "upload"
                keyPassword = System.getenv("MOACAM_KEY_PASSWORD") ?: System.getenv("MOACAM_KEYSTORE_PASSWORD")
            }
        }
    }
    buildTypes {
        release {
            // 업로드 키가 없으면 개발용 키로 서명한다. 그 빌드는 폰에 직접 설치하는 용도이고 스토어에는 올릴 수 없다.
            signingConfig = signingConfigs.findByName("upload") ?: signingConfigs.getByName("debug")
        }
    }
    // 스토어용 번들(AAB)은 개발용 키로 만들지 않는다. 업로드 키 없이 bundleRelease 를 돌리면 멈춘다.
    if (gradle.startParameter.taskNames.any { it.contains("bundleRelease", ignoreCase = true) }) {
        check(!uploadStore.isNullOrBlank() && file(uploadStore).isFile &&
            !System.getenv("MOACAM_KEYSTORE_PASSWORD").isNullOrBlank()) {
            "AAB 는 업로드 키로만 만든다: MOACAM_KEYSTORE_PATH, MOACAM_KEYSTORE_PASSWORD, MOACAM_KEY_ALIAS 를 넘긴다."
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}

dependencies {
    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs:2.1.4")
}
