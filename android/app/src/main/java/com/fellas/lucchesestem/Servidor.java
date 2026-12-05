package com.fellas.lucchesestem;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

/** O servidor.mjs do PC, em Java: entrega a página e atende a mesma API, só para dentro do celular. */
public class Servidor {
    static final int MINUTOS_MAX = 15, MINUTOS_PARTES = 10, MB_ARQUIVO = 200;
    static final String[] PARTES = {"voz", "bateria", "baixo", "melodia"};
    static final Map<String, String> TIPOS = new HashMap<>();
    static {
        String[][] t = {{"html", "text/html; charset=utf-8"}, {"js", "text/javascript; charset=utf-8"}, {"css", "text/css; charset=utf-8"},
            {"json", "application/json; charset=utf-8"}, {"jpg", "image/jpeg"}, {"m4a", "audio/mp4"}, {"mp3", "audio/mpeg"}, {"webm", "audio/webm"},
            {"opus", "audio/ogg"}, {"ogg", "audio/ogg"}, {"wav", "audio/wav"}, {"flac", "audio/flac"}, {"ico", "image/x-icon"}};
        for (String[] p : t) TIPOS.put(p[0], p[1]);
    }

    final String chave;
    private final Context ctx;
    private final File musicas, catalogo;
    private final LinkedHashMap<String, JSONObject> baixados = new LinkedHashMap<>();
    private final ConcurrentHashMap<String, Future<JSONObject>> emAndamento = new ConcurrentHashMap<>();
    private final ExecutorService conexoes = Executors.newCachedThreadPool(), trabalho = Executors.newCachedThreadPool();
    private final ExecutorService separacao = Executors.newSingleThreadExecutor(); // uma música por vez: a memória não dá para duas
    private ServerSocket socket;
    private String host;

    Servidor(Context ctx) {
        this.ctx = ctx;
        byte[] b = new byte[24];
        new SecureRandom().nextBytes(b);
        StringBuilder s = new StringBuilder();
        for (byte x : b) s.append(String.format("%02x", x));
        chave = s.toString();
        musicas = new File(ctx.getFilesDir(), "musicas");
        musicas.mkdirs();
        catalogo = new File(musicas, "discos.json");
        try {
            JSONArray lista = new JSONArray(new String(Files.readAllBytes(catalogo.toPath()), StandardCharsets.UTF_8));
            for (int i = 0; i < lista.length(); i++) baixados.put(lista.getJSONObject(i).getString("url"), lista.getJSONObject(i));
        } catch (Exception ignorado) { /* primeira vez */ }
    }

    /** Liga em 127.0.0.1 e devolve o endereço da página. */
    String ligar() {
        try {
            InetAddress local = InetAddress.getByName("127.0.0.1");
            try { socket = new ServerSocket(8160, 50, local); } catch (IOException ocupada) { socket = new ServerSocket(0, 50, local); }
        } catch (IOException e) { throw new RuntimeException(e); }
        host = "127.0.0.1:" + socket.getLocalPort();
        conexoes.execute(() -> {
            while (!socket.isClosed()) {
                try { Socket s = socket.accept(); conexoes.execute(() -> atender(s)); } catch (IOException fim) { return; }
            }
        });
        trabalho.execute(() -> { try { Separador.aquecer(ctx); } catch (Exception e) { e.printStackTrace(); } });
        return "http://" + host;
    }

    void desligar() {
        try { socket.close(); } catch (Exception ignorado) { }
        conexoes.shutdownNow();
    }

    private static String linha(InputStream in) throws IOException {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        for (int c; (c = in.read()) != -1 && c != '\n'; ) if (c != '\r') b.write(c);
        if (b.size() > 8192) throw new IOException("linha grande demais");
        return b.toString("UTF-8");
    }

    private void atender(Socket s) {
        try (Socket sock = s; InputStream in = new BufferedInputStream(sock.getInputStream()); OutputStream out = sock.getOutputStream()) {
            String[] pedido = linha(in).split(" ");
            if (pedido.length < 2) return;
            Map<String, String> cab = new HashMap<>();
            for (String l; !(l = linha(in)).isEmpty(); ) {
                int i = l.indexOf(':');
                if (i > 0) cab.put(l.substring(0, i).trim().toLowerCase(Locale.ROOT), l.substring(i + 1).trim());
            }
            String metodo = pedido[0], alvo = pedido[1];
            int q = alvo.indexOf('?');
            String caminho = URLDecoder.decode(q < 0 ? alvo : alvo.substring(0, q), "UTF-8");
            Map<String, String> params = new HashMap<>();
            if (q >= 0) for (String p : alvo.substring(q + 1).split("&")) {
                int i = p.indexOf('=');
                if (i > 0) params.put(URLDecoder.decode(p.substring(0, i), "UTF-8"), URLDecoder.decode(p.substring(i + 1), "UTF-8"));
            }
            String cookie = cab.getOrDefault("cookie", "");
            if (!host.equals(cab.get("host")) || !(" " + cookie.replace(";", " ") + " ").contains(" chave=" + chave + " ")) {
                json(out, 403, erro("Acesso negado."));
                return;
            }
            try {
                if (caminho.startsWith("/api/")) api(metodo, caminho, params, cab, in, out);
                else arquivo(caminho, out);
            } catch (Exception e) {
                Throwable c = e instanceof ExecutionException && e.getCause() != null ? e.getCause() : e;
                c.printStackTrace();
                json(out, 502, erro(c instanceof Aviso ? c.getMessage() : "Algo deu errado. Tente de novo."));
            }
        } catch (Exception ignorado) { /* conexão caiu */ }
    }

    /** Erro com texto para a pessoa ler. */
    static class Aviso extends Exception { Aviso(String m) { super(m); } }

    private static JSONObject erro(String m) {
        try { return new JSONObject().put("erro", m); } catch (Exception e) { throw new RuntimeException(e); }
    }

    private void api(String metodo, String caminho, Map<String, String> p, Map<String, String> cab, InputStream in, OutputStream out) throws Exception {
        boolean post = metodo.equals("POST");
        switch (caminho) {
            case "/api/discos": {
                List<JSONObject> l;
                synchronized (baixados) { l = new ArrayList<>(baixados.values()); }
                Collections.reverse(l);
                json(out, 200, new JSONArray(l));
                return;
            }
            case "/api/progresso":
                json(out, 200, new JSONObject().put("p", Separador.progresso < 0 ? JSONObject.NULL : Separador.progresso));
                return;
            case "/api/buscar":
                json(out, 200, Busca.buscar(p.getOrDefault("q", ""), MINUTOS_MAX));
                return;
            case "/api/enviar":
                if (post) { json(out, 200, receber(in, cab, p.getOrDefault("nome", ""))); return; }
                break;
            case "/api/carregar":
                if (post) { json(out, 200, carregar(p.getOrDefault("url", ""))); return; }
                break;
            case "/api/separar":
                if (post) { json(out, 200, obterPartes(p.getOrDefault("url", ""))); return; }
                break;
        }
        json(out, 404, erro("Não existe."));
    }

    private JSONObject umaVez(String chaveTrabalho, Callable<JSONObject> c, ExecutorService onde) throws Exception {
        Future<JSONObject> f = emAndamento.computeIfAbsent(chaveTrabalho, k -> onde.submit(c));
        try { return f.get(); } finally { emAndamento.remove(chaveTrabalho, f); }
    }

    private JSONObject carregar(String texto) throws Exception {
        String url = Busca.limparLink(texto);
        JSONObject pronto;
        synchronized (baixados) { pronto = baixados.get(url); }
        if (pronto != null && new File(ctx.getFilesDir(), pronto.getString("arquivo")).exists()) return pronto;
        if (url.startsWith("arquivo:")) throw new Aviso("Esse arquivo sumiu. Abra ele de novo.");
        return umaVez(url, () -> guardar(Busca.baixar(url, musicas, MINUTOS_MAX)), trabalho);
    }

    private JSONObject guardar(JSONObject disco) throws Exception {
        synchronized (baixados) {
            baixados.remove(disco.getString("url"));
            baixados.put(disco.getString("url"), disco);
            // grava ao lado e troca: uma queda no meio não estraga o catálogo
            File tmp = new File(musicas, "discos.json.tmp");
            Files.write(tmp.toPath(), new JSONArray(new ArrayList<>(baixados.values())).toString(1).getBytes(StandardCharsets.UTF_8));
            Files.move(tmp.toPath(), catalogo.toPath(), StandardCopyOption.REPLACE_EXISTING);
        }
        return disco;
    }

    /** A música que veio do próprio celular. O nome no disco é a assinatura do conteúdo. */
    private JSONObject receber(InputStream in, Map<String, String> cab, String nome) throws Exception {
        int ponto = nome.lastIndexOf('.');
        String ext = ponto < 0 ? "" : nome.substring(ponto + 1).toLowerCase(Locale.ROOT);
        if (!List.of("mp3", "m4a", "wav", "flac", "ogg", "opus", "webm").contains(ext)) throw new Aviso("Use um arquivo de música: MP3, M4A, WAV, FLAC ou OGG.");
        long tamanho = Long.parseLong(cab.getOrDefault("content-length", "-1"));
        if (tamanho <= 0) throw new Aviso("O arquivo veio vazio.");
        if (tamanho > MB_ARQUIVO * 1_000_000L) throw new Aviso("O arquivo pode ter até " + MB_ARQUIVO + " MB.");
        File tmp = new File(musicas, "envio-" + UUID.randomUUID() + ".tmp");
        try {
            MessageDigest h = MessageDigest.getInstance("SHA-256");
            try (OutputStream f = new FileOutputStream(tmp)) {
                byte[] b = new byte[65536];
                for (long falta = tamanho; falta > 0; ) {
                    int n = in.read(b, 0, (int) Math.min(b.length, falta));
                    if (n < 0) throw new IOException("envio cortado");
                    f.write(b, 0, n);
                    h.update(b, 0, n);
                    falta -= n;
                }
            }
            StringBuilder hex = new StringBuilder();
            for (byte x : h.digest()) hex.append(String.format("%02x", x));
            String url = "arquivo:" + hex.substring(0, 20), arquivo = "arquivo-" + hex.substring(0, 20) + "." + ext;
            Files.move(tmp.toPath(), new File(musicas, arquivo).toPath(), StandardCopyOption.REPLACE_EXISTING);
            String titulo = (ponto < 0 ? nome : nome.substring(0, ponto)).replaceAll(".*[\\\\/]", "");
            titulo = titulo.isEmpty() ? "Sem nome" : titulo.substring(0, Math.min(120, titulo.length()));
            return guardar(new JSONObject().put("url", url).put("titulo", titulo).put("artista", "Do seu aparelho")
                .put("duracao", JSONObject.NULL).put("arquivo", "musicas/" + arquivo).put("capa", JSONObject.NULL));
        } finally {
            tmp.delete();
        }
    }

    private JSONObject obterPartes(String texto) throws Exception {
        String url = Busca.limparLink(texto);
        JSONObject disco;
        synchronized (baixados) { disco = baixados.get(url); }
        if (disco == null) throw new Aviso("Carregue a música antes de separar.");
        String arq = disco.getString("arquivo"), base = arq.substring(0, arq.lastIndexOf('.'));
        JSONObject partes = new JSONObject();
        Map<String, File> saidas = new LinkedHashMap<>();
        boolean todas = true;
        for (String n : PARTES) {
            partes.put(n, base + "-" + n + ".m4a");
            File f = new File(ctx.getFilesDir(), base + "-" + n + ".m4a");
            saidas.put(n, f);
            todas &= f.exists();
        }
        if (todas) return partes;
        if (disco.optDouble("duracao", 0) > MINUTOS_PARTES * 60) throw new Aviso("Só separo a voz de faixas de até " + MINUTOS_PARTES + " minutos.");
        File entrada = new File(ctx.getFilesDir(), arq);
        return umaVez("partes " + url, () -> {
            try { Separador.separar(ctx, entrada, saidas, MINUTOS_PARTES); } catch (Aviso a) { throw a; } catch (Exception e) {
                e.printStackTrace();
                throw new Aviso("Não consegui separar a voz dessa música.");
            }
            return partes;
        }, separacao);
    }

    private void arquivo(String caminho, OutputStream out) throws IOException {
        String rel = caminho.replaceFirst("^/+", "");
        if (rel.isEmpty()) rel = "index.html";
        int ponto = rel.lastIndexOf('.');
        String tipo = ponto < 0 ? null : TIPOS.get(rel.substring(ponto + 1).toLowerCase(Locale.ROOT));
        boolean ruim = tipo == null || rel.contains("\\");
        for (String parte : rel.split("/")) ruim |= parte.isEmpty() || parte.startsWith(".");
        if (ruim) { json(out, 404, erro("Não existe.")); return; }
        InputStream dado;
        long tamanho;
        if (rel.startsWith("musicas/")) {
            File f = new File(ctx.getFilesDir(), rel);
            if (!f.isFile()) { json(out, 404, erro("Não existe.")); return; }
            dado = new FileInputStream(f);
            tamanho = f.length();
        } else {
            try { dado = ctx.getAssets().open("www/" + rel); } catch (IOException e) { json(out, 404, erro("Não existe.")); return; }
            tamanho = -1;
        }
        try (InputStream d = dado) {
            if (tamanho < 0) {
                ByteArrayOutputStream b = new ByteArrayOutputStream();
                copiar(d, b);
                responder(out, 200, tipo, b.toByteArray());
                return;
            }
            out.write(("HTTP/1.1 200 OK\r\nContent-Type: " + tipo + "\r\nContent-Length: " + tamanho + "\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.UTF_8));
            copiar(d, out);
        }
    }

    static void copiar(InputStream in, OutputStream out) throws IOException {
        byte[] b = new byte[65536];
        for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
    }

    private static void json(OutputStream out, int codigo, Object dado) throws IOException {
        responder(out, codigo, TIPOS.get("json"), dado.toString().getBytes(StandardCharsets.UTF_8));
    }

    private static void responder(OutputStream out, int codigo, String tipo, byte[] corpo) throws IOException {
        out.write(("HTTP/1.1 " + codigo + " OK\r\nContent-Type: " + tipo + "\r\nContent-Length: " + corpo.length + "\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.UTF_8));
        out.write(corpo);
        out.flush();
    }
}
