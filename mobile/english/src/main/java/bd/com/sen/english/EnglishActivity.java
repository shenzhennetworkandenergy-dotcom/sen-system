package bd.com.sen.english;

import android.app.Activity;
import android.Manifest;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.webkit.*;
import android.window.OnBackInvokedDispatcher;
import java.io.ByteArrayInputStream;
import java.io.IOException;

public final class EnglishActivity extends Activity {
    private static final String ROOT = "https://appassets.androidplatform.net/";
    private WebView page;
    private static final int MICROPHONE = 42;
    private PermissionRequest waiting;
    private boolean foreground;

    private boolean mayListen(PermissionRequest request) {
        Uri origin = request.getOrigin();
        String[] resources = request.getResources();
        return foreground && "https".equals(origin.getScheme())
                && "appassets.androidplatform.net".equals(origin.getAuthority())
                && resources.length == 1 && PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resources[0]);
    }

    private void resolveMicrophone(boolean granted) {
        PermissionRequest request = waiting;
        waiting = null;
        if (request == null) return;
        if (granted && mayListen(request)) {
            request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
        } else {
            request.deny();
        }
    }

    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code == MICROPHONE) {
            resolveMicrophone(results.length != 0 && results[0] == PackageManager.PERMISSION_GRANTED);
        }
    }

    @Override
    @SuppressWarnings("SetJavaScriptEnabled")
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        page = new WebView(this);
        WebSettings settings = page.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        settings.setDomStorageEnabled(true);
        settings.setJavaScriptEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        page.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) {
                if (waiting != null || !mayListen(request)) {
                    request.deny();
                    return;
                }
                waiting = request;
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    resolveMicrophone(true);
                } else {
                    requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, MICROPHONE);
                }
            }

            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                if (waiting == request) waiting = null;
            }
        });
        page.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true; // Navigation stays inside the bundled lesson UI.
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                String url = request.getUrl().buildUpon().fragment(null).build().toString();
                if (url.startsWith(ROOT)) {
                    String file = url.substring(ROOT.length());
                    if (file.matches("[a-zA-Z0-9_-]+(/[a-zA-Z0-9_-]+)?[.](html|js|css|woff2|ttf|webp|mp3|svg|tgz)")) {
                        String type = MimeTypeMap.getSingleton().getMimeTypeFromExtension(file.substring(file.lastIndexOf('.') + 1));
                        if (file.endsWith(".js")) type = "application/javascript";
                        if (file.endsWith(".svg")) type = "image/svg+xml";
                        if (file.endsWith(".tgz")) type = "application/octet-stream";
                        if (file.endsWith(".woff2")) type = "font/woff2";
                        if (file.endsWith(".ttf")) type = "font/ttf";
                        try {
                            return new WebResourceResponse(type, null, getAssets().open(file));
                        } catch (IOException ignored) { /* Missing asset. Never fall through to the network. */ }
                    }
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not found", null,
                    new ByteArrayInputStream(new byte[0]));
            }
        });
        if (Build.VERSION.SDK_INT >= 35) {
            page.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets bars = insets.getInsets(WindowInsets.Type.systemBars()
                    | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
        }
        setContentView(page);
        page.loadUrl(ROOT + "index.html");
    }

    private void handleBack() {
        page.evaluateJavascript("typeof goBack === 'function' && goBack()", handled -> {
            if (!"true".equals(handled)) finish();
        });
    }

    // API 33+ registers OnBackInvokedDispatcher in onCreate. This fallback is for older devices.
    @android.annotation.SuppressLint("GestureBackNavigation")
    @Override @SuppressWarnings("deprecation")
    public void onBackPressed() { handleBack(); }

    @Override protected void onPause() {
        page.evaluateJavascript("if (typeof pausePractice === 'function') pausePractice()", null);
        page.onPause();
        super.onPause();
    }

    @Override protected void onResume() { super.onResume(); page.onResume(); }

    @Override protected void onStart() {
        super.onStart();
        foreground = true;
    }

    @Override protected void onStop() {
        foreground = false;
        resolveMicrophone(false);
        super.onStop();
    }

    @Override protected void onDestroy() {
        page.destroy();
        super.onDestroy();
    }
}
