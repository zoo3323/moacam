package dev.njkim.moacam

import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.Build
import android.os.PowerManager
import android.view.WindowManager

class MainActivity : FlutterActivity() {
    private var channel: MethodChannel? = null
    private var registered = false
    private val stopReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) { channel?.invokeMethod("captureStopped", null) }
    }
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        channel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "dev.njkim.moacam/device")
        val filter = IntentFilter("dev.njkim.moacam.STOP_CAPTURE")
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(stopReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        else registerReceiver(stopReceiver, filter)
        registered = true
        channel?.setMethodCallHandler { call, result ->
            when (call.method) {
                "powerState" -> {
                    val battery = registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
                    val level = battery?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
                    val scale = battery?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
                    val plugged = battery?.getIntExtra(BatteryManager.EXTRA_PLUGGED, -1) ?: -1
                    val power = getSystemService(POWER_SERVICE) as PowerManager
                    result.success(mapOf("battery" to if (level >= 0 && scale > 0) level * 100 / scale else null,
                        "charging" to if (plugged >= 0) plugged != 0 else null,
                        "display" to if (power.isInteractive) "on" else "off", "wakeLock" to (window.attributes.flags and WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON != 0)))
                }
                "startCaptureService" -> {
                    val intent = Intent(this, CaptureService::class.java).putExtra("microphone", call.argument<Boolean>("microphone") == true)
                    try { if (Build.VERSION.SDK_INT >= 26) startForegroundService(intent) else startService(intent); result.success(true) }
                    catch (error: Exception) { result.error("capture_service", "카메라 유지 서비스를 시작할 수 없어요. 앱을 열고 다시 시도해 주세요.", null) }
                }
                "stopCaptureService" -> { stopService(Intent(this, CaptureService::class.java)); result.success(true) }
                else -> result.notImplemented()
            }
        }
    }
    override fun onDestroy() { if (registered) unregisterReceiver(stopReceiver); super.onDestroy() }
}
