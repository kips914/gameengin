package com.astraforge.engine.tools;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InterruptedIOException;

/** Bounded input for the Android demo's external model picker. Caller closes the stream. */
public final class BoundedModelInput {
    public static final int MAX_BYTES = 2 * 1024 * 1024;
    private BoundedModelInput() {}

    public static byte[] read(InputStream in) throws IOException {
        if (in == null) throw new IOException("Cannot open model");
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int total = 0;
        while (true) {
            if (Thread.currentThread().isInterrupted()) throw new InterruptedIOException("Import cancelled");
            // Read at most one byte past the limit so exact-limit files are accepted.
            int n = in.read(buf, 0, Math.min(buf.length, MAX_BYTES - total + 1));
            if (n < 0) break;
            if (n == 0) {
                int one = in.read();
                if (one < 0) break;
                if (total == MAX_BYTES) throw new IOException("Model exceeds 2 MiB");
                out.write(one); total++;
            } else {
                if (n > MAX_BYTES - total) throw new IOException("Model exceeds 2 MiB");
                out.write(buf, 0, n); total += n;
            }
        }
        if (total == 0) throw new IOException("Model is empty");
        return out.toByteArray();
    }
}
