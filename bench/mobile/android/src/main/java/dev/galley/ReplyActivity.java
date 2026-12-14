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
        reply.getSettings().setDomStorageEnabled(true);
        reply.loadUrl(getIntent().getBooleanExtra("timeline", false)
            ? "http://127.0.0.1:9153/mobile.html?rows=500"
            : "file:///android_asset/reply.html");
    }
}
