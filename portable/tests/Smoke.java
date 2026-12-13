import java.nio.charset.StandardCharsets;
import org.tunecore.TuneCore;
public class Smoke {
    public static void main(String[] args) {
        try (TuneCore t = new TuneCore()) {
            t.call("{\"op\":\"start\",\"rate\":48000}", null);
            t.push(new float[48000]);
            String data = new String(t.call("{\"op\":\"finish\"}", null), StandardCharsets.UTF_8);
            if (!data.contains("\"samples\":12000") || !data.contains("unassigned")) throw new AssertionError(data);
            try {
                t.call("{\"op\":\"finish\"}", null);
                throw new AssertionError("Expected idle error");
            } catch (IllegalArgumentException ex) {
                if (!ex.getMessage().contains("idle")) throw ex;
            }
        }
    }
}
