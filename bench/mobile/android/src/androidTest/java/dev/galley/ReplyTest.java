package dev.galley;

import static org.junit.Assert.assertEquals;

import android.content.Intent;
import android.os.SystemClock;
import androidx.test.core.app.ApplicationProvider;
import androidx.test.core.app.ActivityScenario;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;

public final class ReplyTest {
    @Test public void streamingReply() {
        run(false);
    }

    @Test public void timeline() {
        run(true);
    }

    private void run(boolean timeline) {
        var intent = new Intent(ApplicationProvider.getApplicationContext(), ReplyActivity.class)
            .putExtra("timeline", timeline);
        try (var scenario = ActivityScenario.<ReplyActivity>launch(intent)) {
            var result = new AtomicReference<>("");
            long deadline = SystemClock.elapsedRealtime() + 75000;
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
