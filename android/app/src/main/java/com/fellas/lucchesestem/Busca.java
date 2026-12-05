package com.fellas.lucchesestem;

import org.json.JSONArray;
import org.json.JSONObject;
import org.schabi.newpipe.extractor.Image;
import org.schabi.newpipe.extractor.InfoItem;
import org.schabi.newpipe.extractor.MediaFormat;
import org.schabi.newpipe.extractor.NewPipe;
import org.schabi.newpipe.extractor.ServiceList;
import org.schabi.newpipe.extractor.downloader.Downloader;
import org.schabi.newpipe.extractor.downloader.Request;
import org.schabi.newpipe.extractor.downloader.Response;
import org.schabi.newpipe.extractor.exceptions.ReCaptchaException;
import org.schabi.newpipe.extractor.search.SearchExtractor;
import org.schabi.newpipe.extractor.services.youtube.linkHandler.YoutubeSearchQueryHandlerFactory;
import org.schabi.newpipe.extractor.stream.AudioStream;
import org.schabi.newpipe.extractor.stream.StreamInfo;
import org.schabi.newpipe.extractor.stream.StreamInfoItem;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URL;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Busca e baixa do YouTube com o NewPipe Extractor, o lugar do yt-dlp no celular. */
public class Busca {
    static final String NAVEGADOR = "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:140.0) Gecko/20100101 Firefox/140.0";
    private static boolean iniciado;

    private static synchronized void iniciar() {
        if (iniciado) return;
        NewPipe.init(new Baixador());
        iniciado = true;
    }

    /** Igual ao limparLink do servidor.mjs: um formato só por vídeo do YouTube. Fora do YouTube não dá no celular. */
    static String limparLink(String texto) throws Servidor.Aviso {
        if (texto.matches("arquivo:[0-9a-f]{20}")) return texto;
        URI u;
        try { u = new URI(texto); } catch (Exception e) { throw new Servidor.Aviso("Esse link não parece válido."); }
        if (u.getScheme() == null || !u.getScheme().matches("https?") || u.getHost() == null) throw new Servidor.Aviso("O link precisa começar com http ou https.");
        String site = u.getHost().replaceFirst("^(www|m|music)\\.", ""), id = null, caminho = u.getPath() == null ? "" : u.getPath();
        if (site.equals("open.spotify.com")) throw new Servidor.Aviso("O Spotify não libera o áudio. Digite o nome da música na busca.");
        if (site.equals("youtu.be")) id = caminho.replaceFirst("^/", "");
        else if (site.equals("youtube.com")) {
            Matcher v = Pattern.compile("(?:^|&)v=([^&]+)").matcher(u.getRawQuery() == null ? "" : u.getRawQuery());
            Matcher p = Pattern.compile("^/(?:shorts|live|embed)/([^/]+)").matcher(caminho);
            id = v.find() ? v.group(1) : p.find() ? p.group(1) : null;
        }
        if (id == null || !id.matches("[A-Za-z0-9_-]{6,20}")) throw new Servidor.Aviso("No celular só dá para tocar links do YouTube.");
        return "https://www.youtube.com/watch?v=" + id;
    }

    static JSONArray buscar(String termo, int minutosMax) throws Exception {
        JSONArray r = new JSONArray();
        if (termo.trim().isEmpty()) return r;
        iniciar();
        SearchExtractor ex = ServiceList.YouTube.getSearchExtractor(termo.substring(0, Math.min(200, termo.length())),
            Collections.singletonList(YoutubeSearchQueryHandlerFactory.VIDEOS), "");
        ex.fetchPage();
        for (InfoItem item : ex.getInitialPage().getItems()) {
            if (!(item instanceof StreamInfoItem) || r.length() >= 12) continue;
            StreamInfoItem s = (StreamInfoItem) item;
            if (s.getDuration() <= 0 || s.getDuration() > minutosMax * 60L) continue;
            r.put(new JSONObject().put("url", limparLink(s.getUrl())).put("titulo", s.getName())
                .put("artista", s.getUploaderName() == null ? "" : s.getUploaderName()).put("duracao", s.getDuration()));
        }
        return r;
    }

    /** Baixa o áudio (m4a quando há) e a capa. Devolve a entrada do catálogo. */
    static JSONObject baixar(String url, File pasta, int minutosMax) throws Exception {
        iniciar();
        StreamInfo info;
        try { info = StreamInfo.getInfo(ServiceList.YouTube, url); } catch (Exception e) {
            e.printStackTrace();
            throw new Servidor.Aviso("Não consegui baixar essa música. Tente outro link.");
        }
        if (info.getDuration() > minutosMax * 60L) throw new Servidor.Aviso("Só dá para tocar faixas de até " + minutosMax + " minutos, e não ao vivo.");
        AudioStream melhor = null;
        for (AudioStream a : info.getAudioStreams()) {
            if (!a.isUrl()) continue;
            boolean m4a = a.getFormat() == MediaFormat.M4A, melhorM4a = melhor != null && melhor.getFormat() == MediaFormat.M4A;
            if (melhor == null || (m4a && !melhorM4a) || (m4a == melhorM4a && a.getAverageBitrate() > melhor.getAverageBitrate())) melhor = a;
        }
        if (melhor == null) throw new Servidor.Aviso("Esse vídeo não está disponível.");
        String id = url.substring(url.indexOf("v=") + 2).replaceAll("[^A-Za-z0-9_-]", "");
        String ext = melhor.getFormat() == MediaFormat.M4A ? "m4a" : "webm", nome = "youtube-" + id;
        File destino = new File(pasta, nome + "." + ext), tmp = new File(pasta, nome + "." + ext + ".tmp");
        try {
            baixarArquivo(melhor.getContent(), tmp);
            if (!tmp.renameTo(destino)) throw new IOException("não renomeou");
        } finally { tmp.delete(); }
        String capa = null;
        Image maior = null;
        for (Image i : info.getThumbnails()) if (maior == null || i.getHeight() > maior.getHeight()) maior = i;
        if (maior != null) {
            try { baixarArquivo(maior.getUrl(), new File(pasta, nome + ".jpg")); capa = "musicas/" + nome + ".jpg"; } catch (Exception semCapa) { /* tudo bem */ }
        }
        return new JSONObject().put("url", url).put("titulo", info.getName())
            .put("artista", info.getUploaderName() == null ? "" : info.getUploaderName()).put("duracao", info.getDuration())
            .put("arquivo", "musicas/" + destino.getName()).put("capa", capa == null ? JSONObject.NULL : capa);
    }

    /** Em pedaços de 1 MB: o YouTube corta quem pede o arquivo inteiro de uma vez. */
    private static void baixarArquivo(String url, File destino) throws IOException {
        final int PEDACO = 1 << 20;
        try (OutputStream out = new FileOutputStream(destino)) {
            for (long ini = 0; ; ini += PEDACO) {
                HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                c.setConnectTimeout(30000);
                c.setReadTimeout(30000);
                c.setRequestProperty("User-Agent", NAVEGADOR);
                c.setRequestProperty("Range", "bytes=" + ini + "-" + (ini + PEDACO - 1));
                int codigo = c.getResponseCode();
                if (codigo == 416) return; // passou do fim
                if (codigo != 200 && codigo != 206) throw new IOException("HTTP " + codigo);
                long recebido = 0;
                try (InputStream in = c.getInputStream()) {
                    byte[] b = new byte[65536];
                    for (int n; (n = in.read(b)) > 0; ) { out.write(b, 0, n); recebido += n; }
                }
                if (codigo == 200 || recebido < PEDACO) return; // veio inteiro, ou era o último pedaço
            }
        }
    }

    /** Como o NewPipe faz os pedidos à internet. */
    static class Baixador extends Downloader {
        @Override
        public Response execute(Request r) throws IOException, ReCaptchaException {
            HttpURLConnection c = (HttpURLConnection) new URL(r.url()).openConnection();
            c.setConnectTimeout(30000);
            c.setReadTimeout(30000);
            c.setRequestMethod(r.httpMethod());
            c.setRequestProperty("User-Agent", NAVEGADOR);
            for (Map.Entry<String, List<String>> h : r.headers().entrySet()) for (String v : h.getValue()) c.addRequestProperty(h.getKey(), v);
            byte[] corpo = r.dataToSend();
            if (corpo != null) {
                c.setDoOutput(true);
                try (OutputStream o = c.getOutputStream()) { o.write(corpo); }
            }
            int codigo = c.getResponseCode();
            if (codigo == 429) throw new ReCaptchaException("reCaptcha Challenge requested", r.url());
            InputStream in = codigo >= 400 ? c.getErrorStream() : c.getInputStream();
            ByteArrayOutputStream b = new ByteArrayOutputStream();
            if (in != null) try (InputStream i = in) { Servidor.copiar(i, b); }
            Map<String, List<String>> cab = new java.util.HashMap<>(c.getHeaderFields());
            cab.remove(null); // a linha de status vem com chave nula
            return new Response(codigo, c.getResponseMessage(), cab, b.toString("UTF-8"), c.getURL().toString());
        }
    }
}
