# Resumo diário de grupos do WhatsApp

Bot que lê um ou mais grupos do WhatsApp e, todo dia às **20h**, envia para os destinatários escolhidos um resumo objetivo de cada grupo só com o que importa: avisos, tarefas, datas, eventos e recados. Cada grupo chega em uma mensagem separada com o título *Resumo do grupo <nome>*.

O bot não precisa ficar aberto o dia todo: ele conecta uma vez por dia, coleta as mensagens novas, gera os resumos com IA (**Gemini** ou **Claude**), envia e encerra. Toda a configuração é feita por um **painel web local em abas** (`npm run painel`).

## Como funciona

1. Conecta ao WhatsApp como um **aparelho conectado** (igual ao WhatsApp Web) de uma conta que participa dos grupos desejados.
2. Recebe as mensagens que chegaram desde a última conexão.
3. Para cada grupo marcado, junta as mensagens desde o último resumo daquele grupo.
4. Pede o resumo de cada grupo a uma IA: **Gemini** (Google) ou **Claude** (Anthropic), conforme configurado no painel / `.env`.
5. Envia os resumos para os destinatários ativos (por padrão, o próprio número autenticado + contatos extras marcados) e encerra.

As mensagens ficam salvas temporariamente em `dados/mensagens.json` antes de irem para a IA. Se algo falhar em um dia, elas entram no resumo do dia seguinte e o bot envia um alerta `⚠️` no WhatsApp. A falha de um grupo não impede o resumo dos outros.

## Requisitos

- **Node.js 20 ou superior** e **Git**
- Uma conta de WhatsApp (de preferência um **número secundário**) já adicionada aos grupos que serão resumidos
- Uma chave de API do **[Google Gemini](https://aistudio.google.com/apikey)** (tem cota gratuita) **ou** da **[Anthropic (Claude)](https://platform.claude.com/)**
- Para agendamento automático às 20h em background: **Linux com `systemd`** (ex.: Ubuntu, Debian, Fedora, Arch)

---

## Tutorial de instalação (passo a passo)

### Passo 1 — Instalar o Node.js 20+

Verifique se o Node.js já está instalado:

```bash
node -v
```

Se não estiver instalado ou a versão for menor que `v20`, instale via [nvm](https://github.com/nvm-sh/nvm) (recomendado no Linux):

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
source ~/.bashrc
nvm install 22
nvm use 22
```

*(Ou baixe o instalador oficial em [nodejs.org](https://nodejs.org/).)*

### Passo 2 — Baixar o projeto e instalar as dependências

```bash
git clone https://github.com/GilbertoCasado/bot-whatsapp-resumo.git
cd bot-whatsapp-resumo
npm install
```

> Você **não** precisa criar o `.env` manualmente. Se o arquivo `.env` ainda não existir, o próprio painel cria e mantém o `.env` automaticamente (com permissão restrita `0600`) assim que for aberto ou salvo.

### Passo 3 — Abrir o painel gráfico

Na pasta do projeto, execute:

```bash
npm run painel
```

O servidor local sobe em `http://127.0.0.1:3333` e abre o navegador automaticamente. No primeiro acesso, um **guia inicial passo a passo** aparece no topo mostrando as 4 etapas pendentes e levando direto para cada aba.

### Passo 4 — Conectar o WhatsApp (aba **Conexão**)

1. Na aba **Conexão**, clique em **Conectar WhatsApp (QR Code)**.
2. No celular da conta do bot, abra **WhatsApp > Aparelhos conectados > Conectar um aparelho** e escaneie o QR Code exibido na tela.
3. Aguarde alguns segundos: o painel sincroniza a conta, importa a lista de todos os grupos disponíveis e fecha a conexão em seguida para não disputar sessão com o disparo diário.

*(Se precisar atualizar a lista depois de entrar em um grupo novo, basta clicar em **Atualizar grupos do WhatsApp**.)*

### Passo 5 — Escolher grupos e destinatários (abas **Grupos** e **Destinatários**)

1. Na aba **Grupos**, use a busca para localizar os grupos desejados e marque os checkboxes (o salvamento é automático a cada clique).
2. Na aba **Destinatários**:
   - O **próprio número autenticado** já aparece marcado no topo por padrão (você pode desmarcar quando quiser).
   - Se quiser enviar também para outras pessoas, preencha **Nome / apelido (opcional)** e **Número** no formato `DDI + DDD + número` (ex.: `5581999998888`) e clique em **Adicionar destinatário**. Cada contato tem seu próprio checkbox.

### Passo 6 — Gerar e configurar a chave da IA (aba **IA e Configurações**)

Você pode usar **Gemini** (gratuito no Google AI Studio) ou **Claude**. O próprio painel traz o botão **`? Como gerar chave gratuita do Gemini`**, que abre o passo a passo dentro da tela.

**Para gerar uma chave do Gemini:**

1. Acesse [aistudio.google.com/apikey](https://aistudio.google.com/apikey).
2. Entre com sua **conta Google** e aceite os termos de uso (se for o primeiro acesso).
3. Clique em **Create API key** (ou **Criar chave de API**).
4. Selecione **Create API key in new project** (ou escolha um projeto existente).
5. Copie a chave gerada.
6. No painel, cole a chave em **Chave da API (`GEMINI_API_KEY`)**, mantenha o modelo padrão (`gemini-3.5-flash`) — ou escolha outro —, ajuste o fuso horário / número de alerta se desejar e clique em **Salvar configurações**.

*(Se preferir usar o Claude, gere uma chave em [platform.claude.com](https://platform.claude.com/) e preencha o bloco **Claude (Anthropic)**.)*

### Passo 7 — Testar antes de agendar (aba **Execução e Logs**)

1. Abra a aba **Execução e Logs**.
2. Clique em **Testar (sem enviar)**: o bot conecta, busca as mensagens novas e mostra o resumo gerado nos logs em tempo real, sem enviar nada pelo WhatsApp.
3. Se quiser fazer um disparo real na hora, clique em **Enviar resumo agora** e confirme no diálogo.
4. Quando terminar de configurar, clique em **Encerrar painel** no topo (ou pressione `Ctrl+C` no terminal).

### Passo 8 — Agendar disparo diário às 20h no Linux (`systemd`)

Dentro da pasta do projeto (`cd bot-whatsapp-resumo`), execute os comandos abaixo para criar o serviço e o timer do usuário (eles capturam automaticamente o caminho da pasta atual e do seu `node`):

```bash
mkdir -p ~/.config/systemd/user

cat > ~/.config/systemd/user/whatsapp-resumo.service <<EOF
[Unit]
Description=Resumo diário do grupo de WhatsApp
Wants=network-online.target
After=network-online.target

[Service]
Type=oneshot
WorkingDirectory=$(pwd)
ExecStart=$(which node) resumo.js
TimeoutStartSec=15min
EOF

cat > ~/.config/systemd/user/whatsapp-resumo.timer <<EOF
[Unit]
Description=Dispara o resumo do WhatsApp todo dia às 20h

[Timer]
OnCalendar=*-*-* 20:00:00 America/Recife
Persistent=true

[Install]
WantedBy=timers.target
EOF

systemctl --user daemon-reload
systemctl --user enable --now whatsapp-resumo.timer
```

*(Ajuste `America/Recife` em `OnCalendar` se o seu fuso horário for outro, ex.: `America/Sao_Paulo`.)*

Para o bot rodar às 20h mesmo sem você estar com sessão gráfica aberta (só precisa fazer uma vez):

```bash
sudo loginctl enable-linger $USER
```

Comandos úteis para acompanhar o agendamento:

```bash
systemctl --user list-timers whatsapp-resumo.timer   # ver próxima execução
systemctl --user start whatsapp-resumo.service        # forçar execução agora
journalctl --user -u whatsapp-resumo -n 30            # ver logs das execuções
```

> Se você atualizar a versão do Node pelo `nvm` no futuro, rode novamente o bloco do `whatsapp-resumo.service` com o novo `$(which node)` e execute `systemctl --user daemon-reload`.

### Passo 9 (opcional) — Criar atalho no menu de aplicativos do Linux

Para abrir o painel com 1 clique pelo menu do sistema sem abrir o terminal, execute na pasta do projeto:

```bash
mkdir -p ~/.local/share/applications

cat > ~/.local/share/applications/whatsapp-resumo-painel.desktop <<EOF
[Desktop Entry]
Type=Application
Name=Resumo WhatsApp (Painel)
Comment=Gerenciar grupos, destinatários e pareamento do bot de resumo do WhatsApp
Exec=$(which node) $(pwd)/painel.js
Path=$(pwd)
Icon=$(pwd)/public/icon.svg
Terminal=false
Categories=Utility;
EOF
```

---

## Comandos via terminal

| Comando | O que faz |
|---|---|
| `npm run painel` | Abre o painel gráfico local em `http://127.0.0.1:3333` |
| `npm run parear` | Faz o pareamento por QR Code direto no terminal e lista os grupos |
| `npm run teste` | Gera o resumo e mostra só no terminal, **sem enviar** |
| `npm run resumo` | Gera e **envia** o resumo (é o que o agendamento das 20h roda) |

## Variáveis do `.env`

O painel cria e atualiza o `.env` automaticamente com permissão `0600`. Caso queira conferir ou editar manualmente (veja também [.env.example](.env.example)):

| Variável | Para que serve |
|---|---|
| `ANTHROPIC_API_KEY` | Chave do Claude |
| `GEMINI_API_KEY` | Chave do Gemini |
| `PROVEDOR_IA` | Opcional: `claude` ou `gemini`. Sem ela, o bot usa a chave preenchida (se houver as duas, usa o Claude) |
| `CLAUDE_MODEL` / `GEMINI_MODEL` | Modelo de cada IA (padrão: `claude-opus-5-5` / `gemini-3.5-flash`) |
| `GRUPOS` | Grupos padrão/fallback caso não exista `dados/config.json`, separados por `;` (nome ou ID `@g.us`) |
| `DESTINATARIOS` | Números padrão/fallback caso não exista `dados/config.json`, separados por vírgula |
| `NUMERO_ALERTA` | Número que recebe os alertas de falha (se vazio, usa o número autenticado ou o primeiro destinatário) |
| `FUSO_HORARIO` | Fuso usado nos horários das mensagens (padrão: `America/Recife`) |
| `PAINEL_PORT` | Opcional: porta local do painel web (padrão: `3333`) |

> **Prioridade de configuração:** se `dados/config.json` existir (gerenciado pelo painel), `resumo.js` usa os grupos e destinatários selecionados nele e mantém `GRUPOS` / `DESTINATARIOS` sincronizados no `.env`.

## Estrutura do projeto

```text
bot-whatsapp-resumo/
├── painel.js        # servidor HTTP + SSE do painel web local
├── config.js        # config.json, criação/sincronização do .env, prontidão e deduplicação de números
├── resumo.js        # execução diária: coleta, resume com IA e envia
├── parear.js        # pareamento por QR Code via terminal e lista de grupos
├── whatsapp.js      # conexão com o WhatsApp (reconexão, QR, limpeza de sessão, filtro de logs)
├── public/          # interface gráfica web em 5 abas (HTML, CSS, JS e ícone SVG)
├── .env             # chaves de IA e configurações gerais (criado automaticamente, fora do git)
├── .env.example     # modelo de referência do .env
├── auth_info/       # sessão do WhatsApp (secreta, fora do git)
├── dados/           # config.json, mensagens coletadas, estado e IDs dos grupos (fora do git)
└── guia_de_implementa_o_whatsapp_daily_summary_bot.md   # guia técnico detalhado
```

## Problemas comuns

| Sintoma | O que fazer |
|---|---|
| Log com `LOGOUT` ou `SEM_SESSAO` | A sessão expirou ou o aparelho foi desconectado no celular. Abra `npm run painel` e clique em **Conectar WhatsApp (QR Code)** (a sessão antiga é limpa automaticamente) |
| Alerta `Nenhum grupo se chama ...` | O nome em `GRUPOS` não bate com nenhum grupo e o bot ainda não tinha o ID dele. Atualize e marque os grupos na aba **Grupos** do painel |
| `Nada para resumir hoje` | Não houve mensagem nova naquele grupo desde o último resumo (nenhuma mensagem é enviada) |
| O resumo parou de chegar e não veio alerta | Confira os logs com `journalctl --user -u whatsapp-resumo -n 30`. Se a sessão caiu, o bot não consegue avisar pelo WhatsApp |
| A conexão falha sem motivo aparente | O WhatsApp pode ter mudado o protocolo. Rode `npm update baileys` |

O WhatsApp desconecta os aparelhos conectados se o celular da conta ficar **14 dias** sem acesso à internet. Mantenha-o ligado e conectado.

## Segurança e privacidade

- A pasta `auth_info/` dá **acesso total** à conta do WhatsApp do bot. Não compartilhe nem versione.
- O `.env` e `dados/config.json` são gravados com permissão `0600` (apenas o seu usuário lê/escreve), e o painel escuta somente em `127.0.0.1` mascarando as chaves de API nas respostas.
- As mensagens dos grupos ficam em `dados/mensagens.json` por até 7 dias após o resumo e são enviadas à IA escolhida. No plano gratuito do Gemini, o Google pode usar esse conteúdo para melhorar seus produtos. A API paga e a API do Claude não usam os dados para treinar modelos por padrão.
- O Baileys **não é oficial**, e automação viola os termos do WhatsApp. Por isso recomenda-se usar um número secundário.
- O resumo é gerado por IA e pode errar ou omitir algo. Para assuntos importantes, confira a mensagem original no grupo.

Detalhes de arquitetura e decisões de projeto estão no [guia técnico](guia_de_implementa_o_whatsapp_daily_summary_bot.md).
