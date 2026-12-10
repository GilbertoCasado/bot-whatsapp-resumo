# Resumo diário de grupos do WhatsApp

Bot que lê um ou mais grupos do WhatsApp e, todo dia às **20h**, envia para uma lista de números um resumo de cada grupo só com o que importa: avisos, tarefas, datas, eventos e recados. Cada grupo chega numa mensagem separada, com o título *Resumo do grupo <nome>*.

O bot não fica ligado o dia todo. Ele roda uma vez por dia, faz o trabalho e encerra.

## Como funciona

1. Conecta ao WhatsApp como um **aparelho conectado** (igual ao WhatsApp Web) de um número secundário que participa do grupo.
2. Recebe as mensagens que chegaram desde a última conexão.
3. Para cada grupo selecionado, junta as mensagens desde o último resumo daquele grupo.
4. Pede o resumo de cada grupo a uma IA: **Claude** (Anthropic) ou **Gemini** (Google), conforme a chave preenchida no `.env`.
5. Envia os resumos para cada destinatário ativo e encerra.

As mensagens ficam salvas em disco antes de irem para a IA. Se algo falhar num dia, elas entram no resumo do dia seguinte, e o bot manda um alerta `⚠️` no WhatsApp. A falha de um grupo não impede o resumo dos outros.

## Requisitos

- Linux com Node.js 20 ou superior
- Um número de WhatsApp **secundário** para o bot, já adicionado aos grupos
- Chave de API do [Claude](https://platform.claude.com/) **ou** do [Gemini](https://aistudio.google.com/)

## Instalação

```bash
cd ~/Desenvolvimento/pessoal/Bot-Whatsapp
npm install
```

*(O arquivo `.env` é opcional na instalação: se ele ainda não existir, o painel web cria e mantém o `.env` automaticamente com permissão `0600` a partir das configurações salvas.)*

## Painel gráfico (`npm run painel`)

O projeto inclui uma interface web local sob demanda para configurar tudo sem editar arquivos manualmente:

```bash
npm run painel
```

Você também pode abrir pelo atalho **"Resumo WhatsApp (Painel)"** no menu de aplicativos do sistema.

No painel (`http://127.0.0.1:3333`), organizado em abas, você conta com:
- **Guia inicial passo a passo:** exibe automaticamente o progresso das 4 etapas obrigatórias (Conexão, Grupos, Destinatários e Chave da IA) e leva você direto para o que falta configurar.
- **Conectar o WhatsApp via QR Code** no próprio navegador (limpa sessões expiradas automaticamente ao reconectar/trocar aparelho).
- **Listar e selecionar grupos** por checkbox (com busca rápida e atualização sob demanda).
- **Gerenciar destinatários** por checkbox: o próprio número autenticado entra marcado por padrão no topo da lista (podendo ser desmarcado quando quiser), e você pode adicionar/marcar/remover outros números.
- **Configurar IA e parâmetros gerais + tutorial do Gemini:** escolher o provedor (`Automático`, `Gemini` ou `Claude`), cadastrar/remover chaves de API (`GEMINI_API_KEY`, `ANTHROPIC_API_KEY`), abrir o tutorial passo a passo de como gerar uma chave gratuita no Google AI Studio pelo botão **"?"**, definir modelos, fuso horário (`FUSO_HORARIO`) e número de alerta (`NUMERO_ALERTA`) — salvo no `.env` com permissão `0600` e exibição mascarada das chaves na tela.
- **Testar ou disparar manualmente** com visualização dos logs em tempo real.

Todas as seleções de grupos e destinatários são salvas automaticamente em `dados/config.json` (com prioridade sobre `GRUPOS` e `DESTINATARIOS` do `.env`) e sincronizadas no `.env`. Caso o `.env` ainda não exista localmente, qualquer comando (`npm run painel`, `npm run parear`, `npm run resumo` ou `npm run teste`) cria o `.env` automaticamente (permissão `0600`) e guia o usuário pelos passos pendentes. Na primeira abertura com um `.env` pré-existente, o painel importa os valores já configurados nele.

## Configuração (`.env`)

| Variável | Para que serve |
|---|---|
| `ANTHROPIC_API_KEY` | Chave do Claude |
| `GEMINI_API_KEY` | Chave do Gemini |
| `PROVEDOR_IA` | Opcional: `claude` ou `gemini`. Sem ela, o bot usa a chave preenchida (se houver as duas, usa o Claude) |
| `CLAUDE_MODEL` / `GEMINI_MODEL` | Modelo de cada IA (padrão: `claude-opus-5-5` / `gemini-3.5-flash`) |
| `GRUPOS` | Grupos padrão caso ainda não exista `dados/config.json`, separados por `;` (nome ou ID `@g.us`) |
| `DESTINATARIOS` | Números padrão caso ainda não exista `dados/config.json`, separados por vírgula |
| `NUMERO_ALERTA` | Número que recebe os alertas de falha (se vazio, usa o número autenticado ou o primeiro destinatário) |
| `FUSO_HORARIO` | Fuso usado nos horários das mensagens (padrão: `America/Recife`) |
| `PAINEL_PORT` | Opcional: porta local do painel web (padrão: `3333`) |

## Uso via terminal

| Comando | O que faz |
|---|---|
| `npm run painel` | Abre o painel gráfico local em `http://127.0.0.1:3333` |
| `npm run parear` | Mostra o QR Code no terminal para conectar o número do bot e lista os grupos |
| `npm run teste` | Gera o resumo e só mostra no terminal, **sem enviar** |
| `npm run resumo` | Gera e **envia** o resumo (é o que o agendamento roda) |

## Agendamento (todo dia às 20h)

O bot é disparado por um timer do systemd do usuário:

- `~/.config/systemd/user/whatsapp-resumo.service`: roda o `resumo.js` nesta pasta.
- `~/.config/systemd/user/whatsapp-resumo.timer`: dispara às 20:00 (America/Recife). Se a máquina estiver desligada nesse horário, roda assim que ela ligar.

```bash
systemctl --user list-timers whatsapp-resumo.timer   # próxima execução
systemctl --user start whatsapp-resumo.service        # roda agora
journalctl --user -u whatsapp-resumo -n 30            # logs
```

Para o bot rodar mesmo sem você logado no computador (só precisa fazer uma vez):

```bash
sudo loginctl enable-linger $USER
```

> O serviço aponta para o Node do nvm (`~/.nvm/versions/node/v22.14.0/bin/node`). Se trocar a versão do Node, atualize o `ExecStart` do `.service` e rode `systemctl --user daemon-reload`.

## Estrutura

```
Bot-Whatsapp/
├── painel.js        # servidor HTTP + SSE do painel web local
├── config.js        # leitura/migração de dados/config.json e deduplicação de números
├── resumo.js        # execução diária: coleta, resume e envia
├── parear.js        # pareamento por QR Code via terminal e lista de grupos
├── whatsapp.js      # conexão com o WhatsApp (reconexão, QR, limpeza de sessão, filtro de logs)
├── public/          # interface gráfica web (HTML, CSS, JS e ícone SVG)
├── .env             # configuração e chaves de IA (secreto, fora do git)
├── .env.example     # modelo do .env
├── auth_info/       # sessão do WhatsApp (secreta, fora do git)
├── dados/           # config.json, mensagens coletadas, estado e IDs dos grupos (fora do git)
└── guia_de_implementa_o_whatsapp_daily_summary_bot.md   # guia detalhado
```

## Problemas comuns

| Sintoma | O que fazer |
|---|---|
| Log com `LOGOUT` ou `SEM_SESSAO` | A sessão expirou ou o aparelho foi desconectado no celular. Abra `npm run painel` e clique em **Conectar WhatsApp (QR Code)** (ou rode `npm run parear`) |
| Alerta `Nenhum grupo se chama ...` | O nome em `GRUPOS` não bate com nenhum grupo e o bot ainda não tinha o ID dele. Atualize os grupos no painel |
| `Nada para resumir hoje` | Não houve mensagem naquele grupo desde o último resumo (nenhuma mensagem é enviada para ele) |
| O resumo parou de chegar e não veio alerta | Veja os logs com `journalctl`. Sem sessão, o bot não consegue avisar pelo WhatsApp |
| A conexão falha sem motivo aparente | O WhatsApp pode ter mudado o protocolo. Rode `npm update baileys` |

O WhatsApp desconecta os aparelhos conectados se o celular do bot ficar **14 dias** sem acessar a internet. Mantenha-o ligado.

## Segurança e privacidade

- A pasta `auth_info/` dá **acesso total** à conta do WhatsApp do bot. Não compartilhe nem versione.
- As mensagens dos grupos ficam em `dados/mensagens.json` por até 7 dias e são enviadas à IA escolhida. No plano gratuito do Gemini, o Google pode usar esse conteúdo para melhorar os produtos dele. A API do Claude não usa os dados para treinar modelos por padrão.
- O Baileys **não é oficial**, e automação viola os termos do WhatsApp. Por isso o bot usa um número secundário.
- O resumo é gerado por IA e pode errar ou omitir algo. Para assuntos importantes, confira a mensagem original no grupo.

Detalhes de implementação e decisões de projeto estão no [guia](guia_de_implementa_o_whatsapp_daily_summary_bot.md).
