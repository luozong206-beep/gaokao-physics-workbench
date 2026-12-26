package com.qingcheng.physics.domain.hardware

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Handler
import android.os.Looper
import androidx.core.content.ContextCompat
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.log10
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

data class AcousticSample(
    val db: Double = -80.0,
    val hz: Double = 0.0,
    val bins: List<Float> = emptyList(),
    val wave: List<Float> = emptyList(),
    val active: Boolean = false
)

/**
 * 16 kHz PCM capture + Hann-windowed 1024-pt Radix-2 Cooley-Tukey FFT engine
 * with parabolic peak frequency interpolation for Doppler & resonance experiments.
 */
class AcousticFftEngine(private val context: Context) {

    companion object {
        const val SAMPLE_RATE = 16000
        const val FFT_SIZE = 1024
        const val SPECTRUM_BINS = 16
        const val WAVE_POINTS = 64
    }

    private val mainHandler = Handler(Looper.getMainLooper())
    private val _state = MutableStateFlow(AcousticSample())
    val state: StateFlow<AcousticSample> = _state.asStateFlow()

    @Volatile
    private var running = false
    private var workerThread: Thread? = null

    private val hannWindow = DoubleArray(FFT_SIZE) { i ->
        0.5 * (1.0 - cos(2.0 * PI * i / (FFT_SIZE - 1)))
    }

    fun hasRecordPermission(): Boolean =
        ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) ==
            PackageManager.PERMISSION_GRANTED

    fun start(onSample: ((AcousticSample) -> Unit)? = null): Boolean {
        stop()
        if (!hasRecordPermission()) return false

        val minBuf = AudioRecord.getMinBufferSize(
            SAMPLE_RATE,
            AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT
        ).coerceAtLeast(FFT_SIZE * 2)

        val recorder = try {
            AudioRecord(
                MediaRecorder.AudioSource.MIC,
                SAMPLE_RATE,
                AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT,
                minBuf * 2
            )
        } catch (_: SecurityException) {
            return false
        } catch (_: Exception) {
            return false
        }

        if (recorder.state != AudioRecord.STATE_INITIALIZED) {
            recorder.release()
            return false
        }

        running = true
        _state.value = _state.value.copy(active = true)

        val thread = Thread({
            val pcm = ShortArray(FFT_SIZE)
            val re = DoubleArray(FFT_SIZE)
            val im = DoubleArray(FFT_SIZE)
            val mag = DoubleArray(FFT_SIZE / 2)
            try {
                recorder.startRecording()
                while (running) {
                    val read = recorder.read(pcm, 0, FFT_SIZE)
                    if (read <= 0) continue

                    var sumSq = 0.0
                    for (i in 0 until FFT_SIZE) {
                        val norm = if (i < read) pcm[i] / 32768.0 else 0.0
                        sumSq += norm * norm
                        re[i] = norm * hannWindow[i]
                        im[i] = 0.0
                    }

                    val rms = sqrt(sumSq / max(1, read))
                    val db = if (rms > 1e-6) (20.0 * log10(rms)).coerceIn(-80.0, 0.0) else -80.0

                    fftRadix2(re, im)
                    for (k in 0 until FFT_SIZE / 2) {
                        mag[k] = sqrt(re[k] * re[k] + im[k] * im[k])
                    }

                    // Dominant bin above DC/rumble (bin >= 3 -> ~47 Hz .. 4000 Hz)
                    val maxBinLimit = min(FFT_SIZE / 2 - 2, (4000 * FFT_SIZE) / SAMPLE_RATE)
                    var peakIdx = 3
                    var peakVal = 0.0
                    for (k in 3..maxBinLimit) {
                        if (mag[k] > peakVal) {
                            peakVal = mag[k]
                            peakIdx = k
                        }
                    }

                    val hz = if (peakVal > 2.5 && db > -55.0) {
                        val left = mag[peakIdx - 1]
                        val center = mag[peakIdx]
                        val right = mag[peakIdx + 1]
                        val denom = left - 2.0 * center + right
                        val delta = if (kotlin.math.abs(denom) > 1e-9) {
                            (0.5 * (left - right) / denom).coerceIn(-0.5, 0.5)
                        } else 0.0
                        ((peakIdx + delta) * SAMPLE_RATE.toDouble()) / FFT_SIZE
                    } else 0.0

                    val scaleRef = max(12.0, peakVal)
                    val bins = List(SPECTRUM_BINS) { b ->
                        val startK = 2 + b * 4
                        val endK = min(FFT_SIZE / 2 - 1, startK + 3)
                        var localMax = 0.0
                        for (k in startK..endK) {
                            if (mag[k] > localMax) localMax = mag[k]
                        }
                        (localMax / scaleRef).toFloat().coerceIn(0f, 1f)
                    }

                    val step = max(1, FFT_SIZE / WAVE_POINTS)
                    val wave = List(WAVE_POINTS) { w ->
                        val idx = min(read - 1, w * step)
                        (if (idx >= 0) pcm[idx] / 32768f else 0f).coerceIn(-1f, 1f)
                    }

                    val sample = AcousticSample(
                        db = db,
                        hz = hz,
                        bins = bins,
                        wave = wave,
                        active = running
                    )
                    _state.value = sample
                    if (onSample != null) {
                        mainHandler.post {
                            if (running) onSample(sample)
                        }
                    }
                }
            } catch (_: Throwable) {
            } finally {
                try {
                    if (recorder.recordingState == AudioRecord.RECORDSTATE_RECORDING) {
                        recorder.stop()
                    }
                } catch (_: Throwable) {
                }
                recorder.release()
            }
        }, "PhysAcousticFFT")

        workerThread = thread
        thread.start()
        return true
    }

    fun stop() {
        running = false
        workerThread?.interrupt()
        workerThread = null
        _state.value = _state.value.copy(active = false)
    }

    private fun fftRadix2(re: DoubleArray, im: DoubleArray) {
        val n = re.size
        var j = 0
        for (i in 1 until n) {
            var bit = n shr 1
            while ((j and bit) != 0) {
                j = j xor bit
                bit = bit shr 1
            }
            j = j xor bit
            if (i < j) {
                val tr = re[i]; re[i] = re[j]; re[j] = tr
                val ti = im[i]; im[i] = im[j]; im[j] = ti
            }
        }
        var len = 2
        while (len <= n) {
            val half = len shr 1
            val ang = -2.0 * PI / len
            val wLenRe = cos(ang)
            val wLenIm = sin(ang)
            var i = 0
            while (i < n) {
                var wRe = 1.0
                var wIm = 0.0
                for (k in 0 until half) {
                    val uRe = re[i + k]
                    val uIm = im[i + k]
                    val vRe = re[i + k + half] * wRe - im[i + k + half] * wIm
                    val vIm = re[i + k + half] * wIm + im[i + k + half] * wRe
                    re[i + k] = uRe + vRe
                    im[i + k] = uIm + vIm
                    re[i + k + half] = uRe - vRe
                    im[i + k + half] = uIm - vIm
                    val nextRe = wRe * wLenRe - wIm * wLenIm
                    wIm = wRe * wLenIm + wIm * wLenRe
                    wRe = nextRe
                }
                i += len
            }
            len = len shl 1
        }
    }
}
