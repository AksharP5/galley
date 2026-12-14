package dev.galley;

import static org.junit.Assert.fail;

import android.content.Intent;
import android.os.Bundle;
import android.os.SystemClock;
import androidx.test.core.app.ActivityScenario;
import androidx.test.core.app.ApplicationProvider;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;

public final class ReplyTest {
    @Test public void streamingReply() {
        run(0);
    }

    @Test public void timelines() {
        for (int round = 0; round < 4; round++) {
            run(round % 2 == 0 ? 9154 : 9153);
            run(round % 2 == 0 ? 9153 : 9154);
        }
    }

    private void run(int port) {
        var intent = new Intent(ApplicationProvider.getApplicationContext(), ReplyActivity.class)
            .putExtra("port", port);
        try (var scenario = ActivityScenario.<ReplyActivity>launch(intent)) {
            var result = new AtomicReference<>("");
            long deadline = SystemClock.elapsedRealtime() + 75000;
            while (SystemClock.elapsedRealtime() < deadline) {
                scenario.onActivity(activity -> result.set(activity.reply.getTitle()));
                String title = result.get();
                if (title != null && title.startsWith("failed")) fail(title);
                if (port == 0 && "passed".equals(title)) return;
                if (port != 0 && title != null && title.startsWith("sample ")) {
                    var status = new Bundle();
                    status.putString("stream", "\n" + title + "\n");
                    InstrumentationRegistry.getInstrumentation().sendStatus(2, status);
                    return;
                }
                SystemClock.sleep(100);
            }
            fail("Streaming did not finish, page title " + result.get());
        }
    }
}
