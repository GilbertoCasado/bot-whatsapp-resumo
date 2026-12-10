const state = {
  data: null,
  filtroGrupo: '',
  salvandoCount: 0,
  configIaDirty: false,
};

const els = {
  badgeIA: document.getElementById('badge-ia'),
  badgeConexao: document.getElementById('badge-conexao'),
  badgeSalvo: document.getElementById('badge-salvo'),
  btnEncerrar: document.getElementById('btn-encerrar'),
  alertaGlobal: document.getElementById('alerta-global'),

  guiaInicial: document.getElementById('guia-inicial'),
  guiaEnvCriado: document.getElementById('guia-env-criado'),
  guiaProgresso: document.getElementById('guia-progresso'),
  guiaPassos: document.getElementById('guia-passos'),
  btnGuiaTutorialGemini: document.getElementById('btn-guia-tutorial-gemini'),

  tabCountGrupos: document.getElementById('tab-count-grupos'),
  tabCountDest: document.getElementById('tab-count-dest'),
  tabDotExec: document.getElementById('tab-dot-exec'),
  overviewGrupos: document.getElementById('overview-grupos'),
  overviewDest: document.getElementById('overview-dest'),
  overviewIa: document.getElementById('overview-ia'),

  authStatusPill: document.getElementById('auth-status-pill'),
  authConectado: document.getElementById('auth-conectado'),
  authDesconectado: document.getElementById('auth-desconectado'),
  contaNome: document.getElementById('conta-nome'),
  contaNumero: document.getElementById('conta-numero'),
  btnAtualizarGrupos: document.getElementById('btn-atualizar-grupos'),
  btnDesconectar: document.getElementById('btn-desconectar'),
  authErro: document.getElementById('auth-erro'),
  qrArea: document.getElementById('qr-area'),
  qrLoading: document.getElementById('qr-loading'),
  qrImg: document.getElementById('qr-img'),
  qrInstrucao: document.getElementById('qr-instrucao'),
  btnConectar: document.getElementById('btn-conectar'),
  btnCancelarAuth: document.getElementById('btn-cancelar-auth'),

  destContagem: document.getElementById('dest-contagem'),
  chkProprio: document.getElementById('chk-proprio'),
  proprioTitulo: document.getElementById('proprio-titulo'),
  proprioSubtitulo: document.getElementById('proprio-subtitulo'),
  listaDestinatarios: document.getElementById('lista-destinatarios'),
  formDestinatario: document.getElementById('form-destinatario'),
  inputDestNome: document.getElementById('input-dest-nome'),
  inputDestNumero: document.getElementById('input-dest-numero'),
  btnAddDest: document.getElementById('btn-add-dest'),
  destErro: document.getElementById('dest-erro'),

  gruposContagem: document.getElementById('grupos-contagem'),
  buscaGrupos: document.getElementById('busca-grupos'),
  btnAtualizarGruposAba: document.getElementById('btn-atualizar-grupos-aba'),
  btnMarcarVisiveis: document.getElementById('btn-marcar-visiveis'),
  btnDesmarcarGrupos: document.getElementById('btn-desmarcar-grupos'),
  gruposVazio: document.getElementById('grupos-vazio'),
  listaGrupos: document.getElementById('lista-grupos'),

  configIaPill: document.getElementById('config-ia-pill'),
  envStatusNote: document.getElementById('env-status-note'),
  formConfigIa: document.getElementById('form-config-ia'),
  selectProvedor: document.getElementById('select-provedor'),
  badgeChaveGemini: document.getElementById('badge-chave-gemini'),
  inputGeminiKey: document.getElementById('input-gemini-key'),
  inputGeminiModel: document.getElementById('input-gemini-model'),
  btnLimparGemini: document.getElementById('btn-limpar-gemini'),
  badgeChaveClaude: document.getElementById('badge-chave-claude'),
  inputClaudeKey: document.getElementById('input-claude-key'),
  inputClaudeModel: document.getElementById('input-claude-model'),
  btnLimparClaude: document.getElementById('btn-limpar-claude'),
  inputFuso: document.getElementById('input-fuso'),
  inputAlerta: document.getElementById('input-alerta'),
  btnSalvarIa: document.getElementById('btn-salvar-ia'),
  configIaFeedback: document.getElementById('config-ia-feedback'),
  btnTutorialGemini: document.getElementById('btn-tutorial-gemini'),

  execStatusPill: document.getElementById('exec-status-pill'),
  execPendencias: document.getElementById('exec-pendencias'),
  execPendenciasLista: document.getElementById('exec-pendencias-lista'),
  btnIrPendencia: document.getElementById('btn-ir-pendencia'),
  btnTestar: document.getElementById('btn-testar'),
  btnEnviarAgora: document.getElementById('btn-enviar-agora'),
  btnLimparLog: document.getElementById('btn-limpar-log'),
  logTerminal: document.getElementById('log-terminal'),

  dialogEnviar: document.getElementById('dialog-enviar'),
  dialogEnviarTexto: document.getElementById('dialog-enviar-texto'),
  dialogDesconectar: document.getElementById('dialog-desconectar'),
  dialogTutorialGemini: document.getElementById('dialog-tutorial-gemini'),
};

function formatarNumero(numero = '') {
  const d = String(numero).replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('55') && d.length === 13) {
    return `+${d.slice(0, 2)} (${d.slice(2, 4)}) ${d.slice(4, 9)}-${d.slice(9)}`;
  }
  if (d.startsWith('55') && d.length === 12) {
    return `+${d.slice(0, 2)} (${d.slice(2, 4)}) ${d.slice(4, 8)}-${d.slice(8)}`;
  }
  return `+${d}`;
}

function mostrarAlertaGlobal(msg) {
  if (!msg) {
    els.alertaGlobal.hidden = true;
    els.alertaGlobal.textContent = '';
    return;
  }
  els.alertaGlobal.textContent = msg;
  els.alertaGlobal.hidden = false;
}

function definirStatusSalvo(texto, classe = 'pill-save') {
  els.badgeSalvo.textContent = texto;
  els.badgeSalvo.className = `pill ${classe}`;
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.erro || `Erro HTTP ${res.status}`);
  }
  return data;
}

async function salvarComFeedback(fn) {
  state.salvandoCount++;
  definirStatusSalvo('Salvando...', 'pill-warn');
  mostrarAlertaGlobal('');
  try {
    const res = await fn();
    if (res?.config && state.data) {
      state.data.config = res.config;
    }
    definirStatusSalvo('Salvo ✓', 'pill-ok');
    return res;
  } catch (err) {
    definirStatusSalvo('Erro ao salvar', 'pill-err');
    mostrarAlertaGlobal(err.message);
    throw err;
  } finally {
    state.salvandoCount--;
  }
}

function obterTodosGruposParaExibir() {
  const config = state.data?.config;
  if (!config) return [];
  const mapa = new Map();
  for (const g of config.gruposDisponiveis || []) {
    mapa.set(g.id, { id: g.id, nome: g.nome, emCache: true });
  }
  for (const sel of config.gruposSelecionados || []) {
    if (!mapa.has(sel)) {
      mapa.set(sel, { id: sel, nome: sel, emCache: false });
    }
  }
  return [...mapa.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

function contarDestinatariosAtivos() {
  const { conta, config } = state.data || {};
  if (!config) return 0;
  let total = conta?.autenticado && config.incluirProprioNumero !== false ? 1 : 0;
  total += (config.destinatarios || []).filter((d) => d.ativo).length;
  return total;
}

function renderAuth() {
  const d = state.data;
  if (!d) return;

  const { conta, operacaoAtiva, statusAuth, erroAuth, qrDataUrl } = d;
  const ocupado = Boolean(operacaoAtiva);
  const pareando = operacaoAtiva === 'pareando';

  if (d.ia?.configurado) {
    els.badgeIA.textContent = `IA: ${d.ia.nome} (${d.ia.modelo})`;
    els.badgeIA.className = 'pill pill-muted';
    els.overviewIa.textContent = `${d.ia.nome} (${d.ia.modelo})`;
  } else {
    els.badgeIA.textContent = 'IA não configurada no .env';
    els.badgeIA.className = 'pill pill-err';
    els.overviewIa.textContent = 'Não configurada';
  }

  els.btnAtualizarGruposAba.disabled = ocupado;
  els.btnAtualizarGruposAba.textContent =
    operacaoAtiva === 'sincronizando' ? 'Buscando...' : 'Atualizar grupos';

  if (conta?.autenticado && !pareando) {
    els.badgeConexao.textContent = `Conectado: ${conta.numeroFormatado || conta.numero}`;
    els.badgeConexao.className = 'pill pill-ok';

    els.authStatusPill.textContent = operacaoAtiva === 'sincronizando' ? 'Sincronizando...' : 'Sessão ativa';
    els.authStatusPill.className = operacaoAtiva === 'sincronizando' ? 'pill pill-warn' : 'pill pill-ok';

    els.authConectado.hidden = false;
    els.authDesconectado.hidden = true;
    els.contaNome.textContent = conta.nome || 'WhatsApp do bot';
    els.contaNumero.textContent = conta.numeroFormatado || conta.numero || '';

    els.btnAtualizarGrupos.disabled = ocupado;
    els.btnAtualizarGrupos.textContent =
      operacaoAtiva === 'sincronizando' ? 'Buscando grupos...' : 'Atualizar grupos do WhatsApp';
    els.btnDesconectar.disabled = ocupado;
  } else {
    els.badgeConexao.textContent = pareando ? 'Pareando...' : 'Desconectado';
    els.badgeConexao.className = pareando ? 'pill pill-warn' : 'pill pill-err';

    const rotulosStatus = {
      ocioso: 'Sem sessão',
      conectando: 'Conectando...',
      aguardando_qr: 'Aguardando QR Code',
      sincronizando: 'Sincronizando grupos...',
      erro: 'Erro na conexão',
    };
    els.authStatusPill.textContent = rotulosStatus[statusAuth] || 'Sem sessão';
    els.authStatusPill.className = statusAuth === 'erro' ? 'pill pill-err' : pareando ? 'pill pill-warn' : 'pill pill-muted';

    els.authConectado.hidden = true;
    els.authDesconectado.hidden = false;

    if (erroAuth) {
      els.authErro.textContent = erroAuth;
      els.authErro.hidden = false;
    } else {
      els.authErro.hidden = true;
    }

    if (pareando) {
      els.qrArea.hidden = false;
      if (qrDataUrl) {
        els.qrImg.src = qrDataUrl;
        els.qrImg.hidden = false;
        els.qrLoading.hidden = true;
        els.qrInstrucao.textContent =
          'No celular do bot: WhatsApp > Aparelhos conectados > Conectar um aparelho';
      } else {
        els.qrImg.hidden = true;
        els.qrLoading.hidden = false;
        els.qrLoading.textContent =
          statusAuth === 'sincronizando'
            ? 'Conectado! Carregando seus grupos...'
            : 'Gerando QR Code...';
        els.qrInstrucao.textContent =
          statusAuth === 'sincronizando'
            ? 'Aguarde alguns segundos enquanto buscamos os grupos.'
            : 'Iniciando sessão segura com o WhatsApp...';
      }
      els.btnConectar.hidden = true;
      els.btnCancelarAuth.hidden = false;
      els.btnCancelarAuth.disabled = statusAuth === 'sincronizando';
    } else {
      els.qrArea.hidden = true;
      els.qrImg.hidden = true;
      els.btnConectar.hidden = false;
      els.btnConectar.disabled = ocupado;
      els.btnCancelarAuth.hidden = true;
    }
  }
}

function renderDestinatarios() {
  const d = state.data;
  if (!d) return;

  const { conta, config } = d;
  const ativos = contarDestinatariosAtivos();
  els.destContagem.textContent = `${ativos} ativo${ativos === 1 ? '' : 's'}`;
  els.destContagem.className = ativos > 0 ? 'pill pill-ok' : 'pill pill-warn';
  els.tabCountDest.textContent = String(ativos);
  els.overviewDest.textContent = String(ativos);

  els.chkProprio.checked = config.incluirProprioNumero !== false;
  if (conta?.autenticado) {
    els.proprioTitulo.textContent = conta.nome ? `${conta.nome} (este aparelho)` : 'Este aparelho';
    els.proprioSubtitulo.textContent = conta.numeroFormatado || conta.numero;
  } else {
    els.proprioTitulo.textContent = 'Este aparelho (número autenticado)';
    els.proprioSubtitulo.textContent = 'Conecte o WhatsApp para identificar automaticamente';
  }

  els.listaDestinatarios.replaceChildren();
  for (const dest of config.destinatarios || []) {
    const row = document.createElement('div');
    row.className = 'recipient-item';

    const label = document.createElement('label');
    label.className = 'check-row';

    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.className = 'checkbox-custom';
    chk.checked = dest.ativo !== false;
    chk.addEventListener('change', async () => {
      const novoAtivo = chk.checked;
      dest.ativo = novoAtivo;
      renderDestinatarios();
      try {
        await salvarComFeedback(() =>
          api(`/api/destinatarios/${encodeURIComponent(dest.numero)}`, {
            method: 'PATCH',
            body: JSON.stringify({ ativo: novoAtivo }),
          }),
        );
      } catch {
        dest.ativo = !novoAtivo;
        renderDestinatarios();
      }
    });

    const content = document.createElement('span');
    content.className = 'check-content';

    const title = document.createElement('span');
    title.className = 'check-title';
    title.textContent = dest.nome || formatarNumero(dest.numero);

    const sub = document.createElement('span');
    sub.className = 'check-sub mono';
    sub.textContent = dest.nome ? formatarNumero(dest.numero) : 'Destinatário adicional';

    content.append(title, sub);
    label.append(chk, content);

    const btnDel = document.createElement('button');
    btnDel.type = 'button';
    btnDel.className = 'btn-remove';
    btnDel.title = `Remover ${dest.nome || dest.numero}`;
    btnDel.setAttribute('aria-label', `Remover ${dest.nome || dest.numero}`);
    btnDel.textContent = '✕';
    btnDel.addEventListener('click', async () => {
      await salvarComFeedback(() =>
        api(`/api/destinatarios/${encodeURIComponent(dest.numero)}`, {
          method: 'DELETE',
        }),
      );
      await carregarEstado();
    });

    row.append(label, btnDel);
    els.listaDestinatarios.append(row);
  }
}

function renderGrupos() {
  const d = state.data;
  if (!d) return;

  const { config } = d;
  const todos = obterTodosGruposParaExibir();
  const selecionados = new Set(config.gruposSelecionados || []);

  els.gruposContagem.textContent = `${selecionados.size} selecionado${selecionados.size === 1 ? '' : 's'} · ${todos.length} listado${todos.length === 1 ? '' : 's'}`;
  els.gruposContagem.className = selecionados.size > 0 ? 'pill pill-ok' : 'pill pill-warn';
  els.tabCountGrupos.textContent = String(selecionados.size);
  els.overviewGrupos.textContent = String(selecionados.size);

  const scrollAnterior = els.listaGrupos.scrollTop;
  els.gruposVazio.hidden = todos.length > 0;
  els.listaGrupos.replaceChildren();

  const termo = state.filtroGrupo.trim().toLowerCase();
  const filtrados = termo
    ? todos.filter((g) => g.nome.toLowerCase().includes(termo) || g.id.toLowerCase().includes(termo))
    : todos;

  for (const grupo of filtrados) {
    const label = document.createElement('label');
    label.className = 'check-row';

    const chk = document.createElement('input');
    chk.type = 'checkbox';
    chk.className = 'checkbox-custom';
    chk.checked = selecionados.has(grupo.id);
    chk.addEventListener('change', async () => {
      const atual = new Set(state.data.config.gruposSelecionados || []);
      if (chk.checked) atual.add(grupo.id);
      else atual.delete(grupo.id);
      const ids = [...atual];
      state.data.config.gruposSelecionados = ids;
      renderGrupos();
      await salvarComFeedback(() =>
        api('/api/grupos/selecionados', {
          method: 'PUT',
          body: JSON.stringify({ ids }),
        }),
      );
    });

    const content = document.createElement('span');
    content.className = 'check-content';

    const title = document.createElement('span');
    title.className = 'check-title';
    title.textContent = grupo.nome;

    const sub = document.createElement('span');
    sub.className = 'check-sub mono';
    sub.textContent = grupo.emCache ? grupo.id : `${grupo.id} (configurado anteriormente)`;

    content.append(title, sub);
    label.append(chk, content);
    els.listaGrupos.append(label);
  }
  els.listaGrupos.scrollTop = scrollAnterior;
}

function renderExecucao() {
  const d = state.data;
  if (!d) return;

  const ocupado = Boolean(d.operacaoAtiva);
  const { logExecucao, prontidao } = d;
  const pronto = prontidao ? prontidao.pronto : true;

  els.btnTestar.disabled = ocupado || !pronto;
  els.btnEnviarAgora.disabled = ocupado || !pronto;
  els.tabDotExec.hidden = !logExecucao.rodando;

  if (prontidao && !prontidao.pronto) {
    els.execPendencias.hidden = false;
    els.execPendenciasLista.replaceChildren();
    for (const item of prontidao.pendencias) {
      const li = document.createElement('li');
      li.textContent = item;
      els.execPendenciasLista.append(li);
    }
  } else {
    els.execPendencias.hidden = true;
    els.execPendenciasLista.replaceChildren();
  }

  if (logExecucao.rodando) {
    els.execStatusPill.textContent =
      logExecucao.modo === 'teste' ? 'Testando...' : 'Enviando resumo...';
    els.execStatusPill.className = 'pill pill-warn';
  } else if (logExecucao.codigoSaida === 0) {
    els.execStatusPill.textContent = 'Concluído (ok)';
    els.execStatusPill.className = 'pill pill-ok';
  } else if (logExecucao.codigoSaida !== null) {
    els.execStatusPill.textContent = `Falhou (código ${logExecucao.codigoSaida})`;
    els.execStatusPill.className = 'pill pill-err';
  } else {
    els.execStatusPill.textContent = 'Pronto';
    els.execStatusPill.className = 'pill pill-muted';
  }

  renderLogLinhas(logExecucao.linhas || []);
}

function renderLogLinhas(linhas) {
  if (!linhas || linhas.length === 0) {
    els.logTerminal.textContent = 'Nenhuma execução iniciada nesta sessão.';
    return;
  }
  els.logTerminal.replaceChildren();
  for (const item of linhas) {
    const span = document.createElement('span');
    if (item.stream === 'stderr') span.className = 'log-line-err';
    span.textContent = `${item.texto}\n`;
    els.logTerminal.append(span);
  }
  els.logTerminal.scrollTop = els.logTerminal.scrollHeight;
}

function appendLogLinha(item) {
  if (!state.data) return;
  const linhas = state.data.logExecucao.linhas;
  if (linhas.length === 0) {
    els.logTerminal.replaceChildren();
  }
  linhas.push(item);
  const span = document.createElement('span');
  if (item.stream === 'stderr') span.className = 'log-line-err';
  span.textContent = `${item.texto}\n`;
  els.logTerminal.append(span);
  els.logTerminal.scrollTop = els.logTerminal.scrollHeight;
}

function renderConfigIa(forcarCampos = false) {
  const d = state.data;
  if (!d) return;
  const env = d.configEnv || {};

  if (env.envExiste === false) {
    els.envStatusNote.textContent =
      'O arquivo .env ainda não existe localmente — ele será criado automaticamente (permissão 0600) ao salvar suas configurações.';
  } else {
    els.envStatusNote.textContent =
      'Salvo com segurança no .env local (as chaves já configuradas são exibidas mascaradas e permanecem preservadas se você deixar o campo em branco).';
  }

  if (d.ia?.configurado) {
    els.configIaPill.textContent = `Ativo: ${d.ia.nome} (${d.ia.modelo})`;
    els.configIaPill.className = 'pill pill-ok';
  } else {
    els.configIaPill.textContent = 'Chave de IA ausente';
    els.configIaPill.className = 'pill pill-err';
  }

  if (env.temChaveGemini) {
    els.badgeChaveGemini.textContent = `Configurada (${env.chaveGeminiMascarada})`;
    els.badgeChaveGemini.className = 'pill pill-ok';
    els.btnLimparGemini.hidden = false;
  } else {
    els.badgeChaveGemini.textContent = 'Não configurada';
    els.badgeChaveGemini.className = 'pill pill-muted';
    els.btnLimparGemini.hidden = true;
  }

  if (env.temChaveClaude) {
    els.badgeChaveClaude.textContent = `Configurada (${env.chaveClaudeMascarada})`;
    els.badgeChaveClaude.className = 'pill pill-ok';
    els.btnLimparClaude.hidden = false;
  } else {
    els.badgeChaveClaude.textContent = 'Não configurada';
    els.badgeChaveClaude.className = 'pill pill-muted';
    els.btnLimparClaude.hidden = true;
  }

  if (forcarCampos || !state.configIaDirty) {
    els.selectProvedor.value = env.provedor || '';
    els.inputGeminiModel.value = env.geminiModel || 'gemini-3.5-flash';
    els.inputClaudeModel.value = env.claudeModel || 'claude-opus-5-5';
    els.inputFuso.value = env.fusoHorario || 'America/Recife';
    els.inputAlerta.value = env.numeroAlerta || '';
  }

  const executando = d.operacaoAtiva === 'executando';
  els.btnSalvarIa.disabled = executando;
  els.btnLimparGemini.disabled = executando;
  els.btnLimparClaude.disabled = executando;
}

function renderGuiaInicial() {
  const d = state.data;
  if (!d?.prontidao) return;
  const { prontidao, envCriadoNaSessao } = d;

  if (prontidao.pronto) {
    els.guiaInicial.hidden = true;
    return;
  }

  els.guiaInicial.hidden = false;
  els.guiaEnvCriado.hidden = !envCriadoNaSessao;
  els.guiaProgresso.textContent = `${prontidao.concluidos} de ${prontidao.total} concluídos`;

  els.guiaPassos.replaceChildren();
  prontidao.passos.forEach((passo, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `guide-step${passo.concluido ? ' guide-step-done' : ''}`;
    btn.addEventListener('click', () => {
      ativarAba(passo.aba);
      if (passo.id === 'ia') {
        els.inputGeminiKey.focus();
      }
    });

    const num = document.createElement('span');
    num.className = 'guide-step-num';
    num.textContent = passo.concluido ? '✓' : String(idx + 1);

    const body = document.createElement('span');
    body.className = 'guide-step-body';

    const title = document.createElement('span');
    title.className = 'guide-step-title';
    title.textContent = passo.titulo;

    const detail = document.createElement('span');
    detail.className = 'guide-step-detail';
    detail.textContent = passo.detalhe;

    body.append(title, detail);
    btn.append(num, body);
    els.guiaPassos.append(btn);
  });
}

function renderTudo() {
  renderGuiaInicial();
  renderAuth();
  renderDestinatarios();
  renderGrupos();
  renderConfigIa();
  renderExecucao();
}

async function carregarEstado() {
  state.data = await api('/api/estado');
  renderTudo();
}

// ---------- Eventos de UI ----------
els.btnConectar.addEventListener('click', async () => {
  mostrarAlertaGlobal('');
  try {
    await api('/api/auth/conectar', { method: 'POST', body: JSON.stringify({}) });
  } catch (err) {
    mostrarAlertaGlobal(err.message);
  }
});

els.btnCancelarAuth.addEventListener('click', async () => {
  await api('/api/auth/cancelar', { method: 'POST', body: '{}' }).catch(() => {});
});

els.btnDesconectar.addEventListener('click', () => {
  els.dialogDesconectar.showModal();
});

els.dialogDesconectar.addEventListener('close', async () => {
  const escolha = els.dialogDesconectar.returnValue;
  els.dialogDesconectar.returnValue = '';
  if (escolha !== 'confirmar') return;
  mostrarAlertaGlobal('');
  try {
    await api('/api/auth/desconectar', { method: 'POST', body: '{}' });
    await carregarEstado();
  } catch (err) {
    mostrarAlertaGlobal(err.message);
  }
});

async function atualizarGruposDoWhatsApp() {
  mostrarAlertaGlobal('');
  try {
    const res = await api('/api/grupos/atualizar', { method: 'POST', body: '{}' });
    if (state.data) {
      state.data.config = res.config;
      state.data.conta = res.conta;
      renderTudo();
    }
    definirStatusSalvo('Grupos atualizados ✓', 'pill-ok');
  } catch (err) {
    mostrarAlertaGlobal(err.message);
  }
}

els.btnAtualizarGrupos.addEventListener('click', atualizarGruposDoWhatsApp);
els.btnAtualizarGruposAba.addEventListener('click', atualizarGruposDoWhatsApp);

els.chkProprio.addEventListener('change', async () => {
  const incluir = els.chkProprio.checked;
  state.data.config.incluirProprioNumero = incluir;
  renderDestinatarios();
  try {
    await salvarComFeedback(() =>
      api('/api/destinatarios/proprio', {
        method: 'PUT',
        body: JSON.stringify({ incluir }),
      }),
    );
  } catch {
    state.data.config.incluirProprioNumero = !incluir;
    renderDestinatarios();
  }
});

els.formDestinatario.addEventListener('submit', async (e) => {
  e.preventDefault();
  els.destErro.hidden = true;
  const nome = els.inputDestNome.value.trim();
  const numeroBruto = els.inputDestNumero.value.trim();
  const digitos = numeroBruto.replace(/\D/g, '');

  if (digitos.length < 10 || digitos.length > 15) {
    els.destErro.textContent = 'Informe país + DDD + número (10 a 15 dígitos, ex.: 5581999998888).';
    els.destErro.hidden = false;
    els.inputDestNumero.focus();
    return;
  }

  try {
    await salvarComFeedback(() =>
      api('/api/destinatarios', {
        method: 'POST',
        body: JSON.stringify({ nome, numero: digitos }),
      }),
    );
    els.inputDestNome.value = '';
    els.inputDestNumero.value = '';
    await carregarEstado();
  } catch (err) {
    els.destErro.textContent = err.message;
    els.destErro.hidden = false;
  }
});

els.buscaGrupos.addEventListener('input', () => {
  state.filtroGrupo = els.buscaGrupos.value;
  renderGrupos();
});

els.btnMarcarVisiveis.addEventListener('click', async () => {
  const todos = obterTodosGruposParaExibir();
  const termo = state.filtroGrupo.trim().toLowerCase();
  const visiveis = termo
    ? todos.filter((g) => g.nome.toLowerCase().includes(termo) || g.id.toLowerCase().includes(termo))
    : todos;

  const conjunto = new Set(state.data.config.gruposSelecionados || []);
  for (const g of visiveis) conjunto.add(g.id);
  const ids = [...conjunto];
  state.data.config.gruposSelecionados = ids;
  renderGrupos();
  await salvarComFeedback(() =>
    api('/api/grupos/selecionados', { method: 'PUT', body: JSON.stringify({ ids }) }),
  );
});

els.btnDesmarcarGrupos.addEventListener('click', async () => {
  state.data.config.gruposSelecionados = [];
  renderGrupos();
  await salvarComFeedback(() =>
    api('/api/grupos/selecionados', { method: 'PUT', body: JSON.stringify({ ids: [] }) }),
  );
});

for (const campo of [
  els.selectProvedor,
  els.inputGeminiKey,
  els.inputGeminiModel,
  els.inputClaudeKey,
  els.inputClaudeModel,
  els.inputFuso,
  els.inputAlerta,
]) {
  campo.addEventListener('input', () => {
    state.configIaDirty = true;
    els.configIaFeedback.hidden = true;
  });
}

for (const btn of document.querySelectorAll('.toggle-secret')) {
  btn.addEventListener('click', () => {
    const alvo = document.getElementById(btn.dataset.target);
    if (!alvo) return;
    const revelar = alvo.type === 'password';
    alvo.type = revelar ? 'text' : 'password';
    btn.textContent = revelar ? 'Ocultar' : 'Mostrar';
    btn.setAttribute('aria-pressed', revelar ? 'true' : 'false');
  });
}

function mostrarFeedbackConfigIa(texto, erro = false) {
  els.configIaFeedback.textContent = texto;
  els.configIaFeedback.className = `form-feedback ${erro ? 'form-feedback-err' : 'form-feedback-ok'}`;
  els.configIaFeedback.hidden = false;
}

async function enviarConfigIa(extras = {}) {
  const payload = {
    provedor: els.selectProvedor.value,
    geminiApiKey: els.inputGeminiKey.value.trim(),
    geminiModel: els.inputGeminiModel.value.trim(),
    claudeApiKey: els.inputClaudeKey.value.trim(),
    claudeModel: els.inputClaudeModel.value.trim(),
    fusoHorario: els.inputFuso.value.trim(),
    numeroAlerta: els.inputAlerta.value.trim(),
    ...extras,
  };

  const res = await salvarComFeedback(() =>
    api('/api/config/ia', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  );

  if (state.data) {
    state.data.configEnv = res.configEnv;
    state.data.ia = res.ia;
  }
  state.configIaDirty = false;
  els.inputGeminiKey.value = '';
  els.inputClaudeKey.value = '';
  renderAuth();
  renderConfigIa(true);
}

els.formConfigIa.addEventListener('submit', async (e) => {
  e.preventDefault();
  els.configIaFeedback.hidden = true;
  try {
    await enviarConfigIa();
    mostrarFeedbackConfigIa('Configurações salvas no .env ✓');
  } catch (err) {
    mostrarFeedbackConfigIa(err.message, true);
  }
});

els.btnLimparGemini.addEventListener('click', async () => {
  els.configIaFeedback.hidden = true;
  try {
    await enviarConfigIa({ geminiApiKey: '', limparChaveGemini: true });
    mostrarFeedbackConfigIa('Chave do Gemini removida ✓');
  } catch (err) {
    mostrarFeedbackConfigIa(err.message, true);
  }
});

els.btnLimparClaude.addEventListener('click', async () => {
  els.configIaFeedback.hidden = true;
  try {
    await enviarConfigIa({ claudeApiKey: '', limparChaveClaude: true });
    mostrarFeedbackConfigIa('Chave do Claude removida ✓');
  } catch (err) {
    mostrarFeedbackConfigIa(err.message, true);
  }
});

els.btnTestar.addEventListener('click', async () => {
  mostrarAlertaGlobal('');
  try {
    await api('/api/executar', { method: 'POST', body: JSON.stringify({ modo: 'teste' }) });
  } catch (err) {
    mostrarAlertaGlobal(err.message);
  }
});

els.btnEnviarAgora.addEventListener('click', () => {
  const qtdGrupos = (state.data?.config?.gruposSelecionados || []).length;
  const qtdDest = contarDestinatariosAtivos();
  els.dialogEnviarTexto.textContent =
    `Serão processados ${qtdGrupos} grupo(s) e enviados os resumos para ${qtdDest} destinatário(s) marcado(s).`;
  els.dialogEnviar.showModal();
});

els.dialogEnviar.addEventListener('close', async () => {
  const escolha = els.dialogEnviar.returnValue;
  els.dialogEnviar.returnValue = '';
  if (escolha !== 'confirmar') return;
  mostrarAlertaGlobal('');
  try {
    await api('/api/executar', { method: 'POST', body: JSON.stringify({ modo: 'enviar' }) });
  } catch (err) {
    mostrarAlertaGlobal(err.message);
  }
});

els.btnLimparLog.addEventListener('click', () => {
  if (state.data) state.data.logExecucao.linhas = [];
  els.logTerminal.textContent = 'Log limpo.';
});

els.btnEncerrar.addEventListener('click', async () => {
  els.btnEncerrar.disabled = true;
  try {
    await api('/api/servidor/encerrar', { method: 'POST', body: '{}' });
    document.body.innerHTML =
      '<main class="container"><div class="card"><h2>Painel encerrado</h2><p class="hint">O servidor local foi fechado. Você já pode fechar esta aba. O agendamento diário das 20h segue ativo normalmente.</p></div></main>';
  } catch (err) {
    els.btnEncerrar.disabled = false;
    mostrarAlertaGlobal(err.message);
  }
});

// ---------- Tempo real (SSE) ----------
function conectarSSE() {
  const es = new EventSource('/api/eventos');
  es.addEventListener('estado', (ev) => {
    state.data = JSON.parse(ev.data);
    renderTudo();
  });
  es.addEventListener('auth', (ev) => {
    if (!state.data) return;
    const auth = JSON.parse(ev.data);
    state.data.operacaoAtiva = auth.operacaoAtiva;
    state.data.statusAuth = auth.statusAuth;
    state.data.erroAuth = auth.erroAuth;
    state.data.qrDataUrl = auth.qrDataUrl;
    renderAuth();
    renderExecucao();
  });
  es.addEventListener('execucao', (ev) => {
    if (!state.data) return;
    const msg = JSON.parse(ev.data);
    if (msg.tipo === 'inicio') {
      state.data.logExecucao.rodando = true;
      state.data.logExecucao.modo = msg.modo;
      state.data.logExecucao.codigoSaida = null;
      state.data.logExecucao.linhas = [];
      renderExecucao();
    } else if (msg.tipo === 'linha') {
      appendLogLinha({ ts: msg.ts, stream: msg.stream, texto: msg.texto });
    } else if (msg.tipo === 'fim') {
      state.data.logExecucao.rodando = false;
      state.data.logExecucao.codigoSaida = msg.codigoSaida;
      renderExecucao();
    }
  });
}

// ---------- Abas ----------
const tablist = document.querySelector('[role="tablist"]');
const tabs = [...tablist.querySelectorAll('[role="tab"]')];
const panels = [...document.querySelectorAll('[role="tabpanel"]')];

function ativarAba(tabId, { focar = false, salvar = true } = {}) {
  const selecionada = tabs.find((t) => t.id === tabId) || tabs[0];
  if (!selecionada) return;

  for (const tab of tabs) {
    const ativa = tab === selecionada;
    tab.setAttribute('aria-selected', String(ativa));
    tab.tabIndex = ativa ? 0 : -1;
  }

  for (const panel of panels) {
    const ativo = panel.getAttribute('aria-labelledby') === selecionada.id;
    panel.hidden = !ativo;
  }

  selecionada.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  if (focar) selecionada.focus();

  if (salvar) {
    try {
      sessionStorage.setItem('painel-aba-ativa', selecionada.id);
    } catch {
      // ignora restrições de storage
    }
  }
}

for (const tab of tabs) {
  tab.addEventListener('click', () => ativarAba(tab.id));
}

tablist.addEventListener('keydown', (e) => {
  const atual = tabs.indexOf(document.activeElement);
  if (atual === -1) return;

  let proximo = -1;
  if (e.key === 'ArrowRight') proximo = (atual + 1) % tabs.length;
  else if (e.key === 'ArrowLeft') proximo = (atual - 1 + tabs.length) % tabs.length;
  else if (e.key === 'Home') proximo = 0;
  else if (e.key === 'End') proximo = tabs.length - 1;
  else return;

  e.preventDefault();
  ativarAba(tabs[proximo].id, { focar: true });
});

let abaSalva = null;
try {
  const salva = sessionStorage.getItem('painel-aba-ativa');
  if (salva && tabs.some((t) => t.id === salva)) {
    abaSalva = salva;
    ativarAba(salva, { salvar: false });
  }
} catch {
  // ignora
}

for (const btn of [els.btnTutorialGemini, els.btnGuiaTutorialGemini]) {
  btn?.addEventListener('click', () => {
    els.dialogTutorialGemini.showModal();
  });
}

els.dialogTutorialGemini.addEventListener('close', () => {
  const escolha = els.dialogTutorialGemini.returnValue;
  els.dialogTutorialGemini.returnValue = '';
  if (escolha === 'colar') {
    ativarAba('tab-config-ia');
    els.inputGeminiKey.focus();
  }
});

els.btnIrPendencia.addEventListener('click', () => {
  const pendente = state.data?.prontidao?.passos?.find((p) => !p.concluido);
  if (!pendente) return;
  ativarAba(pendente.aba);
  if (pendente.id === 'ia') {
    els.inputGeminiKey.focus();
  }
});

if (!('closedBy' in HTMLDialogElement.prototype)) {
  const foraDoDialog = (e, dialog) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
    let pressionouFora = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressionouFora = foraDoDialog(e, dialog);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressionouFora && foraDoDialog(e, dialog)) dialog.close();
    });
  }
}

await carregarEstado();
if (!abaSalva && state.data?.prontidao && !state.data.prontidao.pronto) {
  const primeiroPendente = state.data.prontidao.passos.find((p) => !p.concluido);
  if (primeiroPendente) ativarAba(primeiroPendente.aba, { salvar: false });
}
conectarSSE();
