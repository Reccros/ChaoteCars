package de.chaotencars.app;

import android.content.res.AssetManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.InputStream;

/** liefert das eingebaute Spiel (assets/www) unter http://app.local/ aus */
public class AssetClient extends WebViewClient {
  private final AssetManager assets;

  public AssetClient(AssetManager assets) { this.assets = assets; }

  @Override
  public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
    if (!"app.local".equals(req.getUrl().getHost())) return null;
    String path = req.getUrl().getPath();
    if (path == null || path.length() < 2) path = "/index.html";
    try {
      InputStream in = assets.open("www" + path);
      return new WebResourceResponse(mime(path), "utf-8", in);
    } catch (Exception e) {
      return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new java.util.HashMap<String, String>(), null);
    }
  }

  private static String mime(String p) {
    if (p.endsWith(".html")) return "text/html";
    if (p.endsWith(".js")) return "text/javascript";
    if (p.endsWith(".css")) return "text/css";
    if (p.endsWith(".png")) return "image/png";
    if (p.endsWith(".svg")) return "image/svg+xml";
    if (p.endsWith(".json")) return "application/json";
    return "application/octet-stream";
  }
}
