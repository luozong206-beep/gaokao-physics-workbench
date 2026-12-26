-keepattributes *Annotation*,InnerClasses,Signature

-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

-keep,includedescriptorclasses class com.qingcheng.physics.data.model.** { *; }
-keep,includedescriptorclasses class com.qingcheng.physics.ui.components.FormulaBridge { *; }
-keep,includedescriptorclasses class com.qingcheng.physics.ui.screens.NativeStageBridge { *; }

-keep class kotlinx.serialization.** { *; }
-keepclassmembers class * {
    *** Companion;
}
-keepclasseswithmembers class * {
    public static *** serializer();
}

-keep class * implements com.qingcheng.physics.domain.vision.VisionProPlugin { *; }
-keep interface com.qingcheng.physics.domain.vision.VisionProPlugin { *; }
-keep class com.qingcheng.physics.vision.OpenCvOnnxVisionPlugin { *; }
-keep class org.opencv.** { *; }
-keep class ai.onnxruntime.** { *; }

-dontwarn org.opencv.**
-dontwarn ai.onnxruntime.**
-dontwarn java.lang.instrument.**
-dontwarn javax.annotation.**
