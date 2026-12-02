package com.astraforge.engine.audio;

import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioTrack;
import com.astraforge.engine.math.Vec3;
import java.util.concurrent.ConcurrentLinkedQueue;

/**
 * EchoWave™ — Real-Time 3D Spatial & Physical Acoustic Audio Engine for Android (Zero Permissions!).
 * Synthesizes stereo 44.1 kHz 16-bit PCM in real time with:
 *  - 3D Stereo Azimuth Panning + Inverse-Distance Attenuation
 *  - Schroeder Comb-Filter City-Canyon Acoustic Reverb
 *  - Physical Material Modal Synthesis (Metal Bell, Crystal Glass, Stone Clack, Matte Ceramic, Water Splash!)
 */
public final class SpatialAudioEngine {
    private static final int SAMPLE_RATE = 44100;
    private static final int CHUNK_FRAMES = 512;

    private static final class Voice3D {
        float[] freqs;
        float[] phases;
        float env;
        float decayPerSample;
        float panL;
        float panR;
        boolean isSplash;
        boolean isExplosion;
        int explosionType;
        float rumbleState;
        int ageSamples;
    }

    private volatile boolean running = false;
    private volatile boolean enabled = true;
    private volatile boolean reverbEnabled = true;
    private volatile boolean ambientEnabled = false;
    private volatile float masterVolume = 0.78f;

    private final Vec3 listenerPos = new Vec3(0f, 1.2f, 4.15f);
    private float listenerYaw = 0.48f;
    private long lastTriggerMs = 0L;

    private final ConcurrentLinkedQueue<Voice3D> pendingVoices = new ConcurrentLinkedQueue<Voice3D>();
    private Thread mixerThread;

    public void start() {
        if (running) return;
        running = true;
        mixerThread = new Thread(new Runnable() {
            public void run() {
                runAudioLoop();
            }
        }, "AstraEchoWave3D");
        mixerThread.setDaemon(true);
        mixerThread.start();
    }

    public void stop() {
        running = false;
    }

    public boolean isSpatialAudioEnabled() { return enabled; }
    public void setSpatialAudioEnabled(boolean val) { this.enabled = val; }
    public boolean isReverbEnabled() { return reverbEnabled; }
    public void setReverbEnabled(boolean val) { this.reverbEnabled = val; }
    public boolean isAmbientEnabled() { return ambientEnabled; }
    public void setAmbientEnabled(boolean val) { this.ambientEnabled = val; }
    public void setMasterVolume(float vol) { this.masterVolume = Math.max(0f, Math.min(1f, vol)); }

    public void updateListener(Vec3 camPos, float camYawRad) {
        listenerPos.set(camPos);
        listenerYaw = camYawRad;
    }

    public void triggerImpact3D(float x, float y, float z, float joules, int soundClass, boolean isWater) {
        if (!enabled || !running) return;
        long now = System.currentTimeMillis();
        if (now - lastTriggerMs < 32L) return;
        lastTriggerMs = now;

        float dx = x - listenerPos.x;
        float dy = y - listenerPos.y;
        float dz = z - listenerPos.z;
        float dist = (float) Math.sqrt(dx * dx + dy * dy + dz * dz);
        float atten = 2.4f / (2.4f + dist * 0.65f);

        // Stereo azimuth pan from camera right vector
        float rightX = (float) Math.cos(listenerYaw);
        float rightZ = (float) -Math.sin(listenerYaw);
        float pan = (dist > 0.05f) ? Math.max(-0.9f, Math.min(0.9f, (dx * rightX + dz * rightZ) / dist)) : 0f;

        Voice3D v = new Voice3D();
        float energyAmp = Math.min(0.90f, 0.16f + (float) Math.sqrt(Math.min(40f, Math.max(0.1f, joules))) * 0.14f);
        v.env = energyAmp * atten;
        v.panL = (float) Math.sqrt(0.5f * (1f - pan));
        v.panR = (float) Math.sqrt(0.5f * (1f + pan));
        v.isSplash = isWater;

        float jitter = 0.95f + (float) Math.random() * 0.10f;
        if (isWater) {
            v.freqs = new float[] { 320f * jitter, 640f * jitter, 980f };
            v.decayPerSample = 0.99972f;
        } else if (soundClass == 0) {
            v.freqs = new float[] { 430f * jitter, 1185f * jitter, 2290f * jitter };
            v.decayPerSample = 0.99982f;
        } else if (soundClass == 1) {
            v.freqs = new float[] { 1520f * jitter, 2740f * jitter, 4180f * jitter };
            v.decayPerSample = 0.99984f;
        } else if (soundClass == 2) {
            v.freqs = new float[] { 295f * jitter, 650f * jitter, 1190f * jitter };
            v.decayPerSample = 0.99945f;
        } else {
            v.freqs = new float[] { 215f * jitter, 475f * jitter, 830f * jitter };
            v.decayPerSample = 0.99950f;
        }
        v.phases = new float[v.freqs.length];
        pendingVoices.offer(v);
    }

    public void triggerExplosion3D(float x, float y, float z, int explosionType, float power) {
        if (!enabled || !running) return;
        float dx = x - listenerPos.x;
        float dy = y - listenerPos.y;
        float dz = z - listenerPos.z;
        float dist = (float) Math.sqrt(dx * dx + dy * dy + dz * dz);
        float atten = 4.5f / (4.5f + dist * 0.42f);

        float rightX = (float) Math.cos(listenerYaw);
        float rightZ = (float) -Math.sin(listenerYaw);
        float pan = (dist > 0.05f) ? Math.max(-0.85f, Math.min(0.85f, (dx * rightX + dz * rightZ) / dist)) : 0f;

        Voice3D v = new Voice3D();
        v.env = Math.min(1.0f, 0.92f * power * atten);
        v.panL = (float) Math.sqrt(0.5f * (1f - pan));
        v.panR = (float) Math.sqrt(0.5f * (1f + pan));
        v.isExplosion = true;
        v.explosionType = explosionType;
        v.decayPerSample = (explosionType == 3) ? 0.999935f : 0.999905f;
        v.freqs = new float[] { (explosionType == 1) ? 140f : 72f, 34f };
        v.phases = new float[2];
        pendingVoices.offer(v);
    }

    private void runAudioLoop() {
        AudioTrack track = null;
        try {
            int minBuf = AudioTrack.getMinBufferSize(
                SAMPLE_RATE,
                AudioFormat.CHANNEL_OUT_STEREO,
                AudioFormat.ENCODING_PCM_16BIT
            );
            int bufBytes = Math.max(minBuf, CHUNK_FRAMES * 4 * 2);
            track = new AudioTrack.Builder()
                .setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_GAME)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build())
                .setAudioFormat(new AudioFormat.Builder()
                    .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                    .setSampleRate(SAMPLE_RATE)
                    .setChannelMask(AudioFormat.CHANNEL_OUT_STEREO)
                    .build())
                .setBufferSizeInBytes(bufBytes)
                .setTransferMode(AudioTrack.MODE_STREAM)
                .build();
            track.play();

            Voice3D[] active = new Voice3D[12];
            int activeCount = 0;
            short[] pcm = new short[CHUNK_FRAMES * 2];
            // Schroeder echo ring buffer (~135ms canyon slapback)
            float[] echoL = new float[6000];
            float[] echoR = new float[6000];
            int echoPtr = 0;
            float brownState = 0f;
            int rng = 1234567;

            while (running) {
                Voice3D incoming;
                while ((incoming = pendingVoices.poll()) != null) {
                    if (activeCount < active.length) {
                        active[activeCount++] = incoming;
                    } else {
                        active[0] = incoming;
                    }
                }

                float vol = enabled ? masterVolume : 0f;
                boolean rev = reverbEnabled;
                boolean amb = ambientEnabled && enabled;

                for (int s = 0; s < CHUNK_FRAMES; s++) {
                    float mixL = 0f;
                    float mixR = 0f;

                    if (amb) {
                        rng = rng * 1664525 + 1013904223;
                        float white = ((rng >> 16) & 0x7FFF) / 16384.0f - 1.0f;
                        brownState = (brownState + 0.018f * white) / 1.018f;
                        mixL += brownState * 0.14f;
                        mixR += brownState * 0.14f;
                    }

                    for (int i = activeCount - 1; i >= 0; i--) {
                        Voice3D v = active[i];
                        v.env *= v.decayPerSample;
                        v.ageSamples++;
                        if (v.env < 0.0008f) {
                            active[i] = active[--activeCount];
                            active[activeCount] = null;
                            continue;
                        }
                        float sig = 0f;
                        if (v.isExplosion) {
                            rng = rng * 1664525 + 1013904223;
                            float white = ((rng >> 16) & 0x7FFF) / 16384.0f - 1.0f;
                            v.rumbleState = v.rumbleState * 0.93f + white * 0.07f;
                            float crack = (v.ageSamples < 1400) ? (white * (1.0f - v.ageSamples / 1400.0f) * 0.85f) : 0f;
                            float dropHz = Math.max(26f, v.freqs[0] * (float) Math.exp(-v.ageSamples * 0.00012f));
                            v.phases[0] += (6.283185f * dropHz) / SAMPLE_RATE;
                            v.phases[1] += (6.283185f * v.freqs[1]) / SAMPLE_RATE;
                            float sub = (float) Math.sin(v.phases[0]) * 0.75f + (float) Math.sin(v.phases[1]) * 0.45f;
                            float raw = (crack + v.rumbleState * 1.45f + sub) * v.env;
                            sig = (float) Math.tanh(raw * 1.35f);
                        } else if (v.isSplash) {
                            rng = rng * 1664525 + 1013904223;
                            float n = ((rng >> 16) & 0x7FFF) / 16384.0f - 1.0f;
                            float chirpF = v.freqs[0] + v.ageSamples * 0.045f;
                            v.phases[0] += (6.283185f * chirpF) / SAMPLE_RATE;
                            sig = (n * 0.55f + (float) Math.sin(v.phases[0]) * 0.45f) * v.env;
                        } else {
                            for (int k = 0; k < v.freqs.length; k++) {
                                v.phases[k] += (6.283185f * v.freqs[k]) / SAMPLE_RATE;
                                if (v.phases[k] > 6.283185f) v.phases[k] -= 6.283185f;
                                sig += (float) Math.sin(v.phases[k]) * (v.env / (k + 1.15f));
                            }
                        }
                        mixL += sig * v.panL;
                        mixR += sig * v.panR;
                    }

                    if (rev) {
                        float dL = echoL[echoPtr];
                        float dR = echoR[echoPtr];
                        echoL[echoPtr] = mixL + dR * 0.32f;
                        echoR[echoPtr] = mixR + dL * 0.32f;
                        echoPtr = (echoPtr + 1) % echoL.length;
                        mixL += dL * 0.28f;
                        mixR += dR * 0.28f;
                    }

                    int outL = (int) (Math.max(-1f, Math.min(1f, mixL * vol)) * 32760f);
                    int outR = (int) (Math.max(-1f, Math.min(1f, mixR * vol)) * 32760f);
                    pcm[s * 2] = (short) outL;
                    pcm[s * 2 + 1] = (short) outR;
                }
                track.write(pcm, 0, pcm.length);
            }
        } catch (Throwable ignored) {
            // Gracefully ignore audio init issues on headless emulators
        } finally {
            if (track != null) {
                try { track.stop(); track.release(); } catch (Throwable ignored) {}
            }
        }
    }
}
