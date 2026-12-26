package com.qingcheng.physics.domain.hardware

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.Handler
import android.os.Looper
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlin.math.sqrt

data class SensorSample(
    val timestampMs: Long = 0L,
    val ax: Float = 0f,
    val ay: Float = 0f,
    val az: Float = 9.8f,
    val gx: Float = 0f,
    val gy: Float = 0f,
    val gz: Float = 0f,
    val linZ: Float = 0f,
    val lux: Float = 0f,
    val pressureHpa: Float = 1013.25f,
    val active: Boolean = false
) {
    val accelMagnitude: Float get() = sqrt(ax * ax + ay * ay + az * az)
}

/**
 * Hardware inertial & environment sensor stream manager for SensorLab & native telemetry.
 */
class SensorLabEngine(context: Context) : SensorEventListener {

    private val sensorManager = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
    private val accel = sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
    private val gyro = sensorManager.getDefaultSensor(Sensor.TYPE_GYROSCOPE)
    private val linearAccel = sensorManager.getDefaultSensor(Sensor.TYPE_LINEAR_ACCELERATION)
    private val lightSensor = sensorManager.getDefaultSensor(Sensor.TYPE_LIGHT)
    private val pressureSensor = sensorManager.getDefaultSensor(Sensor.TYPE_PRESSURE)

    private val mainHandler = Handler(Looper.getMainLooper())
    private val _state = MutableStateFlow(SensorSample())
    val state: StateFlow<SensorSample> = _state.asStateFlow()

    @Volatile
    private var running = false
    @Volatile
    private var periodMs = 35L
    @Volatile
    private var lastEmitMs = 0L

    private var latestAx = 0f
    private var latestAy = 0f
    private var latestAz = 9.8f
    private var latestGx = 0f
    private var latestGy = 0f
    private var latestGz = 0f
    private var latestLinZ = 0f
    private var latestLux = 0f
    private var latestPressure = 1013.25f

    private var listener: ((SensorSample) -> Unit)? = null

    fun hasMotionSensors(): Boolean = accel != null || gyro != null

    fun start(
        mode: String = "accel",
        throttleMs: Long = 35L,
        onSample: ((SensorSample) -> Unit)? = null
    ): Boolean {
        stop()
        if (!hasMotionSensors()) return false
        periodMs = throttleMs.coerceIn(16L, 250L)
        listener = onSample
        lastEmitMs = 0L

        val samplingUs = (periodMs * 1000L).toInt().coerceAtLeast(SensorManager.SENSOR_DELAY_GAME)
        var registered = false
        accel?.let {
            registered = sensorManager.registerListener(this, it, samplingUs) || registered
        }
        linearAccel?.let {
            sensorManager.registerListener(this, it, samplingUs)
        }
        if (mode == "gyro" || mode == "pendulum" || gyro != null) {
            gyro?.let {
                registered = sensorManager.registerListener(this, it, samplingUs) || registered
            }
        }
        lightSensor?.let { sensorManager.registerListener(this, it, SensorManager.SENSOR_DELAY_UI) }
        pressureSensor?.let { sensorManager.registerListener(this, it, SensorManager.SENSOR_DELAY_UI) }

        running = registered
        _state.value = _state.value.copy(active = registered)
        return registered
    }

    fun stop() {
        if (running) {
            sensorManager.unregisterListener(this)
        }
        running = false
        listener = null
        _state.value = _state.value.copy(active = false)
    }

    override fun onSensorChanged(event: SensorEvent) {
        when (event.sensor.type) {
            Sensor.TYPE_ACCELEROMETER -> {
                latestAx = event.values[0]
                latestAy = event.values[1]
                latestAz = event.values[2]
            }
            Sensor.TYPE_GYROSCOPE -> {
                latestGx = event.values[0]
                latestGy = event.values[1]
                latestGz = event.values[2]
            }
            Sensor.TYPE_LINEAR_ACCELERATION -> {
                latestLinZ = event.values[2]
            }
            Sensor.TYPE_LIGHT -> {
                latestLux = event.values[0]
            }
            Sensor.TYPE_PRESSURE -> {
                latestPressure = event.values[0]
            }
        }

        val now = System.currentTimeMillis()
        if (now - lastEmitMs < periodMs) return
        lastEmitMs = now

        val sample = SensorSample(
            timestampMs = now,
            ax = latestAx,
            ay = latestAy,
            az = latestAz,
            gx = latestGx,
            gy = latestGy,
            gz = latestGz,
            linZ = latestLinZ,
            lux = latestLux,
            pressureHpa = latestPressure,
            active = running
        )
        _state.value = sample
        val cb = listener ?: return
        if (Looper.myLooper() == Looper.getMainLooper()) {
            cb(sample)
        } else {
            mainHandler.post { cb(sample) }
        }
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
}
