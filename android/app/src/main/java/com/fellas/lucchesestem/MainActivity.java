package com.fellas.lucchesestem;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** A mesma página do PC numa WebView, falando com o Servidor que roda dentro do app. */
public class MainActivity extends Activity {
    private Servidor servidor;
    private WebView web;
    private ValueCallback<Uri[]> escolha;

    @Override
    protected void onCreate(Bundle salvo) {
        super.onCreate(salvo);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); // separar demora: a tela apagada pausaria o app
        servidor = new Servidor(this);
        final String endereco = servidor.ligar();
        // a chave vai num cookie: outro app do celular não consegue usar o servidor
        CookieManager.getInstance().setCookie(endereco, "chave=" + servidor.chave + "; SameSite=Strict");
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return !r.getUrl().toString().startsWith(endereco); // nada de sair da página
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (escolha != null) escolha.onReceiveValue(null);
                escolha = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("audio/*");
                startActivityForResult(Intent.createChooser(i, "Escolha a música"), 1);
                return true;
            }
        });
        setContentView(web);
        web.loadUrl(endereco + "/");
    }

    @Override
    protected void onActivityResult(int pedido, int resultado, Intent dados) {
        if (pedido != 1 || escolha == null) return;
        escolha.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultado, dados));
        escolha = null;
    }

    @Override
    protected void onDestroy() {
        servidor.desligar();
        web.destroy();
        super.onDestroy();
    }
}
