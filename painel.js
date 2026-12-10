import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import {
  garantirEnv,
  carregarConfig,
  salvarConfig,
  lerConfigEnv,
  salvarConfigEnv,
  sincronizarConfigNoEnv,
  obterContaAutenticada,
  obterResumoIA,
  avaliarProntidao,
  soDigitos,
  mesmoNumeroBR,
  formatarNumero,
} from './config.js';
import { conectar, esperar, limparSessao } from './whatsapp.js';

const PROJECT_DIR = path.dirname(fileURLToPath(import.meta.url));
process.chdir(PROJECT_DIR);

const { criadoAgora: envCriadoInicialmente } = await garantirEnv();
let envCriadoNaSessao = envCriadoInicialmente;
if (envCriadoInicialmente) {
  console.log('Arquivo .env não encontrado; criado automaticamente com permissão 0600.');
}

const PUBLIC_DIR = path.join(PROJECT_DIR, 'public');
const HOST = '127.0.0.1';
const PORT = Number(process.env.PAINEL_PORT) || 3333;
const URL_PAINEL = `http://${HOST}:${PORT}`;
const SEM_ABRIR = process.argv.includes('--no-open');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
};

// ---------- Estado em memória ----------
let operacaoAtiva = null; // null | 'pareando' | 'sincronizando' | 'executando'
let abortPareamento = null;
let qrAtual = null;
let statusAuth = 'ocioso'; // 'ocioso' | 'conectando' | 'aguardando_qr' | 'sincronizando' | 'erro'
let erroAuth = null;
const sseClients = new Set();

const logExecucao = {
  rodando: false,
  modo: null,
  codigoSaida: null,
  linhas: [],
};

function broadcast(evento, payload) {
  const dados = `event: ${evento}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(dados);
    } catch {
      sseClients.delete(res);
    }
  }
}

async function montarEstado() {
  const { criadoAgora } = await garantirEnv();
  if (criadoAgora) envCriadoNaSessao = true;

  const [contaRaw, config, configEnv] = await Promise.all([
    obterContaAutenticada(),
    carregarConfig({ migrarSeAusente: true }),
    lerConfigEnv(),
  ]);

  const conta = {
    ...contaRaw,
    numeroFormatado: contaRaw.numero ? formatarNumero(contaRaw.numero) : null,
  };
  const ia = obterResumoIA(configEnv);
  const prontidao = avaliarProntidao({ conta, config, ia });

  return {
    conta,
    config,
    configEnv,
    envCriadoNaSessao,
    operacaoAtiva,
    qrDataUrl: qrAtual,
    statusAuth,
    erroAuth,
    logExecucao,
    ia,
    prontidao,
  };
}

async function broadcastEstado() {
  try {
    broadcast('estado', await montarEstado());
  } catch (err) {
    console.error('Erro ao emitir estado via SSE:', err.message);
  }
}

async function salvarESincronizarConfig(config) {
  const salva = await salvarConfig(config);
  await sincronizarConfigNoEnv(salva);
  return salva;
}

function broadcastAuth() {
  broadcast('auth', {
    operacaoAtiva,
    statusAuth,
    erroAuth,
    qrDataUrl: qrAtual,
  });
}

function registrarLinhaExecucao(texto, stream = 'stdout') {
  const linha = { ts: new Date().toISOString(), stream, texto };
  logExecucao.linhas.push(linha);
  if (logExecucao.linhas.length > 500) {
    logExecucao.linhas.splice(0, logExecucao.linhas.length - 500);
  }
  broadcast('execucao', { tipo: 'linha', ...linha });
}

// ---------- Helpers HTTP ----------
function enviarJson(res, status, payload) {
  const corpo = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(corpo);
}

async function lerCorpoJson(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > 1_000_000) throw new Error('Corpo da requisição excedeu o limite.');
    chunks.push(chunk);
  }
  const texto = Buffer.concat(chunks).toString('utf8').trim();
  if (!texto) return {};
  return JSON.parse(texto);
}

function origemLocalValida(req) {
  const host = String(req.headers.host || '').toLowerCase();
  const hostsPermitidos = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
  if (!hostsPermitidos.has(host)) return false;

  const origin = req.headers.origin;
  if (origin) {
    const permitida =
      origin === `http://127.0.0.1:${PORT}` || origin === `http://localhost:${PORT}`;
    if (!permitida) return false;
  }
  return true;
}

function abrirNavegador(url) {
  if (SEM_ABRIR) return;
  try {
    const comando =
      process.platform === 'darwin'
        ? ['open', [url]]
        : process.platform === 'win32'
          ? ['cmd', ['/c', 'start', '', url]]
          : ['xdg-open', [url]];
    const filho = spawn(comando[0], comando[1], { detached: true, stdio: 'ignore' });
    filho.on('error', () => {});
    filho.unref();
  } catch {
    // Se não houver ambiente gráfico, o link segue impresso no terminal.
  }
}

// ---------- Fluxos de WhatsApp e Execução ----------
function iniciarPareamento({ forcarNovo = false } = {}) {
  operacaoAtiva = 'pareando';
  statusAuth = 'conectando';
  erroAuth = null;
  qrAtual = null;
  abortPareamento = new AbortController();
  const { signal } = abortPareamento;

  broadcastAuth();
  broadcastEstado();

  (async () => {
    let conexao;
    try {
      if (forcarNovo) {
        await limparSessao();
      }

      conexao = await conectar({
        permitirQR: true,
        limparSeLogout: true,
        signal,
        onQR: async (qr) => {
          try {
            const dataUrl = await QRCode.toDataURL(qr, {
              width: 280,
              margin: 2,
              color: { dark: '#0f172a', light: '#ffffff' },
            });
            if (signal.aborted || operacaoAtiva !== 'pareando') return;
            qrAtual = dataUrl;
            statusAuth = 'aguardando_qr';
            erroAuth = null;
            broadcastAuth();
          } catch (err) {
            console.error('Erro ao gerar imagem do QR Code:', err);
          }
        },
      });

      if (signal.aborted) return;

      statusAuth = 'sincronizando';
      qrAtual = null;
      broadcastAuth();

      await esperar(3000);
      if (signal.aborted) return;

      const participando = Object.values(await conexao.sock.groupFetchAllParticipating());
      const gruposDisponiveis = participando
        .map((g) => ({ id: g.id, nome: g.subject }))
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

      const [conta, config] = await Promise.all([
        obterContaAutenticada(),
        carregarConfig({ migrarSeAusente: true }),
      ]);

      config.gruposDisponiveis = gruposDisponiveis;
      if (conta.autenticado) {
        config.destinatarios = config.destinatarios.filter(
          (d) => !mesmoNumeroBR(d.numero, conta.numero),
        );
        if (forcarNovo) {
          config.incluirProprioNumero = true;
        }
      }
      await salvarESincronizarConfig(config);

      statusAuth = 'ocioso';
      erroAuth = null;
    } catch (err) {
      if (err?.name === 'AbortError') {
        statusAuth = 'ocioso';
        erroAuth = null;
      } else {
        statusAuth = 'erro';
        erroAuth = err?.message || 'Falha ao conectar ao WhatsApp.';
      }
    } finally {
      conexao?.fechar();
      qrAtual = null;
      operacaoAtiva = null;
      abortPareamento = null;
      broadcastAuth();
      await broadcastEstado();
    }
  })();
}

function iniciarExecucaoScript(modo) {
  operacaoAtiva = 'executando';
  logExecucao.rodando = true;
  logExecucao.modo = modo;
  logExecucao.codigoSaida = null;
  logExecucao.linhas = [];

  broadcastEstado();
  broadcast('execucao', { tipo: 'inicio', modo });

  const args = [path.join(PROJECT_DIR, 'resumo.js')];
  if (modo === 'teste') args.push('--teste');

  const filho = spawn(process.execPath, args, {
    cwd: PROJECT_DIR,
    env: process.env,
  });

  const acoplarStream = (stream, nome) => {
    let buffer = '';
    stream.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      const partes = buffer.split(/\r?\n/);
      buffer = partes.pop() ?? '';
      for (const linha of partes) {
        if (linha.length > 0) registrarLinhaExecucao(linha, nome);
      }
    });
    stream.on('end', () => {
      if (buffer.length > 0) {
        registrarLinhaExecucao(buffer, nome);
        buffer = '';
      }
    });
  };

  acoplarStream(filho.stdout, 'stdout');
  acoplarStream(filho.stderr, 'stderr');

  filho.on('error', async (err) => {
    registrarLinhaExecucao(`Erro ao iniciar resumo.js: ${err.message}`, 'stderr');
    logExecucao.rodando = false;
    logExecucao.codigoSaida = 1;
    operacaoAtiva = null;
    broadcast('execucao', { tipo: 'fim', codigoSaida: 1 });
    await broadcastEstado();
  });

  filho.on('close', async (code) => {
    const codigoSaida = code ?? 1;
    logExecucao.rodando = false;
    logExecucao.codigoSaida = codigoSaida;
    operacaoAtiva = null;
    broadcast('execucao', { tipo: 'fim', codigoSaida });
    await broadcastEstado();
  });
}

// ---------- Servidor HTTP ----------
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', URL_PAINEL);
    const { pathname } = url;
    const metodo = req.method || 'GET';

    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(metodo) && !origemLocalValida(req)) {
      enviarJson(res, 403, { erro: 'Origem ou Host não autorizado.' });
      return;
    }

    // Endpoints da API
    if (metodo === 'GET' && pathname === '/api/ping') {
      enviarJson(res, 200, { ok: true, app: 'whatsapp-resumo' });
      return;
    }

    if (metodo === 'GET' && pathname === '/api/estado') {
      enviarJson(res, 200, await montarEstado());
      return;
    }

    if (metodo === 'GET' && pathname === '/api/eventos') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
      });
      res.write(': conectado\n\n');
      sseClients.add(res);
      res.write(`event: estado\ndata: ${JSON.stringify(await montarEstado())}\n\n`);

      req.on('close', () => {
        sseClients.delete(res);
      });
      return;
    }

    if (metodo === 'POST' && pathname === '/api/auth/conectar') {
      if (operacaoAtiva) {
        enviarJson(res, 409, { erro: `Já existe uma operação em andamento (${operacaoAtiva}).` });
        return;
      }
      const body = await lerCorpoJson(req);
      iniciarPareamento({ forcarNovo: Boolean(body.forcarNovo) });
      enviarJson(res, 202, { ok: true });
      return;
    }

    if (metodo === 'POST' && pathname === '/api/auth/cancelar') {
      if (operacaoAtiva === 'pareando' && abortPareamento) {
        abortPareamento.abort();
      }
      enviarJson(res, 200, { ok: true });
      return;
    }

    if (metodo === 'POST' && pathname === '/api/auth/desconectar') {
      if (operacaoAtiva === 'executando' || operacaoAtiva === 'sincronizando') {
        enviarJson(res, 409, { erro: `Aguarde o fim da operação atual (${operacaoAtiva}).` });
        return;
      }
      if (abortPareamento) {
        abortPareamento.abort();
      }
      await limparSessao();
      const config = await carregarConfig({ migrarSeAusente: true });
      config.gruposDisponiveis = [];
      await salvarConfig(config);
      statusAuth = 'ocioso';
      erroAuth = null;
      qrAtual = null;
      broadcastAuth();
      const estado = await montarEstado();
      broadcast('estado', estado);
      enviarJson(res, 200, { ok: true, ...estado });
      return;
    }

    if (metodo === 'POST' && pathname === '/api/grupos/atualizar') {
      if (operacaoAtiva) {
        enviarJson(res, 409, { erro: `Já existe uma operação em andamento (${operacaoAtiva}).` });
        return;
      }
      operacaoAtiva = 'sincronizando';
      await broadcastEstado();

      let conexao;
      try {
        conexao = await conectar({ permitirQR: false });
        const participando = Object.values(await conexao.sock.groupFetchAllParticipating());
        const gruposDisponiveis = participando
          .map((g) => ({ id: g.id, nome: g.subject }))
          .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

        const config = await carregarConfig({ migrarSeAusente: true });
        config.gruposDisponiveis = gruposDisponiveis;
        const salva = await salvarConfig(config);
        const conta = await obterContaAutenticada();

        enviarJson(res, 200, {
          ok: true,
          gruposDisponiveis: salva.gruposDisponiveis,
          conta: { ...conta, numeroFormatado: conta.numero ? formatarNumero(conta.numero) : null },
          config: salva,
        });
      } catch (err) {
        const semSessao = /LOGOUT|SEM_SESSAO/.test(err?.message || '');
        enviarJson(res, semSessao ? 401 : 500, {
          erro: semSessao
            ? 'A sessão do WhatsApp expirou ou foi desconectada. Use "Conectar WhatsApp" para escanear o QR Code.'
            : err?.message || 'Erro ao buscar grupos.',
        });
      } finally {
        conexao?.fechar();
        operacaoAtiva = null;
        await broadcastEstado();
      }
      return;
    }

    if (metodo === 'PUT' && pathname === '/api/grupos/selecionados') {
      const body = await lerCorpoJson(req);
      if (!Array.isArray(body.ids)) {
        enviarJson(res, 400, { erro: 'Informe "ids" como uma lista de grupos.' });
        return;
      }
      const config = await carregarConfig({ migrarSeAusente: true });
      config.gruposSelecionados = [...new Set(body.ids.map((id) => String(id).trim()).filter(Boolean))];
      const salva = await salvarESincronizarConfig(config);
      await broadcastEstado();
      enviarJson(res, 200, { ok: true, config: salva });
      return;
    }

    if (metodo === 'PUT' && pathname === '/api/config/ia') {
      if (operacaoAtiva === 'executando') {
        enviarJson(res, 409, { erro: 'Aguarde o término da execução atual antes de alterar as configurações de IA.' });
        return;
      }
      const body = await lerCorpoJson(req);
      try {
        const configEnv = await salvarConfigEnv(body);
        const ia = obterResumoIA(configEnv);
        if (ia.configurado) envCriadoNaSessao = false;
        await broadcastEstado();
        enviarJson(res, 200, { ok: true, configEnv, ia });
      } catch (err) {
        enviarJson(res, 400, { erro: err?.message || 'Dados inválidos.' });
      }
      return;
    }

    if (metodo === 'PUT' && pathname === '/api/destinatarios/proprio') {
      const body = await lerCorpoJson(req);
      if (typeof body.incluir !== 'boolean') {
        enviarJson(res, 400, { erro: 'Informe "incluir" como booleano.' });
        return;
      }
      const config = await carregarConfig({ migrarSeAusente: true });
      config.incluirProprioNumero = body.incluir;
      const salva = await salvarESincronizarConfig(config);
      await broadcastEstado();
      enviarJson(res, 200, { ok: true, config: salva });
      return;
    }

    if (metodo === 'POST' && pathname === '/api/destinatarios') {
      const body = await lerCorpoJson(req);
      const numero = soDigitos(body.numero);
      const nome = String(body.nome || '').trim();

      if (numero.length < 10 || numero.length > 15) {
        enviarJson(res, 400, {
          erro: 'Número inválido. Informe país + DDD + número (ex.: 5581999998888, entre 10 e 15 dígitos).',
        });
        return;
      }

      const [conta, config] = await Promise.all([
        obterContaAutenticada(),
        carregarConfig({ migrarSeAusente: true }),
      ]);

      if (conta.autenticado && mesmoNumeroBR(numero, conta.numero)) {
        enviarJson(res, 400, {
          erro: 'Este já é o número autenticado (ele aparece automaticamente no topo da lista).',
        });
        return;
      }

      if (config.destinatarios.some((d) => mesmoNumeroBR(d.numero, numero))) {
        enviarJson(res, 409, { erro: 'Este número já está na lista de destinatários.' });
        return;
      }

      config.destinatarios.push({ numero, nome, ativo: true });
      const salva = await salvarESincronizarConfig(config);
      await broadcastEstado();
      enviarJson(res, 201, { ok: true, config: salva });
      return;
    }

    if (metodo === 'PATCH' && pathname.startsWith('/api/destinatarios/')) {
      const alvo = soDigitos(decodeURIComponent(pathname.slice('/api/destinatarios/'.length)));
      const body = await lerCorpoJson(req);
      const config = await carregarConfig({ migrarSeAusente: true });

      const item = config.destinatarios.find((d) => mesmoNumeroBR(d.numero, alvo));
      if (!item) {
        enviarJson(res, 404, { erro: 'Destinatário não encontrado.' });
        return;
      }

      if (typeof body.ativo === 'boolean') item.ativo = body.ativo;
      if (typeof body.nome === 'string') item.nome = body.nome.trim();

      const salva = await salvarESincronizarConfig(config);
      await broadcastEstado();
      enviarJson(res, 200, { ok: true, config: salva });
      return;
    }

    if (metodo === 'DELETE' && pathname.startsWith('/api/destinatarios/')) {
      const alvo = soDigitos(decodeURIComponent(pathname.slice('/api/destinatarios/'.length)));
      const config = await carregarConfig({ migrarSeAusente: true });
      const antes = config.destinatarios.length;
      config.destinatarios = config.destinatarios.filter((d) => !mesmoNumeroBR(d.numero, alvo));

      if (config.destinatarios.length === antes) {
        enviarJson(res, 404, { erro: 'Destinatário não encontrado.' });
        return;
      }

      const salva = await salvarESincronizarConfig(config);
      await broadcastEstado();
      enviarJson(res, 200, { ok: true, config: salva });
      return;
    }

    if (metodo === 'POST' && pathname === '/api/executar') {
      if (operacaoAtiva) {
        enviarJson(res, 409, { erro: `Já existe uma operação em andamento (${operacaoAtiva}).` });
        return;
      }
      const body = await lerCorpoJson(req);
      const modo = body.modo === 'enviar' ? 'enviar' : body.modo === 'teste' ? 'teste' : null;
      if (!modo) {
        enviarJson(res, 400, { erro: 'Modo inválido. Use "teste" ou "enviar".' });
        return;
      }
      const estadoAtual = await montarEstado();
      if (!estadoAtual.prontidao.pronto) {
        enviarJson(res, 400, {
          erro: `Antes de executar, conclua: ${estadoAtual.prontidao.pendencias.join('; ')}.`,
          pendencias: estadoAtual.prontidao.pendencias,
        });
        return;
      }
      iniciarExecucaoScript(modo);
      enviarJson(res, 202, { ok: true, modo });
      return;
    }

    if (metodo === 'POST' && pathname === '/api/servidor/encerrar') {
      enviarJson(res, 200, { ok: true });
      setTimeout(() => encerrarServidor(), 150);
      return;
    }

    // Arquivos estáticos
    if (metodo === 'GET') {
      const relativo = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const caminhoResolvido = path.resolve(PUBLIC_DIR, relativo);
      if (!caminhoResolvido.startsWith(PUBLIC_DIR + path.sep) && caminhoResolvido !== PUBLIC_DIR) {
        res.writeHead(403);
        res.end('Acesso negado');
        return;
      }
      const ext = path.extname(caminhoResolvido);
      const mime = MIME_TYPES[ext];
      if (!mime) {
        res.writeHead(404);
        res.end('Não encontrado');
        return;
      }
      try {
        const conteudo = await readFile(caminhoResolvido);
        res.writeHead(200, {
          'Content-Type': mime,
          'Cache-Control': 'no-store',
        });
        res.end(conteudo);
        return;
      } catch (err) {
        if (err.code === 'ENOENT') {
          res.writeHead(404);
          res.end('Não encontrado');
          return;
        }
        throw err;
      }
    }

    enviarJson(res, 404, { erro: 'Rota não encontrada.' });
  } catch (err) {
    console.error('Erro no servidor do painel:', err);
    if (!res.headersSent) {
      enviarJson(res, 500, { erro: err?.message || 'Erro interno no servidor.' });
    }
  }
});

const heartbeat = setInterval(() => {
  for (const res of sseClients) {
    try {
      res.write(': ping\n\n');
    } catch {
      sseClients.delete(res);
    }
  }
}, 25_000);
heartbeat.unref();

function encerrarServidor() {
  clearInterval(heartbeat);
  if (abortPareamento) abortPareamento.abort();
  for (const res of sseClients) {
    try {
      res.end();
    } catch {
      // ignora
    }
  }
  sseClients.clear();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000).unref();
}

process.on('SIGINT', encerrarServidor);
process.on('SIGTERM', encerrarServidor);

server.on('error', async (err) => {
  if (err.code === 'EADDRINUSE') {
    try {
      const resp = await fetch(`${URL_PAINEL}/api/ping`, {
        signal: AbortSignal.timeout(1500),
      });
      const data = await resp.json();
      if (data?.ok && data?.app === 'whatsapp-resumo') {
        console.log(`Painel já está ativo em ${URL_PAINEL}. Abrindo no navegador...`);
        abrirNavegador(URL_PAINEL);
        process.exit(0);
      }
    } catch {
      // Porta ocupada por outro serviço
    }
    console.error(`A porta ${PORT} já está em uso em ${HOST}. Defina PAINEL_PORT=3334 se precisar de outra porta.`);
    process.exit(1);
  }
  console.error('Erro ao iniciar o painel:', err);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log(`Painel do Bot WhatsApp rodando em ${URL_PAINEL}`);
  console.log('Pressione Ctrl+C ou clique em "Encerrar painel" na tela para fechar.');
  abrirNavegador(URL_PAINEL);
});
