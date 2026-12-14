package dev.galley;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.WebView;

public final class ReplyActivity extends Activity {
    WebView reply;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        reply = new WebView(this);
        setContentView(reply);
        reply.getSettings().setJavaScriptEnabled(true);
        reply.loadUrl("file:///android_asset/reply.html");
    }
}
