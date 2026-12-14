package fixture;

import android.os.SystemClock;
import android.util.Log;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import static org.junit.Assert.fail;

final class Samples {
  interface Read { String visibleText(); }

  static void measure(Read read) {
    Pattern sample = Pattern.compile("(Sample [0-9]+ [a-z]+ at [0-9]+\\. Checked versions:)((?: v[0-9]{2})+)(?: Done([0-9]+))?");
    String previous = "";
    int settled = 0;
    long deadline = SystemClock.elapsedRealtime() + 120000;
    while (SystemClock.elapsedRealtime() < deadline) {
      String visible = read.visibleText();
      long now = System.currentTimeMillis();
      Matcher match = sample.matcher(visible.replaceAll("\\s+", " "));
      if (match.find()) {
        String line = match.group(1) + " " + match.group(2).length() / 4 + " " +
          (match.group(3) == null ? "0" : match.group(3));
        if (!line.equals(previous)) {
          Log.i("Galley", "Galley " + now + " " + line);
          previous = line;
        }
        settled = line.startsWith("Sample 20 ") && match.group(3) != null ? settled + 1 : 0;
        if (settled == 5) return;
      }
      SystemClock.sleep(16);
    }
    fail("Last sample: " + previous);
  }
}
