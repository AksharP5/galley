package com.t3tools.nitrotrial;

import android.graphics.Rect;
import android.os.SystemClock;
import android.view.View;
import android.view.accessibility.AccessibilityNodeInfo;
import android.util.Log;
import android.view.ViewGroup;
import android.widget.TextView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.Test;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

public class ReplyTest {
  private static void collect(View view, StringBuilder text) {
    if (!view.isShown() || view.getAlpha() == 0f || !view.getGlobalVisibleRect(new Rect())) return;
    if (view instanceof TextView) text.append(((TextView) view).getText()).append('\n');
    if ("TableGridView".equals(view.getClass().getSimpleName())) text.append("[table]\n");
    // The code block is drawn on a canvas. Its copy button exposes a label.
    if (view.isClickable() && "Copy".equals(view.getContentDescription())) {
      text.append("Copy\n");
    }
    if (view instanceof ViewGroup) {
      ViewGroup group = (ViewGroup) view;
      for (int i = 0; i < group.getChildCount(); ++i) collect(group.getChildAt(i), text);
    }
  }

  private static boolean exposes(AccessibilityNodeInfo node, String value) {
    if (node == null) return false;
    if (node.isVisibleToUser() && (String.valueOf(node.getText()).contains(value) ||
        String.valueOf(node.getContentDescription()).contains(value))) return true;
    for (int i = 0; i < node.getChildCount(); i++) {
      if (exposes(node.getChild(i), value)) return true;
    }
    return false;
  }

  private static void readRows(AccessibilityNodeInfo node, List<String> rows, Rect previous) {
    if (node == null) return;
    String text = String.valueOf(node.getText());
    if (node.isVisibleToUser() && (text.contains("Duration") || text.contains("Minute") || text.contains("Hour") || text.contains("Period") || text.contains("Ten minutes"))) {
      Rect rect = new Rect();
      node.getBoundsInScreen(rect);
      AccessibilityNodeInfo grid = node.getParent();
      AccessibilityNodeInfo scroller = grid == null ? null : grid.getParent();
      boolean wide = scroller != null && scroller.isScrollable() && scroller.isFocusable();
      Log.i("Galley", "Row " + text + " " + rect + " heading=" + node.isHeading()
        + " screenReader=" + node.isScreenReaderFocusable() + " keyboard=" + node.isFocusable()
        + " focusableScroller=" + wide);
      if (text.startsWith("Period") || text.startsWith("Ten minutes")) {
        assertTrue("Missing wide table in a focusable scroller", wide);
      }
      boolean separate = !"false".equals(InstrumentationRegistry.getArguments().getString("separateRows"));
      assertTrue("Screen reader focus differs", node.isScreenReaderFocusable() == separate);
      assertTrue("Row takes input focus", !node.isFocusable());
      assertTrue("Missing accessibility focus action", node.getActionList().contains(
        AccessibilityNodeInfo.AccessibilityAction.ACTION_ACCESSIBILITY_FOCUS));
      assertTrue("Empty or overlapping row", !rect.isEmpty() && rect.top >= previous.bottom);
      assertTrue("Wrong heading", node.isHeading() == rows.isEmpty());
      rows.add(text);
      previous.set(rect);
    }
    for (int i = 0; i < node.getChildCount(); i++) readRows(node.getChild(i), rows, previous);
  }

  @Test public void streamingReply() {
    try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
      android.app.UiAutomation accessibility = InstrumentationRegistry.getInstrumentation().getUiAutomation();
      AtomicInteger largestDescription = new AtomicInteger();
      accessibility.setOnAccessibilityEventListener(event -> {
        CharSequence description = event.getContentDescription();
        if (description != null) largestDescription.accumulateAndGet(description.length(), Math::max);
      });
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
          AccessibilityNodeInfo window = accessibility.getRootInActiveWindow();
          boolean prose = exposes(window, "Sixty seconds");
          boolean copy = exposes(window, "Copy");
          boolean code = exposes(window, "const seconds = 60;");
          Log.i("Galley", "Accessible prose=" + prose + " copy=" + copy + " code=" + code);
          assertTrue("Missing visible table in thread", seen.contains("[table]"));
          boolean header = exposes(window, "Duration");
          boolean first = exposes(window, "Minute");
          boolean last = exposes(window, "Hour");
          boolean value = exposes(window, "3600");
          Log.i("Galley", "Accessible table header=" + header + " first=" + first + " last=" + last + " value=" + value);
          String expectRows = InstrumentationRegistry.getArguments().getString("expectRows");
          if (expectRows != null) {
            boolean expected = Boolean.parseBoolean(expectRows);
            if (expected) {
              List<String> rows = new ArrayList<>();
              readRows(window, rows, new Rect());
              assertTrue("Missing, duplicated or misordered rows: " + rows,
                rows.equals(Arrays.asList("Duration, Seconds", "Minute, 60", "Hour, 3600")));
            }
            assertTrue("Table exposure differs", header == expected && first == expected && last == expected && value == expected);
          }
          boolean tail = exposes(window, "// End of code");
          Log.i("Galley", "Long code end=" + tail + " largest event description=" + largestDescription.get());
          accessibility.setOnAccessibilityEventListener(null);
          String expected = InstrumentationRegistry.getArguments().getString("expectCode");
          if (expected != null) {
            assertTrue("Missing accessibility controls", prose && copy);
            assertTrue("Code exposure differs", code == Boolean.parseBoolean(expected) && code == tail);
          }
          if ("true".equals(expectRows)) {
            long edited = SystemClock.elapsedRealtime() + 5000;
            while (SystemClock.elapsedRealtime() < edited) {
              window = accessibility.getRootInActiveWindow();
              if (exposes(window, "Period")) break;
              SystemClock.sleep(100);
            }
            List<String> rows = new ArrayList<>();
            readRows(window, rows, new Rect());
            assertTrue("Stale or incorrect table after edit: " + rows,
              rows.equals(Arrays.asList("Period, Seconds", "Ten minutes, 600")));
          }
          Samples.measure(() -> {
            text.setLength(0);
            InstrumentationRegistry.getInstrumentation().runOnMainSync(() -> collect(root.get(), text));
            return text.toString();
          });
          assertTrue("Stale table after reuse", !exposes(accessibility.getRootInActiveWindow(), "Duration"));
          return;
        }
        SystemClock.sleep(100);
      }
      fail("Unsettled reply: initial=" + initial + ", partial=" + partial + ", last text=" + text);
    }
  }
}
