# Bot-Whatsapp — Contexto do Projeto

Bot em Node.js (ES Modules) que conecta ao WhatsApp via Baileys, coleta mensagens de grupos configurados, gera resumos diários com Claude ou Gemini e envia aos destinatários configurados.

## Estrutura de Arquivos

- `resumo.js` — Script principal executado diariamente pelo systemd (ou via `npm run resumo` / `npm run teste`). Garante a criação do `.env` via `garantirEnv()` se ausente, verifica prontidão via `avaliarProntidao()` orientando pelo CLI caso falte alguma etapa, sincroniza mensagens, resume cada grupo com IA e envia aos destinatários ativos.
- `painel.js` — Servidor HTTP + SSE local (`127.0.0.1:3333`, configurável por `PAINEL_PORT`) iniciado sob demanda via `npm run painel` ou pelo atalho `~/.local/share/applications/whatsapp-resumo-painel.desktop`. Garante `.env` na inicialização e a cada estado (`garantirEnv()`), serve a interface em abas em `public/`, expõe status de prontidão (`avaliarProntidao()`), gerencia pareamento por QR Code, atualização da lista de grupos, seleção por checkboxes, edição segura de configurações de IA/gerais no `.env` (`PUT /api/config/ia`) e execuções manuais com logs em tempo real.
- `config.js` — Camada compartilhada de configuração (`dados/config.json`, migração automática a partir do `.env`, `garantirEnv()` para criação automática do `.env` em `0600` quando ausente, sincronização atômica do `.env`, `obterResumoIA()`, `avaliarProntidao()`, leitura da conta autenticada em `auth_info/creds.json`, leitura mascarada de chaves, formatação e deduplicação de números BR de 12/13 dígitos).
- `whatsapp.js` — Wrapper do Baileys (`conectar`, `limparSessao`, `esperar`, `log`) com filtro de logs da `libsignal`, suporte a callback `onQR`, `AbortSignal` e limpeza automática de `auth_info/` em `LOGOUT` durante pareamento.
- `parear.js` — Utilitário CLI de pareamento via terminal (`npm run parear`), que também garante o `.env` e sincroniza os grupos disponíveis.
- `public/` — Frontend estático em 5 abas (`index.html`, `styles.css`, `app.js`, `icon.svg`) sem dependências externas de CDN, incluindo guia de configuração inicial e modal tutorial passo a passo para gerar a chave do Gemini.
- `dados/` *(fora do git)*:
  - `config.json` — Grupos disponíveis em cache, grupos selecionados, `incluirProprioNumero` e destinatários adicionais (`numero`, `nome`, `ativo`), salvo com permissão `0600`.
  - `estado.json` — Timestamp da última mensagem resumida por grupo.
  - `mensagens.json` — Cache temporário de mensagens coletadas (retenção de 7 dias após resumo).
  - `grupos.json` — Mapeamento legado de nome de grupo para ID `@g.us`.
- `auth_info/` *(fora do git)* — Credenciais e chaves da sessão do WhatsApp.
- `.env` *(fora do git)* — Chaves de API (`ANTHROPIC_API_KEY`, `GEMINI_API_KEY`), modelo/provedor de IA, `FUSO_HORARIO`, `NUMERO_ALERTA` e fallback legado de `GRUPOS`/`DESTINATARIOS`.

## Convenções e Arquitetura

- **Agendamento**: Disparo diário às 20:00 (`America/Recife`) via `~/.config/systemd/user/whatsapp-resumo.timer` e `whatsapp-resumo.service` apontando para `/home/gilbertocasado/.nvm/versions/node/v22.14.0/bin/node resumo.js`.
- **Sessão única**: O painel web abre a conexão WhatsApp apenas durante pareamento ou atualização de grupos, fechando o socket imediatamente em seguida para nunca conflitar com o job diário.
- **Prioridade e sincronização de configuração**: Se `dados/config.json` existir, `resumo.js` usa os grupos e destinatários dele (incluindo o número autenticado por padrão quando `incluirProprioNumero !== false`); caso contrário, faz fallback para o `.env`. Sempre que alterações são salvas pelo painel (grupos, destinatários, pareamento ou IA/gerais), o painel também sincroniza `GRUPOS`/`DESTINATARIOS` no `.env` e cria o `.env` do zero (permissão `0600`) se ainda não existir.
- **Segurança**: Painel ligado apenas em `127.0.0.1` com validação de `Host`/`Origin` em requisições mutantes, renderização segura no DOM (`textContent`), escrita atômica em `.env` com permissão `0600` e mascaramento de chaves de API nas respostas HTTP/SSE.
