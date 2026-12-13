import java.nio.charset.StandardCharsets;
import org.tunecore.TuneCore;
import java.nio.file.Files;
import java.nio.file.Paths;
public class Smoke {
    public static void main(String[] args) throws Exception {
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
            if (args.length == 1) {
                t.call("{\"op\":\"load\"}", Files.readAllBytes(Paths.get(args[0],"index.tcd")));
                t.call("{\"op\":\"scores\"}", Files.readAllBytes(Paths.get(args[0],"index.tcs")));
                byte[] audio=Files.readAllBytes(Paths.get(args[0],"set.raw"));
                byte[] block=java.util.Arrays.copyOfRange(audio,0,480000);
                String pick=new String(t.call("{\"op\":\"query\"}",block),StandardCharsets.UTF_8);
                if (!pick.contains("\"tid\":\"2\"") || !pick.contains("\"shift\":3"))
                    throw new AssertionError(pick);
                t.call("{\"op\":\"start\"}",null);
                t.call("{\"op\":\"push\"}",block);
                String done=new String(t.call("{\"op\":\"finish\"}",null),StandardCharsets.UTF_8);
                if (!done.contains("\"samples\":120000") || done.contains("\"events\":[]"))
                    throw new AssertionError("transcription");
                System.out.println("JNI recognised and transcribed 10 seconds");
            }
        }
    }
}
