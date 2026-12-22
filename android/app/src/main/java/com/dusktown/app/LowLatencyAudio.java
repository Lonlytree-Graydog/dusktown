package com.dusktown.app;

import android.content.Context;
import android.content.res.AssetManager;
import android.media.AudioAttributes;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.AudioTimestamp;
import android.media.AudioTrack;
import android.os.Process;
import android.util.Log;
import android.webkit.JavascriptInterface;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.Arrays;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Low-latency sound-effect mixer for the in-app WebView.
 *
 * The WebView's own Web Audio output sits behind Chromium's adaptive output
 * buffering on Android (often 100-300 ms and not reliably reported), which is
 * far too slow for touch-triggered effects. This bridge plays the same WAV
 * samples through a single AudioTrack opened with PERFORMANCE_MODE_LOW_LATENCY
 * and mixes all voices in software on a dedicated urgent-audio thread, so the
 * JS call only enqueues a command (no UI-thread hop) and the sound reaches the
 * speaker in roughly one burst plus the device's low-latency output path.
 *
 * JS side: src/audio.js (CityAudio). Exposed as window.DuskTownAudio; every
 * method runs on the WebView JavaBridge thread and must stay non-blocking.
 */
public final class LowLatencyAudio {
  private static final String TAG = "DuskTownAudio";
  private static final String[] ASSET_PREFIXES = { "public/nodejs/", "nodejs/", "public/", "" };
  private static final int MAX_VOICES = 24;
  private static final int CHANNEL_COUNT = 2;
  private static final int FRAME_BYTES = CHANNEL_COUNT * 2;

  private static final class Sample {
    final short[] pcm;

    Sample(short[] pcm) {
      this.pcm = pcm;
    }
  }

  private static final class LoadItem {
    final String key;
    final String file;

    LoadItem(String key, String file) {
      this.key = key;
      this.file = file;
    }
  }

  private static final class Command {
    static final int PLAY = 1;
    static final int STOP = 2;
    static final int STOP_ALL = 3;

    int type;
    int handle;
    Sample sample;
    float gain;
    float rate;
    float pan;
    boolean loop;
    int fadeInMs;
    int lowpassHz;
    int fadeMs;
  }

  private static final class Voice {
    boolean active;
    int handle;
    Sample sample;
    double pos;
    float rate;
    float gainL;
    float gainR;
    boolean loop;
    long birth;

    int fadePos;
    int fadeFrames;
    float releaseGain;
    float releaseStep;

    boolean lowpass;
    float b0, b1, b2, a1, a2;
    float x1, x2, y1, y2;
  }

  private final Context context;
  private final AssetManager assets;
  private final ConcurrentHashMap<String, Sample> samples = new ConcurrentHashMap<>();
  private final LinkedBlockingQueue<LoadItem> loadQueue = new LinkedBlockingQueue<>();
  private final ConcurrentLinkedQueue<Command> commands = new ConcurrentLinkedQueue<>();
  private final AtomicInteger nextHandle = new AtomicInteger(1);
  private final Voice[] voices = new Voice[MAX_VOICES];
  private final CountDownLatch rateReady = new CountDownLatch(1);
  private final Object pauseLock = new Object();

  private volatile int outRate = 48000;
  private volatile int burstFrames = 192;
  private volatile float masterTarget = 0.85f;
  private volatile boolean paused = false;
  private volatile boolean trackReady = false;
  private volatile int latencyMs = 0;
  private volatile AudioTrack track;

  public LowLatencyAudio(Context context) {
    Context app = context.getApplicationContext();
    this.context = app != null ? app : context;
    this.assets = this.context.getAssets();
    for (int i = 0; i < voices.length; i++) voices[i] = new Voice();

    Thread loader = new Thread(this::loadLoop, "DuskTownAudioLoad");
    loader.setDaemon(true);
    loader.start();
    Thread mixer = new Thread(this::mixerLoop, "DuskTownAudioMix");
    mixer.setDaemon(true);
    mixer.start();
  }

  // ------------------------------------------------------------------ JS API

  @JavascriptInterface
  public void load(String key, String file) {
    if (key == null || file == null || key.isEmpty() || file.isEmpty()) return;
    if (samples.containsKey(key)) return;
    loadQueue.add(new LoadItem(key, file));
  }

  @JavascriptInterface
  public boolean ready() {
    return trackReady;
  }

  @JavascriptInterface
  public boolean has(String key) {
    return key != null && samples.containsKey(key);
  }

  @JavascriptInterface
  public int play(String key, double volume, double rate, double pan, boolean loop, double fadeInMs, double lowpassHz) {
    if (!trackReady || key == null) return 0;
    Sample sample = samples.get(key);
    if (sample == null || sample.pcm.length == 0) return 0;
    int handle = nextHandle.getAndIncrement();
    if (handle <= 0) {
      nextHandle.set(2);
      handle = 1;
    }
    Command c = new Command();
    c.type = Command.PLAY;
    c.handle = handle;
    c.sample = sample;
    c.gain = clamp((float) volume, 0f, 4f);
    c.rate = clamp((float) rate, 0.1f, 4f);
    c.pan = clamp((float) pan, -1f, 1f);
    c.loop = loop;
    c.fadeInMs = (int) clamp((float) fadeInMs, 0f, 10000f);
    c.lowpassHz = (int) clamp((float) lowpassHz, 0f, 22050f);
    commands.add(c);
    return handle;
  }

  @JavascriptInterface
  public void stop(int handle, double fadeMs) {
    if (!trackReady) return;
    Command c = new Command();
    c.type = Command.STOP;
    c.handle = handle;
    c.fadeMs = (int) clamp((float) fadeMs, 0f, 2000f);
    commands.add(c);
  }

  @JavascriptInterface
  public void stopAll() {
    Command c = new Command();
    c.type = Command.STOP_ALL;
    commands.add(c);
  }

  @JavascriptInterface
  public void setMaster(double gain) {
    masterTarget = clamp((float) gain, 0f, 4f);
  }

  @JavascriptInterface
  public void setPaused(boolean value) {
    paused = value;
    synchronized (pauseLock) {
      pauseLock.notifyAll();
    }
  }

  // Estimated delay between a play() call and the sound leaving the speaker:
  // the track's reported output latency plus the one-burst wait before the
  // mixer picks the command up.
  @JavascriptInterface
  public double latencySeconds() {
    int ms = latencyMs;
    return ms > 0 ? ms / 1000.0 : 0.0;
  }

  @JavascriptInterface
  public String info() {
    AudioTrack t = track;
    int mode = -1;
    int underrun = -1;
    if (t != null) {
      try {
        mode = t.getPerformanceMode();
        underrun = t.getUnderrunCount();
      } catch (Throwable ignored) { /* track released */ }
    }
    return "ready=" + trackReady
        + " samples=" + samples.size()
        + " rate=" + outRate
        + " burst=" + burstFrames
        + " mode=" + mode
        + " latencyMs=" + latencyMs
        + " underrun=" + underrun;
  }

  // ---------------------------------------------------------------- loading

  private void loadLoop() {
    Process.setThreadPriority(Process.THREAD_PRIORITY_BACKGROUND);
    try {
      rateReady.await(2, TimeUnit.SECONDS);
    } catch (InterruptedException ignored) { /* load with the default rate */ }
    while (true) {
      LoadItem item;
      try {
        item = loadQueue.take();
      } catch (InterruptedException e) {
        return;
      }
      try {
        byte[] bytes = readAsset(item.file);
        int[] srcRate = new int[1];
        short[] mono = decodeWav(bytes, srcRate);
        if (mono == null || mono.length == 0) {
          Log.w(TAG, "unsupported sample " + item.key + " (" + item.file + ")");
          continue;
        }
        short[] pcm = resample(mono, srcRate[0], outRate);
        samples.put(item.key, new Sample(pcm));
      } catch (Throwable error) {
        Log.w(TAG, "failed to load " + item.key + " (" + item.file + "): " + error);
      }
    }
  }

  private byte[] readAsset(String file) throws Exception {
    String path = file.startsWith("/") ? file.substring(1) : file;
    Exception last = null;
    for (String prefix : ASSET_PREFIXES) {
      String full = prefix + path;
      try (InputStream in = assets.open(full)) {
        ByteArrayOutputStream out = new ByteArrayOutputStream(Math.max(4096, in.available()));
        byte[] buf = new byte[16384];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        return out.toByteArray();
      } catch (Exception error) {
        last = error;
      }
    }
    throw last != null ? last : new Exception("asset not found");
  }

  private static short[] decodeWav(byte[] data, int[] rateOut) {
    if (data == null || data.length < 44) return null;
    if (!(data[0] == 'R' && data[1] == 'I' && data[2] == 'F' && data[3] == 'F')) return null;
    if (!(data[8] == 'W' && data[9] == 'A' && data[10] == 'V' && data[11] == 'E')) return null;
    int format = 0;
    int channels = 0;
    int rate = 0;
    int bits = 0;
    int dataOffset = -1;
    int dataSize = 0;
    int offset = 12;
    while (offset + 8 <= data.length) {
      int size = le32(data, offset + 4);
      int body = offset + 8;
      if (size < 0 || body + size > data.length) size = data.length - body;
      if (chunkIs(data, offset, "fmt ")) {
        if (size >= 16) {
          format = le16(data, body);
          channels = le16(data, body + 2);
          rate = le32(data, body + 4);
          bits = le16(data, body + 14);
        }
      } else if (chunkIs(data, offset, "data")) {
        dataOffset = body;
        dataSize = size;
        break;
      }
      offset = body + size + (size & 1);
    }
    if (dataOffset < 0 || format != 1 || bits != 16 || channels < 1 || channels > 2 || rate <= 0) return null;
    int frames = dataSize / (2 * channels);
    short[] pcm = new short[frames];
    int p = dataOffset;
    if (channels == 1) {
      for (int i = 0; i < frames; i++) {
        pcm[i] = (short) ((data[p] & 0xFF) | (data[p + 1] << 8));
        p += 2;
      }
    } else {
      for (int i = 0; i < frames; i++) {
        int l = (short) ((data[p] & 0xFF) | (data[p + 1] << 8));
        int r = (short) ((data[p + 2] & 0xFF) | (data[p + 3] << 8));
        pcm[i] = (short) ((l + r) / 2);
        p += 4;
      }
    }
    rateOut[0] = rate;
    return pcm;
  }

  private static short[] resample(short[] pcm, int srcRate, int dstRate) {
    if (srcRate == dstRate || pcm.length < 2) return pcm;
    int outLen = Math.max(1, (int) Math.round((double) pcm.length * dstRate / srcRate));
    short[] out = new short[outLen];
    double step = (double) srcRate / dstRate;
    int last = pcm.length - 1;
    for (int i = 0; i < outLen; i++) {
      double p = i * step;
      int i0 = (int) p;
      if (i0 >= last) {
        out[i] = pcm[last];
        continue;
      }
      double frac = p - i0;
      out[i] = (short) Math.round(pcm[i0] + (pcm[i0 + 1] - pcm[i0]) * frac);
    }
    return out;
  }

  private static boolean chunkIs(byte[] data, int offset, String id) {
    return data[offset] == id.charAt(0) && data[offset + 1] == id.charAt(1)
        && data[offset + 2] == id.charAt(2) && data[offset + 3] == id.charAt(3);
  }

  private static int le16(byte[] data, int i) {
    return (data[i] & 0xFF) | ((data[i + 1] & 0xFF) << 8);
  }

  private static int le32(byte[] data, int i) {
    return (data[i] & 0xFF) | ((data[i + 1] & 0xFF) << 8)
        | ((data[i + 2] & 0xFF) << 16) | ((data[i + 3] & 0xFF) << 24);
  }

  // ------------------------------------------------------------------ mixer

  private void mixerLoop() {
    Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO);
    AudioManager manager = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
    int rate = 48000;
    int burst = 192;
    if (manager != null) {
      rate = parsePositive(manager.getProperty(AudioManager.PROPERTY_OUTPUT_SAMPLE_RATE), rate);
      burst = parsePositive(manager.getProperty(AudioManager.PROPERTY_OUTPUT_FRAMES_PER_BUFFER), burst);
    }
    outRate = rate;
    burstFrames = burst;
    rateReady.countDown();

    AudioTrack t = buildTrack(rate, burst);
    if (t == null) {
      Log.w(TAG, "AudioTrack unavailable; Web Audio fallback stays active");
      return;
    }
    track = t;
    trackReady = true;
    try {
      t.play();
    } catch (Throwable error) {
      Log.w(TAG, "AudioTrack.play failed: " + error);
      trackReady = false;
      track = null;
      safeRelease(t);
      return;
    }
    Log.i(TAG, "track ready rate=" + rate + " burst=" + burst
        + " mode=" + t.getPerformanceMode() + " bufferFrames=" + t.getBufferSizeInFrames());

    float[] mixL = new float[burst];
    float[] mixR = new float[burst];
    short[] out = new short[burst * CHANNEL_COUNT];
    float master = masterTarget;
    float masterCoef = (float) (1.0 - Math.exp(-1.0 / (0.03 * rate)));
    long birthCounter = 1;
    boolean playing = true;
    long lastLatencyPoll = 0;

    while (true) {
      if (paused) {
        if (playing) {
          try {
            t.pause();
          } catch (Throwable ignored) { /* already paused */ }
          playing = false;
        }
        synchronized (pauseLock) {
          if (paused) {
            try {
              pauseLock.wait(100);
            } catch (InterruptedException e) {
              break;
            }
          }
        }
        continue;
      }
      if (!playing) {
        try {
          t.play();
        } catch (Throwable error) {
          Log.w(TAG, "AudioTrack resume failed: " + error);
        }
        playing = true;
        master = masterTarget;
      }

      Command c;
      while ((c = commands.poll()) != null) {
        if (c.type == Command.PLAY) {
          Voice v = pickVoice();
          startVoice(v, c, birthCounter++, rate);
        } else if (c.type == Command.STOP) {
          releaseVoice(c.handle, c.fadeMs, rate);
        } else if (c.type == Command.STOP_ALL) {
          for (Voice v : voices) {
            if (v.active) beginRelease(v, 30, rate);
          }
        }
      }

      Arrays.fill(mixL, 0f);
      Arrays.fill(mixR, 0f);
      for (Voice v : voices) {
        if (v.active) renderVoice(v, mixL, mixR, burst);
      }

      float target = masterTarget;
      for (int i = 0; i < burst; i++) {
        master += (target - master) * masterCoef;
        float l = mixL[i] * master;
        float r = mixR[i] * master;
        out[i * CHANNEL_COUNT] = clamp16(l);
        out[i * CHANNEL_COUNT + 1] = clamp16(r);
      }

      int written;
      try {
        written = t.write(out, 0, burst * CHANNEL_COUNT, AudioTrack.WRITE_BLOCKING);
      } catch (Throwable error) {
        written = AudioTrack.ERROR_INVALID_OPERATION;
      }
      if (written < 0) {
        try {
          Thread.sleep(10);
        } catch (InterruptedException e) {
          break;
        }
      }

      long now = System.nanoTime();
      if (now - lastLatencyPoll > 500_000_000L) {
        lastLatencyPoll = now;
        updateLatency(t, now, rate);
      }
    }
    safeRelease(t);
  }

  // Estimate the delay from a written frame to it leaving the speaker using
  // AudioTrack's output timestamp (frame position + the monotonic time it is
  // presented) together with the current playback head. The JS side uses this
  // to fire footsteps early by exactly the output latency.
  private void updateLatency(AudioTrack t, long now, int rate) {
    try {
      AudioTimestamp timestamp = new AudioTimestamp();
      if (!t.getTimestamp(timestamp) || timestamp.nanoTime <= 0) return;
      double head = t.getPlaybackHeadPosition() & 0xFFFFFFFFL;
      double presented = timestamp.framePosition & 0xFFFFFFFFL;
      double ahead = head - presented;
      if (ahead < -2147483648.0) ahead += 4294967296.0;
      else if (ahead > 2147483648.0) ahead -= 4294967296.0;
      double seconds = (timestamp.nanoTime - now) / 1e9 + ahead / rate;
      if (seconds > 0.0005 && seconds < 0.5) {
        latencyMs = Math.min(220, (int) Math.round(seconds * 1000.0));
      }
    } catch (Throwable ignored) { /* timestamp unsupported on this device */ }
  }

  private AudioTrack buildTrack(int rate, int burst) {
    int minBytes = AudioTrack.getMinBufferSize(rate, AudioFormat.CHANNEL_OUT_STEREO, AudioFormat.ENCODING_PCM_16BIT);
    int wantFrames = Math.max(burst * 2, minBytes > 0 ? (minBytes + FRAME_BYTES - 1) / FRAME_BYTES : 0);
    int bufferBytes = wantFrames * FRAME_BYTES;
    AudioAttributes attributes = new AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_GAME)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build();
    AudioFormat format = new AudioFormat.Builder()
        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
        .setSampleRate(rate)
        .setChannelMask(AudioFormat.CHANNEL_OUT_STEREO)
        .build();
    AudioTrack t = null;
    try {
      t = new AudioTrack.Builder()
          .setAudioAttributes(attributes)
          .setAudioFormat(format)
          .setBufferSizeInBytes(bufferBytes)
          .setTransferMode(AudioTrack.MODE_STREAM)
          .setPerformanceMode(AudioTrack.PERFORMANCE_MODE_LOW_LATENCY)
          .build();
    } catch (Throwable error) {
      Log.w(TAG, "low-latency AudioTrack rejected: " + error);
    }
    if (t != null && t.getState() == AudioTrack.STATE_INITIALIZED) return t;
    safeRelease(t);
    // Some devices reject the low-latency builder; a plain streaming track
    // still beats the WebView's Web Audio path.
    try {
      t = new AudioTrack.Builder()
          .setAudioAttributes(attributes)
          .setAudioFormat(format)
          .setBufferSizeInBytes(bufferBytes)
          .setTransferMode(AudioTrack.MODE_STREAM)
          .build();
      if (t.getState() == AudioTrack.STATE_INITIALIZED) return t;
    } catch (Throwable error) {
      Log.w(TAG, "AudioTrack init failed: " + error);
    }
    safeRelease(t);
    return null;
  }

  private void startVoice(Voice v, Command c, long birth, int rate) {
    v.active = true;
    v.handle = c.handle;
    v.sample = c.sample;
    v.pos = 0;
    v.rate = c.rate;
    double angle = (c.pan + 1.0) * 0.25 * Math.PI;
    v.gainL = (float) (c.gain * Math.cos(angle));
    v.gainR = (float) (c.gain * Math.sin(angle));
    v.loop = c.loop;
    v.birth = birth;
    v.fadePos = 0;
    v.fadeFrames = c.fadeInMs > 0 ? Math.max(1, Math.round(c.fadeInMs * rate / 1000f)) : 0;
    v.releaseGain = 0f;
    v.releaseStep = 0f;
    v.x1 = 0f;
    v.x2 = 0f;
    v.y1 = 0f;
    v.y2 = 0f;
    v.lowpass = c.lowpassHz > 0 && c.lowpassHz < rate / 2;
    if (v.lowpass) {
      double w0 = 2.0 * Math.PI * c.lowpassHz / rate;
      double cos = Math.cos(w0);
      double alpha = Math.sin(w0) / (2.0 * 0.7071);
      double a0 = 1.0 + alpha;
      v.b0 = (float) ((1.0 - cos) / 2.0 / a0);
      v.b1 = (float) ((1.0 - cos) / a0);
      v.b2 = v.b0;
      v.a1 = (float) (-2.0 * cos / a0);
      v.a2 = (float) ((1.0 - alpha) / a0);
    }
  }

  private Voice pickVoice() {
    Voice steal = null;
    for (Voice v : voices) {
      if (!v.active) return v;
      if (steal == null) {
        steal = v;
        continue;
      }
      boolean better = (!v.loop && steal.loop) || (v.loop == steal.loop && v.birth < steal.birth);
      if (better) steal = v;
    }
    return steal != null ? steal : voices[0];
  }

  private void beginRelease(Voice v, int fadeMs, int rate) {
    if (fadeMs <= 0) {
      v.active = false;
      v.loop = false;
      return;
    }
    int frames = Math.max(1, Math.round(fadeMs * rate / 1000f));
    v.releaseStep = 1f / frames;
    v.releaseGain = 1f;
  }

  private void releaseVoice(int handle, int fadeMs, int rate) {
    for (Voice v : voices) {
      if (v.active && v.handle == handle) {
        beginRelease(v, fadeMs, rate);
        return;
      }
    }
  }

  private void renderVoice(Voice v, float[] mixL, float[] mixR, int frames) {
    final short[] pcm = v.sample.pcm;
    final int len = pcm.length;
    if (len == 0) {
      v.active = false;
      return;
    }
    final double step = v.rate;
    final boolean loop = v.loop;
    final float gainL = v.gainL;
    final float gainR = v.gainR;
    final boolean useLowpass = v.lowpass;
    double pos = v.pos;
    float fadePos = v.fadePos;
    int fadeFrames = v.fadeFrames;
    float releaseGain = v.releaseGain;
    float releaseStep = v.releaseStep;

    for (int i = 0; i < frames; i++) {
      if (pos >= len) {
        if (loop) {
          pos %= len;
        } else {
          v.active = false;
          break;
        }
      }
      int i0 = (int) pos;
      float frac = (float) (pos - i0);
      int i1;
      if (i0 + 1 < len) i1 = i0 + 1;
      else if (loop) i1 = 0;
      else i1 = len - 1;
      float s = pcm[i0] + (pcm[i1] - pcm[i0]) * frac;
      pos += step;

      if (useLowpass) {
        float y = v.b0 * s + v.b1 * v.x1 + v.b2 * v.x2 - v.a1 * v.y1 - v.a2 * v.y2;
        v.x2 = v.x1;
        v.x1 = s;
        v.y2 = v.y1;
        v.y1 = y;
        s = y;
      }

      float env = 1f;
      if (fadeFrames > 0) {
        if (fadePos < fadeFrames) fadePos += 1f;
        env = fadePos / fadeFrames;
        if (fadePos >= fadeFrames) fadeFrames = 0;
      }
      if (releaseStep > 0f) {
        releaseGain -= releaseStep;
        if (releaseGain <= 0f) {
          releaseGain = 0f;
          v.active = false;
          v.pos = pos;
          v.fadePos = (int) fadePos;
          v.fadeFrames = fadeFrames;
          v.releaseGain = releaseGain;
          v.releaseStep = releaseStep;
          return;
        }
        env *= releaseGain;
      }
      mixL[i] += s * gainL * env;
      mixR[i] += s * gainR * env;
    }
    v.pos = loop ? (pos % len) : pos;
    v.fadePos = (int) fadePos;
    v.fadeFrames = fadeFrames;
    v.releaseGain = releaseGain;
    v.releaseStep = releaseStep;
  }

  private static int parsePositive(String value, int fallback) {
    if (value == null) return fallback;
    try {
      int parsed = Integer.parseInt(value.trim());
      return parsed > 0 ? parsed : fallback;
    } catch (NumberFormatException error) {
      return fallback;
    }
  }

  private static float clamp(float value, float min, float max) {
    if (Float.isNaN(value)) return min;
    return Math.max(min, Math.min(max, value));
  }

  private static short clamp16(float value) {
    int rounded = Math.round(value);
    if (rounded > 32767) return 32767;
    if (rounded < -32768) return -32768;
    return (short) rounded;
  }

  private static void safeRelease(AudioTrack t) {
    if (t == null) return;
    try {
      t.stop();
    } catch (Throwable ignored) { /* not playing */ }
    try {
      t.release();
    } catch (Throwable ignored) { /* already released */ }
  }
}
