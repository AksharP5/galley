package dev.galley;

import android.app.Activity;
import android.os.Bundle;
import android.view.ViewGroup;
import android.webkit.WebView;

public final class ReplyActivity extends Activity {
    WebView reply;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        reply = new WebView(this);
        setContentView(reply);
        reply.getSettings().setJavaScriptEnabled(true);
        reply.getSettings().setDomStorageEnabled(true);
        int port = getIntent().getIntExtra("port", 0);
        reply.loadUrl(port != 0
            ? "http://127.0.0.1:" + port + "/mobile.html?rows=500"
            : "file:///android_asset/reply.html");
    }

    @Override protected void onDestroy() {
        ((ViewGroup) reply.getParent()).removeView(reply);
        reply.destroy();
        super.onDestroy();
    }
}
