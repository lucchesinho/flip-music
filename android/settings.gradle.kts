pluginManagement {
    repositories { google(); mavenCentral(); gradlePluginPortal() }
}
dependencyResolutionManagement {
    repositories {
        google()
        mavenCentral()
        maven("https://jitpack.io") { content { includeGroup("com.github.TeamNewPipe") } } // só o NewPipe vem de lá
    }
}
rootProject.name = "FlipMusic"
include(":app")
