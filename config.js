import dotenv from 'dotenv';
import { access, chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises';

export const PASTA_DADOS = './dados';
export const ARQ_CONFIG = `${PASTA_DADOS}/config.json`;
export const ARQ_GRUPOS = `${PASTA_DADOS}/grupos.json`;
export const ARQ_CREDS = './auth_info/creds.json';
export const ARQ_ENV = './.env';
const ARQ_ENV_EXEMPLO = './.env.example';

const chavesCarregadasDoEnv = new Set();

export const soDigitos = (valor = '') => String(valor || '').replace(/\D/g, '');

const normalizarTexto = (texto = '') =>
  String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

/**
 * Compara dois números considerando a variação brasileira com/sem o 9º dígito
 * (ex.: 5581988000611 vs 558188000611).
 */
export function mesmoNumeroBR(a, b) {
  const da = soDigitos(a);
  const db = soDigitos(b);
  if (!da || !db) return false;
  if (da === db) return true;

  const [curto, longo] = da.length <= db.length ? [da, db] : [db, da];
  if (!curto.startsWith('55') || !longo.startsWith('55')) return false;
  if (curto.length === 12 && longo.length === 13 && longo[4] === '9') {
    return longo.slice(0, 4) + longo.slice(5) === curto;
  }
  return false;
}

export function formatarNumero(numero) {
  const d = soDigitos(numero);
  if (!d) return '';
  if (d.startsWith('55') && d.length === 13) {
    return `+${d.slice(0, 2)} (${d.slice(2, 4)}) ${d.slice(4, 9)}-${d.slice(9)}`;
  }
  if (d.startsWith('55') && d.length === 12) {
    return `+${d.slice(0, 2)} (${d.slice(2, 4)}) ${d.slice(4, 8)}-${d.slice(8)}`;
  }
  return `+${d}`;
}

async function existeArquivo(caminho) {
  try {
    await access(caminho);
    return true;
  } catch {
    return false;
  }
}

async function lerJsonSeguro(caminho, padrao) {
  try {
    return JSON.parse(await readFile(caminho, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return padrao;
    throw err;
  }
}

export function lerGruposEnv() {
  return (process.env.GRUPOS || process.env.GRUPO_ID || process.env.NOME_GRUPO || '')
    .split(';')
    .map((g) => g.trim())
    .filter(Boolean);
}

export function lerDestinatariosEnv() {
  return (process.env.DESTINATARIOS || '').split(',').map(soDigitos).filter(Boolean);
}

/**
 * Lê os metadados da conta autenticada em ./auth_info/creds.json sem expor segredos.
 */
export async function obterContaAutenticada() {
  try {
    const creds = JSON.parse(await readFile(ARQ_CREDS, 'utf8'));
    const rawId = creds?.me?.id;
    if (!rawId || typeof rawId !== 'string') {
      return { autenticado: false, numero: null, jid: null, nome: null };
    }
    const jid = rawId.replace(/:\d+@/, '@');
    const numero = soDigitos(jid.split('@')[0]);
    if (!numero) {
      return { autenticado: false, numero: null, jid: null, nome: null };
    }
    return {
      autenticado: true,
      numero,
      jid,
      nome: creds.me.name ? String(creds.me.name) : '',
    };
  } catch {
    return { autenticado: false, numero: null, jid: null, nome: null };
  }
}

function normalizarConfig(raw = {}) {
  const gruposDisponiveis = Array.isArray(raw.gruposDisponiveis)
    ? raw.gruposDisponiveis
        .filter((g) => g && g.id)
        .map((g) => ({ id: String(g.id), nome: String(g.nome || g.id) }))
    : [];

  const gruposSelecionados = Array.isArray(raw.gruposSelecionados)
    ? [...new Set(raw.gruposSelecionados.map((g) => String(g).trim()).filter(Boolean))]
    : [];

  const destinatarios = [];
  if (Array.isArray(raw.destinatarios)) {
    for (const item of raw.destinatarios) {
      const numero = soDigitos(item?.numero);
      if (!numero) continue;
      if (destinatarios.some((d) => mesmoNumeroBR(d.numero, numero))) continue;
      destinatarios.push({
        numero,
        nome: String(item?.nome || '').trim(),
        ativo: item?.ativo !== false,
      });
    }
  }

  return {
    incluirProprioNumero: typeof raw.incluirProprioNumero === 'boolean' ? raw.incluirProprioNumero : true,
    gruposDisponiveis,
    gruposSelecionados,
    destinatarios,
    atualizadoEm: raw.atualizadoEm ? String(raw.atualizadoEm) : null,
  };
}

export async function salvarConfig(config) {
  await mkdir(PASTA_DADOS, { recursive: true, mode: 0o700 });
  const normalizada = normalizarConfig(config);
  normalizada.atualizadoEm = new Date().toISOString();
  const temporario = `${ARQ_CONFIG}.tmp`;
  await writeFile(temporario, JSON.stringify(normalizada, null, 2), { mode: 0o600 });
  await rename(temporario, ARQ_CONFIG);
  return normalizada;
}

/**
 * Carrega dados/config.json. Caso ainda não exista e migrarSeAusente=true,
 * migra os grupos e destinatários do .env (e dados/grupos.json).
 */
export async function carregarConfig({ migrarSeAusente = true } = {}) {
  const existente = await lerJsonSeguro(ARQ_CONFIG, null);
  if (existente) {
    return normalizarConfig(existente);
  }

  if (!migrarSeAusente) {
    return normalizarConfig({});
  }

  const [conta, idsSalvos] = await Promise.all([
    obterContaAutenticada(),
    lerJsonSeguro(ARQ_GRUPOS, {}),
  ]);

  const gruposEnv = lerGruposEnv().map((entrada) => {
    if (entrada.endsWith('@g.us')) return entrada;
    return idsSalvos[normalizarTexto(entrada)] || entrada;
  });

  const destinatarios = [];
  for (const numero of lerDestinatariosEnv()) {
    if (conta.autenticado && mesmoNumeroBR(numero, conta.numero)) continue;
    if (destinatarios.some((d) => mesmoNumeroBR(d.numero, numero))) continue;
    destinatarios.push({ numero, nome: '', ativo: true });
  }

  const migrada = normalizarConfig({
    incluirProprioNumero: true,
    gruposDisponiveis: [],
    gruposSelecionados: gruposEnv,
    destinatarios,
  });

  if (migrada.gruposSelecionados.length > 0 || migrada.destinatarios.length > 0 || conta.autenticado) {
    return salvarConfig(migrada);
  }

  return migrada;
}

/**
 * Extrai a lista efetiva de grupos e destinatários ativos (com deduplicação BR).
 */
export function calcularAlvosEfetivos(config, conta) {
  const grupos = [...(config?.gruposSelecionados || [])];
  const destinatarios = [];

  if (config?.incluirProprioNumero !== false && conta?.autenticado && conta.numero) {
    destinatarios.push(conta.numero);
  }
  for (const d of config?.destinatarios || []) {
    if (!d?.ativo) continue;
    if (destinatarios.some((n) => mesmoNumeroBR(n, d.numero))) continue;
    destinatarios.push(d.numero);
  }

  return { grupos, destinatarios };
}

/**
 * Resolve a configuração efetiva usada pelo resumo.js em execução agendada ou manual.
 * Dá prioridade a dados/config.json e faz fallback para o .env se o arquivo não existir.
 */
export async function obterConfigExecucao() {
  const [temConfig, conta] = await Promise.all([
    existeArquivo(ARQ_CONFIG),
    obterContaAutenticada(),
  ]);

  let config;
  let grupos;
  let destinatarios = [];

  if (temConfig) {
    config = await carregarConfig({ migrarSeAusente: false });
    ({ grupos, destinatarios } = calcularAlvosEfetivos(config, conta));
  } else {
    grupos = lerGruposEnv();
    for (const numero of lerDestinatariosEnv()) {
      if (destinatarios.some((n) => mesmoNumeroBR(n, numero))) continue;
      destinatarios.push(numero);
    }
    config = normalizarConfig({
      incluirProprioNumero: true,
      gruposDisponiveis: [],
      gruposSelecionados: grupos,
      destinatarios: destinatarios
        .filter((n) => !conta.autenticado || !mesmoNumeroBR(n, conta.numero))
        .map((n) => ({ numero: n, nome: '', ativo: true })),
    });
  }

  const numeroAlerta =
    soDigitos(process.env.NUMERO_ALERTA) ||
    (conta.autenticado ? conta.numero : '') ||
    destinatarios[0] ||
    '';

  return { grupos, destinatarios, numeroAlerta, conta, config, temConfig };
}

// ---------- Configurações de IA e Gerais (.env) ----------
const TEMPLATE_ENV_PADRAO = [
  '# ---------- IA ----------',
  'ANTHROPIC_API_KEY=',
  'CLAUDE_MODEL=claude-opus-5-5',
  'GEMINI_API_KEY=',
  'GEMINI_MODEL=gemini-3.5-flash',
  '# PROVEDOR_IA=claude',
  '',
  '# ---------- Grupo ----------',
  'GRUPOS=',
  '',
  '# ---------- Destinatários ----------',
  'DESTINATARIOS=',
  'NUMERO_ALERTA=',
  '',
  'FUSO_HORARIO=America/Recife',
].join('\n');

export function mascararChave(chave = '') {
  const limpa = String(chave || '').trim();
  if (!limpa) return '';
  if (limpa.length <= 10) return `••••${limpa.slice(-2)}`;
  return `${limpa.slice(0, 4)}••••••••${limpa.slice(-4)}`;
}

export function validarFusoHorario(fuso) {
  if (!fuso || typeof fuso !== 'string') return false;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: fuso.trim() });
    return true;
  } catch {
    return false;
  }
}

function limparValorEnv(bruto = '') {
  const v = String(bruto || '').trim();
  if (
    v.length >= 2 &&
    ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'")))
  ) {
    return v.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }
  return v;
}

function parsearEnvTexto(conteudo = '') {
  const mapa = {};
  for (const linha of conteudo.split(/\r?\n/)) {
    const m = linha.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/);
    if (!m) continue;
    mapa[m[1]] = limparValorEnv(m[2]);
  }
  return mapa;
}

function formatarValorEnv(valor = '') {
  if (!valor) return '';
  if (/[\s#"\\]/.test(valor)) {
    return `"${valor.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  }
  return valor;
}

async function lerTextoEnvBase() {
  try {
    return await readFile(ARQ_ENV, 'utf8');
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  try {
    return await readFile(ARQ_ENV_EXEMPLO, 'utf8');
  } catch {
    return TEMPLATE_ENV_PADRAO;
  }
}

async function aplicarAtualizacoesEnv(atualizacoes) {
  const [envExiste, conteudoBase] = await Promise.all([
    existeArquivo(ARQ_ENV),
    lerTextoEnvBase(),
  ]);

  const linhas = conteudoBase ? conteudoBase.split(/\r?\n/) : [];
  for (const [chave, valRaw] of Object.entries(atualizacoes)) {
    const val = String(valRaw ?? '').replace(/[\r\n]/g, '').trim();
    const regexAtiva = new RegExp(`^\\s*${chave}\\s*=`);
    const regexComentada = new RegExp(`^\\s*#\\s*${chave}\\s*=`);
    const linhaFormatada = `${chave}=${formatarValorEnv(val)}`;

    const idxAtiva = linhas.findIndex((l) => regexAtiva.test(l));
    if (idxAtiva !== -1) {
      linhas[idxAtiva] = linhaFormatada;
      continue;
    }

    const idxComentada = linhas.findIndex((l) => regexComentada.test(l));
    if (idxComentada !== -1) {
      if (val !== '') {
        linhas[idxComentada] = linhaFormatada;
      }
      continue;
    }

    if (val !== '' || !envExiste) {
      linhas.push(linhaFormatada);
    }
  }

  const conteudoFinal = linhas.join('\n').replace(/\n*$/, '\n');
  const temporario = `${ARQ_ENV}.tmp`;
  await writeFile(temporario, conteudoFinal, { mode: 0o600 });
  await chmod(temporario, 0o600);
  await rename(temporario, ARQ_ENV);

  for (const [chave, valRaw] of Object.entries(atualizacoes)) {
    const val = String(valRaw ?? '').replace(/[\r\n]/g, '').trim();
    if (val) {
      process.env[chave] = val;
      chavesCarregadasDoEnv.add(chave);
    } else {
      delete process.env[chave];
      chavesCarregadasDoEnv.delete(chave);
    }
  }
}

export async function lerConfigEnv() {
  const envExiste = await existeArquivo(ARQ_ENV);
  let conteudo = '';
  if (envExiste) {
    conteudo = await readFile(ARQ_ENV, 'utf8');
  }

  const envArquivo = parsearEnvTexto(conteudo);
  const valor = (chave) => String((chave in envArquivo ? envArquivo[chave] : process.env[chave]) ?? '');

  const provedorRaw = valor('PROVEDOR_IA').trim().toLowerCase();
  const chaveClaude = valor('ANTHROPIC_API_KEY').trim();
  const chaveGemini = valor('GEMINI_API_KEY').trim();

  return {
    envExiste,
    provedor: provedorRaw === 'claude' || provedorRaw === 'gemini' ? provedorRaw : '',
    claudeModel: valor('CLAUDE_MODEL').trim() || 'claude-opus-5-5',
    geminiModel: valor('GEMINI_MODEL').trim() || 'gemini-3.5-flash',
    fusoHorario: valor('FUSO_HORARIO').trim() || 'America/Recife',
    numeroAlerta: soDigitos(valor('NUMERO_ALERTA')),
    temChaveClaude: Boolean(chaveClaude),
    chaveClaudeMascarada: mascararChave(chaveClaude),
    temChaveGemini: Boolean(chaveGemini),
    chaveGeminiMascarada: mascararChave(chaveGemini),
  };
}

export async function salvarConfigEnv(alteracoes = {}) {
  const limparLinha = (v) => String(v ?? '').replace(/[\r\n]/g, '').trim();

  const provedor = limparLinha(alteracoes.provedor).toLowerCase();
  if (!['', 'claude', 'gemini'].includes(provedor)) {
    throw new Error('Provedor de IA inválido. Use automático, claude ou gemini.');
  }

  const fusoHorario = limparLinha(alteracoes.fusoHorario) || 'America/Recife';
  if (!validarFusoHorario(fusoHorario)) {
    throw new Error(`Fuso horário inválido: "${fusoHorario}". Use um fuso IANA válido (ex.: America/Recife).`);
  }

  const numeroAlerta = soDigitos(alteracoes.numeroAlerta);
  if (numeroAlerta && (numeroAlerta.length < 10 || numeroAlerta.length > 15)) {
    throw new Error('Número de alerta inválido. Informe de 10 a 15 dígitos (país + DDD + número) ou deixe vazio.');
  }

  const claudeModel = limparLinha(alteracoes.claudeModel) || 'claude-opus-5-5';
  const geminiModel = limparLinha(alteracoes.geminiModel) || 'gemini-3.5-flash';

  const [conteudoBase, config, conta] = await Promise.all([
    lerTextoEnvBase(),
    carregarConfig({ migrarSeAusente: false }),
    obterContaAutenticada(),
  ]);
  const envAtual = parsearEnvTexto(conteudoBase);
  const { grupos, destinatarios } = calcularAlvosEfetivos(config, conta);

  const novaChaveClaude = limparLinha(alteracoes.claudeApiKey);
  const anthKey = alteracoes.limparChaveClaude === true
    ? ''
    : novaChaveClaude || String(envAtual.ANTHROPIC_API_KEY ?? process.env.ANTHROPIC_API_KEY ?? '').trim();

  const novaChaveGemini = limparLinha(alteracoes.geminiApiKey);
  const gemKey = alteracoes.limparChaveGemini === true
    ? ''
    : novaChaveGemini || String(envAtual.GEMINI_API_KEY ?? process.env.GEMINI_API_KEY ?? '').trim();

  await aplicarAtualizacoesEnv({
    ANTHROPIC_API_KEY: anthKey,
    CLAUDE_MODEL: claudeModel,
    GEMINI_API_KEY: gemKey,
    GEMINI_MODEL: geminiModel,
    PROVEDOR_IA: provedor,
    GRUPOS: grupos.join(';'),
    DESTINATARIOS: destinatarios.join(','),
    FUSO_HORARIO: fusoHorario,
    NUMERO_ALERTA: numeroAlerta,
  });

  return lerConfigEnv();
}

/**
 * Sincroniza grupos e destinatários salvos no painel para o .env.
 * Se o arquivo .env ainda não existir localmente, cria-o completo (permissão 0600)
 * com os padrões/valores atuais de IA e configurações gerais.
 */
export async function sincronizarConfigNoEnv(configParam = null) {
  const [config, conta, envExiste] = await Promise.all([
    configParam ?? carregarConfig({ migrarSeAusente: false }),
    obterContaAutenticada(),
    existeArquivo(ARQ_ENV),
  ]);

  const { grupos, destinatarios } = calcularAlvosEfetivos(config, conta);
  const atualizacoes = {
    GRUPOS: grupos.join(';'),
    DESTINATARIOS: destinatarios.join(','),
  };

  if (!envExiste) {
    const envAtual = await lerConfigEnv();
    atualizacoes.ANTHROPIC_API_KEY = String(process.env.ANTHROPIC_API_KEY || '').trim();
    atualizacoes.CLAUDE_MODEL = envAtual.claudeModel;
    atualizacoes.GEMINI_API_KEY = String(process.env.GEMINI_API_KEY || '').trim();
    atualizacoes.GEMINI_MODEL = envAtual.geminiModel;
    atualizacoes.PROVEDOR_IA = envAtual.provedor;
    atualizacoes.FUSO_HORARIO = envAtual.fusoHorario;
    atualizacoes.NUMERO_ALERTA = envAtual.numeroAlerta;
  }

  await aplicarAtualizacoesEnv(atualizacoes);
  return lerConfigEnv();
}

/**
 * Garante que o arquivo .env exista localmente antes da execução de qualquer comando.
 * Se já existir, carrega suas variáveis em process.env; se não existir, cria-o
 * (permissão 0600) com os dados atuais do painel/config.json e padrões do sistema.
 */
export async function garantirEnv() {
  if (await existeArquivo(ARQ_ENV)) {
    const antes = new Set(Object.keys(process.env));
    const res = dotenv.config({ path: ARQ_ENV, quiet: true });
    if (res?.parsed) {
      for (const k of Object.keys(res.parsed)) {
        if (!antes.has(k)) chavesCarregadasDoEnv.add(k);
      }
    }
    return { criadoAgora: false };
  }

  for (const k of chavesCarregadasDoEnv) {
    delete process.env[k];
  }
  chavesCarregadasDoEnv.clear();

  const [config, conta] = await Promise.all([
    carregarConfig({ migrarSeAusente: false }),
    obterContaAutenticada(),
  ]);
  const { grupos, destinatarios } = calcularAlvosEfetivos(config, conta);
  const provedorRaw = String(process.env.PROVEDOR_IA || '').trim().toLowerCase();

  await aplicarAtualizacoesEnv({
    ANTHROPIC_API_KEY: String(process.env.ANTHROPIC_API_KEY || '').trim(),
    CLAUDE_MODEL: String(process.env.CLAUDE_MODEL || '').trim() || 'claude-opus-5-5',
    GEMINI_API_KEY: String(process.env.GEMINI_API_KEY || '').trim(),
    GEMINI_MODEL: String(process.env.GEMINI_MODEL || '').trim() || 'gemini-3.5-flash',
    PROVEDOR_IA: provedorRaw === 'claude' || provedorRaw === 'gemini' ? provedorRaw : '',
    GRUPOS: grupos.join(';'),
    DESTINATARIOS: destinatarios.join(','),
    NUMERO_ALERTA: soDigitos(process.env.NUMERO_ALERTA),
    FUSO_HORARIO: String(process.env.FUSO_HORARIO || '').trim() || 'America/Recife',
  });

  return { criadoAgora: true };
}

export function obterResumoIA(configEnv) {
  const chaveClaude = Boolean(configEnv?.temChaveClaude);
  const chaveGemini = Boolean(configEnv?.temChaveGemini);
  const forcado = String(configEnv?.provedor || '').trim().toLowerCase();
  const provedor = forcado || (chaveClaude ? 'claude' : chaveGemini ? 'gemini' : '');

  if (provedor === 'claude') {
    return {
      provedor: 'claude',
      nome: 'Claude',
      modelo: configEnv?.claudeModel || 'claude-opus-5-5',
      configurado: chaveClaude,
    };
  }
  if (provedor === 'gemini') {
    return {
      provedor: 'gemini',
      nome: 'Gemini',
      modelo: configEnv?.geminiModel || 'gemini-3.5-flash',
      configurado: chaveGemini,
    };
  }
  return { provedor: null, nome: null, modelo: null, configurado: false };
}

export function avaliarProntidao({ conta, config, ia, grupos: gruposParam, destinatarios: destParam } = {}) {
  const calculados = calcularAlvosEfetivos(config, conta);
  const grupos = gruposParam ?? calculados.grupos;
  const destinatarios = destParam ?? calculados.destinatarios;

  const passos = [
    {
      id: 'conexao',
      titulo: 'Conectar WhatsApp',
      concluido: Boolean(conta?.autenticado),
      aba: 'tab-conexao',
      detalhe: conta?.autenticado
        ? conta.numeroFormatado || formatarNumero(conta.numero)
        : 'Escaneie o QR Code na aba Conexão',
    },
    {
      id: 'grupos',
      titulo: 'Selecionar grupos',
      concluido: grupos.length > 0,
      aba: 'tab-grupos',
      detalhe:
        grupos.length > 0
          ? `${grupos.length} grupo(s) marcado(s)`
          : 'Marque pelo menos 1 grupo na aba Grupos',
    },
    {
      id: 'destinatarios',
      titulo: 'Definir destinatários',
      concluido: destinatarios.length > 0,
      aba: 'tab-destinatarios',
      detalhe:
        destinatarios.length > 0
          ? `${destinatarios.length} destinatário(s) ativo(s)`
          : 'Conecte o aparelho ou adicione um destinatário',
    },
    {
      id: 'ia',
      titulo: 'Configurar chave da IA',
      concluido: Boolean(ia?.configurado),
      aba: 'tab-config-ia',
      detalhe: ia?.configurado
        ? `${ia.nome} (${ia.modelo})`
        : 'Cadastre uma chave do Gemini ou Claude na aba IA',
    },
  ];

  const concluidos = passos.filter((p) => p.concluido).length;
  const pendencias = passos.filter((p) => !p.concluido).map((p) => `${p.titulo}: ${p.detalhe}`);

  return {
    pronto: concluidos === passos.length,
    concluidos,
    total: passos.length,
    passos,
    pendencias,
  };
}
