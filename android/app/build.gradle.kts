import java.util.Properties

plugins { id("com.android.application") }

// a chave de assinatura fica fora do git: sem ela, as atualizações do APK não instalam por cima
val assinatura = Properties().apply { rootProject.file("assinatura.properties").takeIf { it.exists() }?.inputStream()?.use { load(it) } }

android {
    namespace = "com.fellas.lucchesestem"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.fellas.lucchesestem"
        minSdk = 26
        targetSdk = 35
        versionCode = 6
        versionName = "1.5"
        ndk { abiFilters += listOf("arm64-v8a") } // celulares de 64 bits: os de 32 seriam lentos demais para separar
    }
    signingConfigs {
        create("fellas") {
            storeFile = rootProject.file("assinatura.jks")
            storePassword = assinatura.getProperty("senha")
            keyAlias = "lucchese"
            keyPassword = assinatura.getProperty("senha")
        }
    }
    buildTypes {
        release { isMinifyEnabled = false; signingConfig = signingConfigs.getByName("fellas") }
    }
    compileOptions {
        isCoreLibraryDesugaringEnabled = true // o NewPipe usa java.time e afins
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    androidResources { noCompress += "onnx" }
    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("pagina"))
    packaging { resources.excludes += "META-INF/**" }
}

// a mesma página do PC, copiada na hora de montar
val copiarPagina by tasks.registering(Sync::class) {
    from(rootProject.file("..")) {
        include("index.html", "css/**", "js/**", "lib/**", "icone.ico")
        into("www")
    }
    // no celular vai o Open-Unmix (leve), não o Demucs do PC
    from(rootProject.file("../ia/celular.onnx")) { rename { "modelo.onnx" } }
    into(layout.buildDirectory.dir("pagina"))
}
tasks.named("preBuild") { dependsOn(copiarPagina) }

dependencies {
    implementation("com.github.TeamNewPipe:NewPipeExtractor:v0.27.1")
    implementation("com.microsoft.onnxruntime:onnxruntime-android:1.32.0")
    coreLibraryDesugaring("com.android.tools:desugar_jdk_libs_nio:2.1.5")
}
