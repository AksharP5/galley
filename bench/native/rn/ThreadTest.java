package com.t3tools.t3code;

import android.graphics.Rect;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class ThreadTest {
    private static void collect(View view, StringBuilder text) {
        if (!view.isShown() || view.getAlpha() == 0) return;
        if (view instanceof TextView && view.getGlobalVisibleRect(new Rect())) {
            text.append(((TextView) view).getText()).append(' ');
        }
        if (view instanceof ViewGroup group) {
            for (int i = 0; i < group.getChildCount(); i++) collect(group.getChildAt(i), text);
        }
    }

    @Test public void streamingReply() throws Exception {
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            boolean started = false;
            StringBuilder text = new StringBuilder();
            for (int i = 0; i < 600; i++) {
                text.setLength(0);
                app.onActivity(activity -> collect(activity.getWindow().getDecorView(), text));
                if (text.indexOf("Calculating") >= 0) started = true;
                if (text.indexOf("Sixty seconds") >= 0 && text.indexOf("seconds = 60") >= 0) {
                    assertTrue("Missing partial reply", started);
                    assertEquals(-1, text.indexOf("Calculating"));
                    return;
                }
                Thread.sleep(100);
            }
            fail("Partial reply seen: " + started + ". Last text: " + text);
        }
    }
}
