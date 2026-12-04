import com.astraforge.engine.tools.BoundedModelInput;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InterruptedIOException;
import java.util.Arrays;

public class bounded_model_input {
    private static void check(boolean value) { if (!value) throw new AssertionError(); }
    private static void fails(InputStream in, String reason) throws Exception {
        try { BoundedModelInput.read(in); throw new AssertionError("accepted " + reason); }
        catch (IOException ex) { check(ex.getMessage().contains(reason)); }
    }
    public static void main(String[] args) throws Exception {
        byte[] bytes = new byte[BoundedModelInput.MAX_BYTES];
        for (int i = 0; i < bytes.length; i++) bytes[i] = (byte)(i * 31);
        check(Arrays.equals(bytes, BoundedModelInput.read(new ByteArrayInputStream(bytes))));
        fails(new ByteArrayInputStream(new byte[bytes.length + 1]), "exceeds");
        fails(new ByteArrayInputStream(new byte[0]), "empty");
        fails(null, "open");
        InputStream zeroFirst = new ByteArrayInputStream(new byte[]{3, 4}) {
            boolean zero = true;
            public synchronized int read(byte[] b, int off, int len) {
                if (zero) { zero = false; return 0; }
                return super.read(b, off, len);
            }
        };
        check(Arrays.equals(new byte[]{3,4}, BoundedModelInput.read(zeroFirst)));
        InputStream broken = new InputStream() { public int read() throws IOException { throw new IOException("provider failed"); } };
        fails(broken, "provider failed");
        Thread.currentThread().interrupt();
        try { BoundedModelInput.read(new ByteArrayInputStream(bytes)); throw new AssertionError(); }
        catch (InterruptedIOException expected) { } finally { Thread.interrupted(); }
        System.out.println("Android model input: size boundaries, stream errors and cancellation OK");
    }
}
