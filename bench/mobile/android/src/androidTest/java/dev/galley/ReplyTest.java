package dev.galley;

import static org.junit.Assert.assertEquals;

import android.os.SystemClock;
import androidx.test.core.app.ActivityScenario;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;

public final class ReplyTest {
    @Test public void streamingReply() {
        try (var scenario = ActivityScenario.launch(ReplyActivity.class)) {
            var result = new AtomicReference<>("");
            long deadline = SystemClock.elapsedRealtime() + 20000;
            while (SystemClock.elapsedRealtime() < deadline) {
                scenario.onActivity(activity -> result.set(activity.reply.getTitle()));
                String title = result.get();
                if ("passed".equals(title) || (title != null && title.startsWith("failed"))) break;
                SystemClock.sleep(100);
            }
            assertEquals("passed", result.get());
        }
    }
}
