package mg.tsilavo.jeux;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * Application Android des jeux de société : une fenêtre plein écran qui ouvre le site
 * https://raabets.github.io/jeux-de-societe/. Le site se met à jour à chaque publication,
 * sans réinstaller l'application, et reste jouable hors ligne grâce à son service worker.
 */
public class MainActivity extends Activity {

    private static final String HOST = "raabets.github.io";
    private static final String PATH = "/jeux-de-societe";
    private static final String HOME = "https://" + HOST + PATH + "/";

    private WebView web;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        web = new WebView(this);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);          // sauvegardes des parties, thème, compte
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setUserAgentString(s.getUserAgentString() + " JeuxApp");

        web.addJavascriptInterface(new Bridge(), "JeuxApp");
        web.setWebChromeClient(new WebChromeClient());   // fenêtres alert / prompt du site
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (inside(u)) return false;     // pages du site : dans l'application
                openOutside(u);                   // autres liens (GitHub, e-mail…) : navigateur ou application dédiée
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                if (req.isForMainFrame()) showOffline(req.getUrl().toString());
            }
        });

        if (saved != null) web.restoreState(saved);
        else web.loadUrl(startUrl(getIntent()));
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        Uri u = intent.getData();
        if (u != null && inside(u)) web.loadUrl(u.toString());
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    protected void onPause() { super.onPause(); web.onPause(); }

    @Override
    protected void onResume() { super.onResume(); web.onResume(); }

    private static boolean inside(Uri u) {
        return u != null && "https".equals(u.getScheme()) && HOST.equals(u.getHost())
                && u.getPath() != null && u.getPath().startsWith(PATH);
    }

    private String startUrl(Intent intent) {
        Uri u = intent != null ? intent.getData() : null;
        return inside(u) ? u.toString() : HOME;
    }

    private void openOutside(Uri u) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, u));
        } catch (ActivityNotFoundException e) {
            // aucune application pour ce lien : on l'ignore
        }
    }

    private void showOffline(String url) {
        String html = "<!DOCTYPE html><html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'>"
                + "<style>body{font-family:sans-serif;background:#f4f7fb;color:#0f1f33;display:flex;align-items:center;justify-content:center;min-height:90vh;margin:0;padding:24px;text-align:center}"
                + "a{display:inline-block;margin-top:16px;background:#2563eb;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none}</style></head>"
                + "<body><div><h2>Jeux de société</h2><p>" + getString(R.string.offline) + "</p>"
                + "<a href='" + url.replace("'", "%27") + "'>Réessayer</a></div></body></html>";
        web.loadDataWithBaseURL(HOME, html, "text/html", "utf-8", url);
    }

    /** Fonctions appelées depuis le site (window.JeuxApp). */
    private class Bridge {
        /** Partager une invitation (WhatsApp, Messenger, SMS…) avec le menu de partage d'Android. */
        @JavascriptInterface
        public void share(final String text) {
            runOnUiThread(() -> {
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType("text/plain");
                send.putExtra(Intent.EXTRA_TEXT, text);
                startActivity(Intent.createChooser(send, "Inviter un ami"));
            });
        }
    }
}
