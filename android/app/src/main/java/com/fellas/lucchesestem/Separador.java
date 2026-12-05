package com.fellas.lucchesestem;

import android.content.Context;
import android.media.AudioFormat;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaExtractor;
import android.media.MediaFormat;
import android.media.MediaMuxer;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import java.util.Arrays;
import java.util.HashMap;
import java.util.Map;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtSession;

/**
 * Separa no celular com o Open-Unmix (modelo.onnx, leve; o PC usa o Demucs). O espectro e a volta para o som
 * são feitos aqui: o modelo só diz quanto de cada parte há em cada frequência. Lê e grava com o MediaCodec, sem ffmpeg.
 */
public class Separador {
    // pedaços de 15 s: o modelo precisa de contexto, e cabe folgado na memória
    static final int SR = 44100, N = 645 * 1024, NFFT = 4096, HOP = 1024, MEIA = NFFT / 2, F = MEIA + 1, T = 1 + N / HOP;
    static final double SOBRA = 0.15;
    static final int GRAVE = 24; // até ~260 Hz
    static final double[] JANELA = new double[NFFT], COS = new double[MEIA], SEN = new double[MEIA], ENVELOPE = new double[N];
    static final int[] INVERTIDO = new int[NFFT];
    static {
        int bits = Integer.numberOfTrailingZeros(NFFT);
        for (int n = 0; n < NFFT; n++) {
            JANELA[n] = 0.5 - 0.5 * Math.cos(2 * Math.PI * n / NFFT);
            INVERTIDO[n] = Integer.reverse(n) >>> (32 - bits);
        }
        for (int i = 0; i < MEIA; i++) { COS[i] = Math.cos(2 * Math.PI * i / NFFT); SEN[i] = Math.sin(2 * Math.PI * i / NFFT); }
        // quanto as janelas somam em cada amostra, como no torch.istft (nas pontas é menos de 1,5)
        for (int f = 0; f < T; f++) for (int n = 0; n < NFFT; n++) {
            int j = f * HOP - MEIA + n;
            if (j >= 0 && j < N) ENVELOPE[j] += JANELA[n] * JANELA[n];
        }
    }

    /** Quanto da separação em andamento já foi, de 0 a 1; -1 sem nada separando. */
    static volatile double progresso = -1;
    private static OrtEnvironment env;
    private static OrtSession sessao;

    /** Abre o modelo já, para a primeira música não esperar. */
    static synchronized void aquecer(Context ctx) throws Exception {
        if (sessao != null) return;
        File modelo = new File(ctx.getFilesDir(), "modelo.onnx");
        long tam = ctx.getAssets().openFd("modelo.onnx").getLength();
        if (modelo.length() != tam) {
            File tmp = new File(ctx.getFilesDir(), "modelo.onnx.tmp");
            try (InputStream in = ctx.getAssets().open("modelo.onnx"); FileOutputStream out = new FileOutputStream(tmp)) { Servidor.copiar(in, out); }
            if (!tmp.renameTo(modelo)) throw new Exception("não copiou o modelo");
        }
        env = OrtEnvironment.getEnvironment();
        OrtSession.SessionOptions op = new OrtSession.SessionOptions();
        op.setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT);
        op.setIntraOpNumThreads(Math.max(1, Runtime.getRuntime().availableProcessors() - 2)); // dois núcleos livres: a tela não trava enquanto separa
        sessao = env.createSession(modelo.getAbsolutePath(), op);
    }

    static void fft(double[] re, double[] im, boolean volta) {
        for (int i = 0; i < NFFT; i++) {
            int j = INVERTIDO[i];
            if (j > i) { double t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
        }
        for (int tam = 2; tam <= NFFT; tam *= 2) {
            int meio = tam / 2, passo = NFFT / tam;
            for (int i = 0; i < NFFT; i += tam) {
                for (int k = 0; k < meio; k++) {
                    double c = COS[k * passo], s = volta ? SEN[k * passo] : -SEN[k * passo];
                    int a = i + k, b = a + meio;
                    double tr = re[b] * c - im[b] * s, ti = re[b] * s + im[b] * c;
                    re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
                }
            }
        }
    }

    /**
     * Um pedaço de N amostras pelo modelo. Devolve [fonte][lado] das fontes pedidas (0 voz, 1 bateria, 2 baixo, 3 outros).
     * Como o Separator do openunmix com niter=0 e softmask: espectro com center=True, máscara, e volta pelo istft.
     */
    static float[][][] passar(float[][] lados, int[] fontes) throws Exception {
        float[][] re = new float[2][F * T], im = new float[2][F * T];
        float[] mag = new float[2 * F * T];
        double[] r = new double[NFFT], i = new double[NFFT];
        for (int c = 0; c < 2; c++) {
            float[] x = lados[c];
            for (int f = 0; f < T; f++) {
                for (int n = 0; n < NFFT; n++) {
                    int j = f * HOP - MEIA + n;
                    r[n] = x[j < 0 ? -j : j >= N ? 2 * (N - 1) - j : j] * JANELA[n]; // espelha nas pontas, como o reflect do torch
                    i[n] = 0;
                }
                fft(r, i, false);
                for (int k = 0; k < F; k++) {
                    int q = k * T + f;
                    re[c][q] = (float) r[k];
                    im[c][q] = (float) i[k];
                    mag[c * F * T + q] = (float) Math.hypot(r[k], i[k]);
                }
            }
        }
        try (OnnxTensor e = OnnxTensor.createTensor(env, FloatBuffer.wrap(mag), new long[]{1, 2, F, T});
             OrtSession.Result res = sessao.run(java.util.Collections.singletonMap("mag", e))) {
            FloatBuffer m = ((OnnxTensor) res.get("mascara").get()).getFloatBuffer();
            float[][][] saida = new float[fontes.length][2][N];
            double[] acc = new double[N];
            for (int s = 0; s < fontes.length; s++) {
                for (int c = 0; c < 2; c++) {
                    Arrays.fill(acc, 0);
                    int base = (fontes[s] * 2 + c) * F * T;
                    for (int f = 0; f < T; f++) {
                        for (int k = 0; k < F; k++) {
                            int q = k * T + f;
                            float w = m.get(base + q);
                            // onde o modelo não dá dono a nada (graves fortes), o grave vai para o baixo; o resto cai na melodia
                            if (fontes[s] == 2 && k < GRAVE && m.get(c * F * T + q) + m.get((2 + c) * F * T + q) + w + m.get((6 + c) * F * T + q) < 0.5f) w = 1;
                            r[k] = re[c][q] * w;
                            i[k] = im[c][q] * w;
                        }
                        for (int k = 1; k < MEIA; k++) { r[NFFT - k] = r[k]; i[NFFT - k] = -i[k]; }
                        fft(r, i, true);
                        for (int n = 0; n < NFFT; n++) {
                            int j = f * HOP - MEIA + n;
                            if (j >= 0 && j < N) acc[j] += r[n] / NFFT * JANELA[n];
                        }
                    }
                    for (int j = 0; j < N; j++) saida[s][c][j] = (float) (acc[j] / ENVELOPE[j]);
                }
            }
            return saida;
        }
    }

    static void separar(Context ctx, File arquivo, Map<String, File> saidas, int minutosMax) throws Exception {
        float[][] mix = ler(arquivo, minutosMax);
        int L = mix[0].length;
        if (L == 0) throw new Exception("arquivo sem som");
        aquecer(ctx);
        // pedaços com sobreposição, como o apply_model do demucs, gravando cada trecho assim que nenhum pedaço mexe mais nele: não guarda a música separada inteira
        int passo = (int) Math.floor((1 - SOBRA) * N), meio = N / 2;
        float[] peso = new float[N];
        for (int i = 0; i < N; i++) peso[i] = (float) ((i < meio ? i + 1 : N - i) / (double) Math.max(meio, N - meio));
        int[] fontes = {1, 2, 0}; // bateria, baixo e voz; a melodia é o resto
        String[] nomes = {"bateria", "baixo", "voz"};
        float[][][] acc = new float[3][2][N];
        float[] somaPeso = new float[N];
        Map<String, Gravador> grav = new HashMap<>();
        try {
            for (String n : Servidor.PARTES) grav.put(n, new Gravador(saidas.get(n)));
            float[][] pedaco = new float[2][N];
            for (int ini = 0; ini < L; ini += passo) {
                int tam = Math.min(N, L - ini), inicio = ini - (N - tam) / 2, corte = (N - tam) / 2;
                for (int c = 0; c < 2; c++) {
                    Arrays.fill(pedaco[c], 0);
                    for (int k = Math.max(0, inicio); k < Math.min(L, inicio + N); k++) pedaco[c][k - inicio] = mix[c][k];
                }
                progresso = (double) ini / L;
                float[][][] r = passar(pedaco, fontes);
                for (int i = 0; i < 3; i++) for (int c = 0; c < 2; c++) for (int k = 0; k < tam; k++) acc[i][c][k] += r[i][c][corte + k] * peso[k];
                for (int k = 0; k < tam; k++) somaPeso[k] += peso[k];
                int prontos = Math.min(passo, L - ini);
                float[][][] partes = new float[4][2][prontos];
                for (int c = 0; c < 2; c++) {
                    for (int k = 0; k < prontos; k++) {
                        float resto = mix[c][ini + k];
                        for (int i = 0; i < 3; i++) {
                            float v = acc[i][c][k] / somaPeso[k];
                            partes[i][c][k] = v;
                            resto -= v;
                        }
                        partes[3][c][k] = resto; // a melodia é o que sobra: as quatro juntas devolvem a música
                    }
                }
                for (int i = 0; i < 3; i++) grav.get(nomes[i]).escrever(partes[i][0], partes[i][1]);
                grav.get("melodia").escrever(partes[3][0], partes[3][1]);
                // o que já foi gravado sai da frente
                for (int i = 0; i < 3; i++) for (int c = 0; c < 2; c++) {
                    System.arraycopy(acc[i][c], passo, acc[i][c], 0, N - passo);
                    Arrays.fill(acc[i][c], N - passo, N, 0);
                }
                System.arraycopy(somaPeso, passo, somaPeso, 0, N - passo);
                Arrays.fill(somaPeso, N - passo, N, 0);
            }
            for (Gravador g : grav.values()) g.fechar();
        } finally {
            progresso = -1;
            for (Gravador g : grav.values()) g.descartar();
        }
    }

    /** Decodifica qualquer áudio que o Android abre para 44,1 kHz estéreo. */
    static float[][] ler(File arquivo, int minutosMax) throws Exception {
        MediaExtractor ex = new MediaExtractor();
        MediaCodec dec = null;
        try {
            ex.setDataSource(arquivo.getAbsolutePath());
            int faixa = -1;
            for (int i = 0; i < ex.getTrackCount(); i++) if (ex.getTrackFormat(i).getString(MediaFormat.KEY_MIME).startsWith("audio/")) { faixa = i; break; }
            if (faixa < 0) throw new Servidor.Aviso("Esse arquivo não tem som.");
            ex.selectTrack(faixa);
            MediaFormat fmt = ex.getTrackFormat(faixa);
            long dur = fmt.containsKey(MediaFormat.KEY_DURATION) ? fmt.getLong(MediaFormat.KEY_DURATION) : 0;
            if (dur > minutosMax * 60_000_000L) throw new Servidor.Aviso("Só separo a voz de faixas de até " + minutosMax + " minutos.");
            dec = MediaCodec.createDecoderByType(fmt.getString(MediaFormat.KEY_MIME));
            dec.configure(fmt, null, null, 0);
            dec.start();
            int taxa = fmt.getInteger(MediaFormat.KEY_SAMPLE_RATE), canais = fmt.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
            boolean pcmFloat = false;
            float[][] bruto = new float[2][(int) Math.max(SR, dur / 1_000_000.0 * taxa + taxa)];
            int n = 0;
            MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
            boolean fimEntrada = false;
            while (true) {
                if (!fimEntrada) {
                    int i = dec.dequeueInputBuffer(10000);
                    if (i >= 0) {
                        int lido = ex.readSampleData(dec.getInputBuffer(i), 0);
                        if (lido < 0) { dec.queueInputBuffer(i, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM); fimEntrada = true; }
                        else { dec.queueInputBuffer(i, 0, lido, ex.getSampleTime(), 0); ex.advance(); }
                    }
                }
                int o = dec.dequeueOutputBuffer(info, 10000);
                if (o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                    MediaFormat f = dec.getOutputFormat();
                    taxa = f.getInteger(MediaFormat.KEY_SAMPLE_RATE);
                    canais = f.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
                    pcmFloat = f.containsKey(MediaFormat.KEY_PCM_ENCODING) && f.getInteger(MediaFormat.KEY_PCM_ENCODING) == AudioFormat.ENCODING_PCM_FLOAT;
                } else if (o >= 0) {
                    ByteBuffer b = dec.getOutputBuffer(o).order(ByteOrder.nativeOrder());
                    b.position(info.offset).limit(info.offset + info.size);
                    int quadros = info.size / ((pcmFloat ? 4 : 2) * canais);
                    if (n + quadros > bruto[0].length) {
                        int novo = Math.max(n + quadros, bruto[0].length * 3 / 2);
                        if (novo > (minutosMax * 60 + 5) * taxa) throw new Servidor.Aviso("Só separo a voz de faixas de até " + minutosMax + " minutos.");
                        bruto[0] = Arrays.copyOf(bruto[0], novo);
                        bruto[1] = Arrays.copyOf(bruto[1], novo);
                    }
                    for (int q = 0; q < quadros; q++) {
                        float esq = 0, dir = 0;
                        for (int c = 0; c < canais; c++) {
                            float v = pcmFloat ? b.getFloat() : b.getShort() / 32768f;
                            if (c == 0) esq = v;
                            if (c == 1 || canais == 1) dir = v; // mono vira os dois lados; mais de dois canais, fica com os da frente
                        }
                        bruto[0][n] = esq;
                        bruto[1][n++] = dir;
                    }
                    dec.releaseOutputBuffer(o, false);
                    if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) break;
                }
            }
            if (taxa == SR) return new float[][]{Arrays.copyOf(bruto[0], n), Arrays.copyOf(bruto[1], n)};
            // shortcut: troca de taxa por interpolação linear, suficiente para separar; usar um filtro sinc se a perda de agudos incomodar
            int m = (int) ((long) n * SR / taxa);
            float[][] r = new float[2][m];
            for (int c = 0; c < 2; c++) for (int k = 0; k < m; k++) {
                double pos = (double) k * taxa / SR;
                int i = (int) pos;
                double fr = pos - i;
                r[c][k] = (float) (bruto[c][i] * (1 - fr) + bruto[c][Math.min(n - 1, i + 1)] * fr);
            }
            return r;
        } finally {
            if (dec != null) { try { dec.stop(); } catch (Exception ignorado) { } dec.release(); }
            ex.release();
        }
    }

    /** Grava AAC em .m4a com o MediaCodec. Grava ao lado e troca no fim: não sobra arquivo pela metade. */
    static class Gravador {
        final File destino, tmp;
        final MediaCodec cod;
        final MediaMuxer mux;
        final MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
        int faixa = -1;
        long amostras = 0;
        boolean fechado;

        Gravador(File destino) throws Exception {
            this.destino = destino;
            tmp = new File(destino.getPath() + ".tmp");
            MediaFormat f = MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC, SR, 2);
            f.setInteger(MediaFormat.KEY_AAC_PROFILE, MediaCodecInfo.CodecProfileLevel.AACObjectLC);
            f.setInteger(MediaFormat.KEY_BIT_RATE, 192000);
            f.setInteger(MediaFormat.KEY_MAX_INPUT_SIZE, 65536);
            cod = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC);
            cod.configure(f, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
            cod.start();
            mux = new MediaMuxer(tmp.getPath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
        }

        void escrever(float[] esq, float[] dir) {
            for (int k = 0; k < esq.length; ) {
                int i = cod.dequeueInputBuffer(10000);
                if (i >= 0) {
                    ByteBuffer b = cod.getInputBuffer(i).order(ByteOrder.nativeOrder());
                    b.clear();
                    int cabe = Math.min(esq.length - k, b.remaining() / 4), de = k;
                    for (; k < de + cabe; k++) {
                        b.putShort((short) Math.max(-32768, Math.min(32767, Math.round(esq[k] * 32767))));
                        b.putShort((short) Math.max(-32768, Math.min(32767, Math.round(dir[k] * 32767))));
                    }
                    cod.queueInputBuffer(i, 0, cabe * 4, amostras * 1_000_000L / SR, 0);
                    amostras += cabe;
                }
                drenar(false);
            }
        }

        private void drenar(boolean ate_o_fim) {
            while (true) {
                int o = cod.dequeueOutputBuffer(info, ate_o_fim ? 10000 : 0);
                if (o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) { faixa = mux.addTrack(cod.getOutputFormat()); mux.start(); }
                else if (o >= 0) {
                    if ((info.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) == 0 && info.size > 0 && faixa >= 0) mux.writeSampleData(faixa, cod.getOutputBuffer(o), info);
                    cod.releaseOutputBuffer(o, false);
                    if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) return;
                } else if (!ate_o_fim) return;
            }
        }

        void fechar() throws Exception {
            int i;
            while ((i = cod.dequeueInputBuffer(10000)) < 0) drenar(false);
            cod.queueInputBuffer(i, 0, 0, amostras * 1_000_000L / SR, MediaCodec.BUFFER_FLAG_END_OF_STREAM);
            drenar(true);
            cod.stop();
            mux.stop();
            fechado = true;
            if (!tmp.renameTo(destino)) throw new Exception("não renomeou");
        }

        void descartar() {
            try { if (!fechado) cod.stop(); } catch (Exception ignorado) { }
            cod.release();
            try { if (!fechado) mux.stop(); } catch (Exception ignorado) { }
            try { mux.release(); } catch (Exception ignorado) { }
            tmp.delete();
        }
    }
}
