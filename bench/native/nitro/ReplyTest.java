package com.t3tools.nitrotrial;

import android.graphics.Rect;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;
import androidx.test.core.app.ActivityScenario;
import org.junit.Test;
import static org.junit.Assert.assertFalse;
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
      while (SystemClock.elapsedRealtime() < deadline) {
        text.setLength(0);
        scenario.onActivity(activity -> collect(activity.getWindow().getDecorView(), text));
        String seen = text.toString();
        if (seen.contains("Calculating")) initial = true;
        boolean answer = seen.contains("Sixty seconds in one minute.");
        if (answer && !seen.contains("Verified.")) partial = true;
        settled = answer && seen.contains("Verified.") ? settled + 1 : 0;
        if (settled == 5) {
          assertTrue("Missing intermediate message", initial && partial);
          assertTrue("Missing code copy control", seen.contains("Copy\n"));
          assertFalse(seen.contains("Calculating"));
          return;
        }
        SystemClock.sleep(100);
      }
      fail("Saw partial reply: " + partial + ". Last text: " + text);
    }
  }
}
