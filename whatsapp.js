import { rm } from 'node:fs/promises';
import makeWASocket, {
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
} from 'baileys';
import pino from 'pino';
import qrcode from 'qrcode-terminal';

export const AUTH_DIR = './auth_info';
const MAX_RECONEXOES = 5;

// A biblioteca de criptografia do WhatsApp (libsignal) imprime as sessões inteiras,
// com chaves privadas, via console.info/console.warn. Isso não pode ir para os logs.
const AVISOS_DE_SESSAO = /^(Closing session|Opening session|Removing old closed session|Session already)/;
for (const metodo of ['info', 'warn']) {
  const original = console[metodo].bind(console);
  console[metodo] = (primeiro, ...resto) => {
    if (typeof primeiro === 'string' && AVISOS_DE_SESSAO.test(primeiro)) return;
    original(primeiro, ...resto);
  };
}

export const esperar = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const log = (...args) => console.log(`[${new Date().toISOString()}]`, ...args);

/**
 * Remove os arquivos da sessão do WhatsApp para permitir um novo pareamento por QR Code.
 */
export async function limparSessao() {
  await rm(AUTH_DIR, { recursive: true, force: true });
}

/**
 * Conecta ao WhatsApp e resolve quando a conexão abrir.
 *
 * - permitirQR: true só no pareamento manual. Na execução agendada, pedir QR Code
 *   significa que a sessão não existe mais, então vira erro (ninguém vai escanear).
 * - aoCriarSocket: registra listeners em cada socket criado, inclusive após reconexão.
 * - onQR: callback opcional para receber o texto do QR Code (usado pela interface web).
 * - limparSeLogout: quando true (ou permitirQR), limpa auth_info em caso de LOGOUT e reinicia para gerar novo QR.
 * - signal: AbortSignal opcional para cancelar o pareamento em andamento.
 *
 * Retorna { sock, fechar }. Use sempre conexao.sock (ele muda se houver reconexão).
 */
export async function conectar({
  permitirQR = false,
  aoCriarSocket,
  onQR,
  limparSeLogout = false,
  signal,
} = {}) {
  if (signal?.aborted) {
    const err = new Error('Conexão cancelada.');
    err.name = 'AbortError';
    throw err;
  }

  let { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  const { version } = await fetchLatestBaileysVersion();

  let reconexoes = 0;
  let jaLimpouLogout = false;
  let reconexaoTimer = null;

  const conexao = {
    sock: null,
    encerrado: false,
    fechar() {
      this.encerrado = true;
      if (reconexaoTimer) {
        clearTimeout(reconexaoTimer);
        reconexaoTimer = null;
      }
      this.sock?.end(undefined);
    },
  };

  return new Promise((resolve, reject) => {
    let finalizado = false;

    const finalizar = (fn, valor) => {
      if (finalizado) return;
      finalizado = true;
      signal?.removeEventListener('abort', aoAbortar);
      fn(valor);
    };

    const aoAbortar = () => {
      conexao.fechar();
      const err = new Error('Conexão cancelada.');
      err.name = 'AbortError';
      finalizar(reject, err);
    };

    signal?.addEventListener('abort', aoAbortar, { once: true });

    const iniciar = () => {
      if (conexao.encerrado || finalizado || signal?.aborted) return;

      const sock = makeWASocket({
        version,
        auth: state,
        logger: pino({ level: 'silent' }),
        markOnlineOnConnect: false, // não "rouba" as notificações do celular
      });
      conexao.sock = sock;

      sock.ev.on('creds.update', saveCreds);
      aoCriarSocket?.(sock);

      sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
        if (conexao.encerrado || finalizado) return;

        if (qr) {
          if (!permitirQR) {
            conexao.fechar();
            finalizar(
              reject,
              new Error('SEM_SESSAO: a sessão não existe ou expirou. Rode "npm run parear" ou use o painel.'),
            );
            return;
          }
          if (onQR) {
            onQR(qr);
          } else {
            console.log('\nNo celular do bot: WhatsApp > Aparelhos conectados > Conectar um aparelho\n');
            qrcode.generate(qr, { small: true });
          }
        }

        if (connection === 'open') {
          reconexoes = 0;
          finalizar(resolve, conexao);
          return;
        }

        if (connection === 'close') {
          if (conexao.encerrado || finalizado) return;

          const codigo = lastDisconnect?.error?.output?.statusCode;
          if (codigo === DisconnectReason.loggedOut) {
            if ((permitirQR || limparSeLogout) && !jaLimpouLogout) {
              jaLimpouLogout = true;
              try {
                log('Sessão desconectada; limpando auth_info para gerar novo QR Code...');
                sock.end(undefined);
                await limparSessao();
                ({ state, saveCreds } = await useMultiFileAuthState(AUTH_DIR));
                reconexoes = 0;
                iniciar();
              } catch (err) {
                finalizar(reject, err);
              }
              return;
            }
            finalizar(
              reject,
              new Error('LOGOUT: o aparelho foi desconectado pelo celular. Rode "npm run parear" ou use o painel.'),
            );
            return;
          }

          if (++reconexoes > MAX_RECONEXOES) {
            finalizar(
              reject,
              new Error(`A conexão caiu ${MAX_RECONEXOES} vezes seguidas (último código: ${codigo}).`),
            );
            return;
          }

          // Logo após escanear o QR, o WhatsApp derruba a conexão de propósito
          // (restartRequired) e espera uma reconexão imediata.
          log(`Conexão fechada (código ${codigo}). Reconectando...`);
          const atraso = codigo === DisconnectReason.restartRequired ? 0 : 3000;
          reconexaoTimer = setTimeout(() => {
            reconexaoTimer = null;
            iniciar();
          }, atraso);
        }
      });
    };

    iniciar();
  });
}
