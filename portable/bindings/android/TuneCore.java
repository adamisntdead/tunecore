package org.tunecore;
import java.nio.charset.StandardCharsets;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;

/** Kotlin-compatible JNI wrapper. Keep this class name unchanged when shrinking. */
public final class TuneCore implements AutoCloseable {
    static { System.loadLibrary("tunecore_jni"); }
    private static native long create();
    private static native byte[] run(long h, byte[] header, byte[] body);
    private static native void release(long h);
    private long handle = create();
    public synchronized byte[] call(String json, byte[] payload) {
        if (handle == 0) throw new IllegalStateException("closed");
        return run(handle, json.getBytes(StandardCharsets.UTF_8), payload);
    }
    public byte[] push(float[] mono) {
        ByteBuffer b = ByteBuffer.allocate(Math.multiplyExact(mono.length,4)).order(ByteOrder.LITTLE_ENDIAN);
        b.asFloatBuffer().put(mono);
        return call("{\"op\":\"push\"}", b.array());
    }
    public synchronized void close() {
        if (handle != 0) { release(handle); handle = 0; }
    }
}
