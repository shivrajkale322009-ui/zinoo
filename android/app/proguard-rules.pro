# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.

# Preserve LineNumberTable and SourceFile attributes for proper Crashlytics stack traces
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# Preserve annotation metadata used by Capacitor and native bridges.
-keepattributes *Annotation*

# Capacitor discovers plugin permission declarations and bridge callbacks at runtime.
# Keep their annotation-backed metadata intact in optimized release builds.
-keep class com.getcapacitor.** { *; }
-keep class com.druvio.app.notifications.** { *; }
-keep class com.druvio.app.search.** { *; }
-keep class ee.forgr.capacitor_updater.** { *; }
-keep class io.capawesome.capacitorjs.plugins.appupdate.** { *; }

# Keep JavaScript bridge entry points while allowing unrelated class members to shrink.
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Capacitor plugins use the Capacitor library's consumer rules. Android components
# declared in the manifest are retained by the optimized Android default rules.
