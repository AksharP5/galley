package com.t3tools.t3code;

import android.graphics.Rect;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

@RunWith(AndroidJUnit4.class)
public class ThreadTest {
    private static void collect(View view, StringBuilder text) {
        if (!view.isShown() || view.getAlpha() == 0) return;
        if (view.getGlobalVisibleRect(new Rect())) {
            if (view instanceof TextView) text.append(((TextView) view).getText()).append(' ');
            if (view.isClickable() && view.getContentDescription() != null) {
                text.append(view.getContentDescription()).append(' ');
            }
        }
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++) collect(group.getChildAt(i), text);
        }
    }

    @Test public void streamingReply() throws Exception {
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            boolean started = false;
            boolean streamed = false;
            int settled = 0;
            StringBuilder text = new StringBuilder();
            // onActivity waits for UI idle, which can skip the entire stream.
            AtomicReference<View> root = new AtomicReference<>();
            app.onActivity(activity -> root.set(activity.getWindow().getDecorView()));
            for (int i = 0; i < 600; i++) {
                text.setLength(0);
                InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> collect(root.get(), text));
                if (text.indexOf("Calculating") >= 0) started = true;
                boolean paragraph = text.indexOf("Sixty seconds") >= 0;
                boolean code = text.indexOf("seconds = 60") >= 0;
                if (paragraph && !code) streamed = true;
                settled = paragraph && code ? settled + 1 : 0;
                if (settled == 5) {
                    assertTrue("Missing draft or stream: initial=" + started + ", partial=" + streamed,
                        started && streamed);
                    assertTrue("Missing code wrap action", text.indexOf("Wrap lines") >= 0);
                    assertEquals(-1, text.indexOf("Calculating"));
                    Samples.measure(() -> {
                      text.setLength(0);
                      InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> collect(root.get(), text));
                      return text.toString();
                    });
                    return;
                }
                Thread.sleep(100);
            }
            fail("Partial reply seen: " + started + ". Last text: " + text);
        }
    }
}
