package com.t3tools.nitrotrial;

import android.graphics.Rect;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;
import androidx.test.core.app.ActivityScenario;
import org.junit.Test;
import static org.junit.Assert.fail;

public class ReplyTest {
  private static void collect(View view, StringBuilder text) {
    if (!view.isShown() || view.getAlpha() == 0f || !view.getGlobalVisibleRect(new Rect())) return;
    if (view instanceof TextView) text.append(((TextView) view).getText()).append('\n');
    if (view instanceof ViewGroup) {
      ViewGroup group = (ViewGroup) view;
      for (int i = 0; i < group.getChildCount(); ++i) collect(group.getChildAt(i), text);
    }
  }

  @Test public void streamingReply() {
    try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
      long deadline = SystemClock.elapsedRealtime() + 45000;
      boolean partial = false;
      StringBuilder text = new StringBuilder();
      while (SystemClock.elapsedRealtime() < deadline) {
        text.setLength(0);
        scenario.onActivity(activity -> collect(activity.getWindow().getDecorView(), text));
        // Nitro uses padding spaces for inline code with a background.
        String seen = text.toString().replaceAll(" +", " ");
        if (seen.contains("GalleyStart The build") && !seen.contains("GalleyComplete")) partial = true;
        if (partial && seen.contains("GalleyStart The build passed. Run pnpm test to check the remaining changes. GalleyComplete")) return;
        SystemClock.sleep(100);
      }
      fail("Saw partial reply: " + partial + ". Last text: " + text);
    }
  }
}
