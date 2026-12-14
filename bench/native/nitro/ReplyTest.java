package com.t3tools.nitrotrial;

import android.graphics.Rect;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

public class ReplyTest {
  private static void collect(View view, StringBuilder text) {
    if (!view.isShown() || view.getAlpha() == 0f || !view.getGlobalVisibleRect(new Rect())) return;
    if (view instanceof TextView) text.append(((TextView) view).getText()).append('\n');
    // The code block is drawn on a canvas. Its copy button exposes a label.
    if (view.isClickable() && "Copy".equals(view.getContentDescription())) {
      text.append("Copy\n");
    }
    if (view instanceof ViewGroup) {
      ViewGroup group = (ViewGroup) view;
      for (int i = 0; i < group.getChildCount(); ++i) collect(group.getChildAt(i), text);
    }
  }

  @Test public void streamingReply() {
    try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
      long deadline = SystemClock.elapsedRealtime() + 45000;
      boolean initial = false;
      boolean partial = false;
      int settled = 0;
      StringBuilder text = new StringBuilder();
      // ActivityScenario.onActivity waits for UI idle, which can skip the entire stream.
      AtomicReference<View> root = new AtomicReference<>();
      scenario.onActivity(activity -> root.set(activity.getWindow().getDecorView()));
      while (SystemClock.elapsedRealtime() < deadline) {
        text.setLength(0);
        InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> collect(root.get(), text));
        String seen = text.toString();
        if (seen.contains("Calculating")) initial = true;
        boolean answer = seen.contains("Sixty seconds in one minute.");
        if (answer && !seen.contains("Verified.")) partial = true;
        boolean complete = answer && seen.contains("Verified.") && seen.contains("Copy\n")
          && !seen.contains("Calculating");
        settled = complete ? settled + 1 : 0;
        if (settled == 5) {
          assertTrue("Missing draft or stream: initial=" + initial + ", partial=" + partial, initial && partial);
          Samples.measure(() -> {
            text.setLength(0);
            InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> collect(root.get(), text));
            return text.toString();
          });
          return;
        }
        SystemClock.sleep(100);
      }
      fail("Unsettled reply: initial=" + initial + ", partial=" + partial + ", last text=" + text);
    }
  }
}
