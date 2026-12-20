# Plano complementar: controle remoto (outra pessoa clica no computador de quem transmite)

Complemento do [PLANO.md](PLANO.md), escrito em 2026-10-27 a pedido do Henrique. Detalha o "Pedir controle (futuro)" da [§13](PLANO.md#13-recursos-opcionais). **Prioridade baixa:** Fase 6, junto com a voz ([PLANO-VOZ-TEXTO-E-CAMERA.md](implementados/PLANO-VOZ-TEXTO-E-CAMERA.md)).

---

## 0. Decisão de 2026-11-02: clique visual primeiro

O Henrique decidiu começar por um **clique visual** (P1), sem injetar nada no computador de quem
transmite. O controle real (C1 a C3, abaixo) fica para depois, se o grupo pedir. Teclado está fora
da primeira versão do controle real.

### Como funciona

- Quem transmite **permite ou não** cliques visuais na própria transmissão. Desligado por padrão,
  com um botão na hora de entrar ao vivo e outro nos controles da live. Só aparece quando o helper
  sabe desenhar os cliques (`pingOverlay`).
- Quem assiste liga o **modo de clique** no player e toca ou clica no vídeo. Na tela de quem
  transmite aparece um **indicador circular pulsando** no ponto clicado, com o **nome** de quem
  clicou, por cerca de 2 segundos. Quem assiste vê o próprio clique na hora, no player.
- Quem assiste escolhe o **estilo do ponteiro**: cor (de uma paleta fixa) e formato.
- **Artefato aceito:** numa transmissão da tela inteira, o indicador entra no vídeo, então quem
  assiste vê o clique duas vezes (o local, na hora, e o do vídeo, um pouco depois). Não vale a
  complexidade de remover. Numa transmissão de janela, o indicador não entra no vídeo.
- **Limites:** só quem está assistindo aquela transmissão pode clicar, nunca na própria; no máximo
  cerca de 4 cliques por segundo por pessoa; cliques durante a cortina de privacidade ou a pausa são
  descartados.
- **Plataformas:** Linux com KDE Plasma (Wayland) primeiro. macOS depois (uma janela transparente
  por cima, sem permissão de Acessibilidade). GNOME e Windows depois.

### Protocolo (1.20, aditivo)

- `StreamInfo.pings: boolean` (cliques permitidos) e `StreamInfo.pingOverlay: boolean` (o helper
  sabe desenhar). O helper manda `pingOverlay` no `stream.announce`.
- `stream.setPings { streamId, enabled }` (web → sala): só na própria transmissão. Todos recebem
  `stream.updated`.
- `pointer.ping { streamId, x, y, style }` (web → sala): `x` e `y` de 0 a 1 sobre o quadro do vídeo;
  `style { color, shape }` de listas fechadas. A sala confere a permissão e o limite e repassa ao
  helper da transmissão `pointer.pinged { streamId, userId, name, x, y, style }`. Erros:
  `pings_disabled`, `rate_limited`, `forbidden`.

### Fases

| Fase | Conteúdo | Critério de saída |
|---|---|---|
| **P1a: protocolo** | Esquema, tipos TS e Go, `docs/PROTOCOL.md` | Tipos gerados e testes do protocolo passando |
| **P1b: servidor e site** | `RoomDO`, permitir/proibir, modo de clique no player, estilo do ponteiro | Um espectador clica e a sala repassa ao helper, com os testes |
| **P1c: helper KDE** | Camada transparente sobre a tela (sem receber cliques), mapeamento para a tela ou a janela transmitida, animação com nome | Henrique vê no KDE o clique de um amigo no lugar certo |
| **P2: macOS** | Janela transparente por cima no helper do Mac | Clique visível num Mac transmitindo |

---

## 1. Visão

Durante uma transmissão, quem transmite pode deixar **uma ou mais pessoas** que estão assistindo **clicar e arrastar** na tela ou janela transmitida (por exemplo, para mostrar algo, ajudar numa configuração, jogar um jogo de tabuleiro por turnos). Opcionalmente, também digitar.

O helper nativo já instalado faz a injeção dos eventos, pelos caminhos oficiais de cada sistema. Ninguém precisa instalar nada além do que já tem.

### Fora do escopo

- Controle para jogos competitivos ou de reflexo: a latência de clique (~50–150 ms) e a da imagem somam.
- Acesso remoto sem transmissão (estilo TeamViewer). O controle só existe dentro de uma transmissão ao vivo.
- Transferência de arquivos, área de transferência compartilhada (talvez depois, ver [seção 9](#9-perguntas-em-aberto)).

---

## 2. Como funciona por sistema

| Sistema | Caminho | Observação |
|---|---|---|
| **Linux (Wayland)** | Portal **RemoteDesktop** do `xdg-desktop-portal` (com libei/EIS), que o KDE e o GNOME suportam | É o caminho oficial. O sistema mostra um diálogo de permissão, como o da captura. A sessão de RemoteDesktop pode incluir a captura (ScreenCast), e então um diálogo só cobre as duas coisas |
| **Linux (X11)** | XTest | Sem diálogo do sistema, então o consentimento do Openlive é o único |
| **macOS** | `CGEvent` com a permissão de **Acessibilidade** | O usuário autoriza o helper em Ajustes do Sistema uma vez (Fase 4 do PLANO) |
| **Windows** | `SendInput` | Por último, como todo o Windows (ADR 0032) |

A primeira versão é **só Linux Wayland (KDE e GNOME)**, que é onde o helper está pronto.

---

## 3. Segurança (o centro deste plano)

Controle remoto é a função mais perigosa do produto. As regras:

### Consentimento

- **Pedido explícito:** quem assiste clica em "Pedir controle". Quem transmite vê o pedido na bandeja do helper **e** no site, com o nome e o avatar da pessoa.
- **Aceite explícito, por pessoa e por sessão:** aceitar vale para aquela pessoa, naquela transmissão, e acaba quando a transmissão termina. Opcional: validade curta ("por 10 minutos").
- **Nada é aceito sozinho.** Não existe "sempre permitir esta pessoa" na primeira versão.
- **Diálogo do sistema** (RemoteDesktop) na primeira vez de cada transmissão, além do aceite do Openlive.

### Limites

- **Só mouse por padrão.** Teclado é uma permissão separada, pedida e aceita à parte, com aviso.
- **Mais de uma pessoa ao mesmo tempo** é uma opção explícita de quem transmite. Por padrão, uma de cada vez.
- **Só dentro da área transmitida:** se a fonte é uma janela, os cliques são mapeados para dentro dela e descartados fora. Se é a tela inteira, a tela inteira.
- **Sem atalhos de sistema** pelo teclado remoto (Ctrl+Alt+Del, Super, Alt+F4, Alt+Tab etc. são bloqueados no helper).
- **Limite de eventos por segundo** por pessoa, no Worker e no helper.
- Quem pode pedir: só quem está assistindo e tem permissão na sala. Guests não podem pedir por padrão (configurável por sala, entra no `can()` e na matriz de testes).

### Visibilidade e corte

- **Indicador sempre visível** no computador de quem transmite: ícone da bandeja muda, uma faixa ou notificação "Fulano está controlando", e o cursor remoto aparece com o nome da pessoa na própria transmissão, para todos verem.
- **Atalho de pânico:** um atalho global (já temos o sistema de atalhos, PR #40) corta o controle de todos na hora. O mesmo pela bandeja e pelo site.
- **Cortina de privacidade ou pausa cortam o controle** automaticamente.
- Tudo no `audit_log`: pedido, aceite, recusa, início, fim e corte, por pessoa.

---

## 4. Arquitetura

- **Eventos:** quem assiste captura no player (só sobre o vídeo) os eventos de mouse (mover, clicar, rolar, arrastar) e, se permitido, de teclado. As coordenadas vão normalizadas (0–1) em relação ao vídeo.
- **Caminho:** pelo WebSocket da sala até o `RoomDO`, que confere a permissão de cada evento e repassa ao helper pelo `UserHubDO` (o mesmo caminho dos comandos do site, PR #34). Latência esperada de ~50–100 ms dentro do Brasil. Alternativa a medir: DataChannel do Realtime SFU, se a latência pelo WebSocket não for boa.
- **Movimento do mouse** é agregado (no máximo ~60 eventos por segundo) e os cliques nunca se perdem (sequência numerada, com confirmação).
- **Helper:** recebe, valida (área, limites, teclas bloqueadas), converte as coordenadas para a tela ou janela real e injeta pelo portal RemoteDesktop.
- **Protocolo** (aditivo, versão 1.x, primeiro no `docs/PROTOCOL.md`): `control.request`, `control.requested`, `control.grant { userId, keyboard, until? }`, `control.revoke`, `control.ended`, `control.input { seq, kind, x, y, button?, key? }`, `control.state`. Erros: `control_not_allowed`, `control_not_granted`, `control_limit_reached`. Os nomes `control.*` já estão reservados no protocolo.

---

## 5. Interface

- **Quem assiste:** botão "Pedir controle" no player (só quando a sala permite). Depois do aceite, o cursor vira o de controle sobre o vídeo, com uma faixa "Você está controlando" e "Parar".
- **Quem transmite:** pedido na bandeja (notificação com Aceitar e Recusar) e no site, a lista de quem controla, a opção de teclado, "Cortar todos" e o atalho de pânico.
- **Todos na sala:** o cursor remoto com o nome aparece na transmissão.
- Tudo com o design system hfps, nos dois idiomas, com passos no tutorial.

---

## 6. Limites e riscos

| Risco | Mitigação |
|---|---|
| Alguém fazendo algo destrutivo | Aceite explícito por pessoa e sessão, só mouse por padrão, atalho de pânico, indicador visível, auditoria |
| Sequestro da sessão (alguém se passando por quem foi aceito) | Eventos autenticados pela sessão da pessoa, conferidos no `RoomDO` a cada evento, nunca aceitos pelo helper sem passar pelo Worker |
| Atalhos de sistema pelo teclado | Bloqueados no helper, teclado desligado por padrão |
| Latência ruim para arrastar | Agregação do movimento, medir WebSocket vs DataChannel |
| Clique fora da janela transmitida | Mapeamento e descarte no helper |
| Diferenças de compositor | Portal RemoteDesktop no KDE e no GNOME. Outros (Hyprland, Sway) conforme o suporte, e o `doctor` diz se há suporte |

---

## 7. Fases

| Fase | Conteúdo | Critério de saída |
|---|---|---|
| **C1: mouse no Linux** | Protocolo, permissões no `can()`, pedido e aceite (bandeja e site), mouse pelo portal RemoteDesktop, indicador, atalho de pânico, auditoria | Um amigo clica e arrasta numa janela transmitida do KDE, e o Henrique corta pelo atalho |
| **C2: teclado e várias pessoas** | Permissão de teclado, teclas bloqueadas, várias pessoas ao mesmo tempo, cursor remoto com nome | Duas pessoas controlando, uma só com mouse e outra com teclado |
| **C3: macOS (e Windows por último)** | Acessibilidade no macOS, `SendInput` no Windows | Controle a partir de um Mac transmitindo |

Esforço estimado: duas rodadas para a C1 e C2 (backend com protocolo e permissões, helper com o portal), mais uma de revisão de segurança e teste com o Henrique.

---

## 8. Quando

Fase 6 do PLANO, junto com a voz: depois de as fases principais estarem prontas e usadas pelo grupo. Só Linux na C1. A C3 depende do helper de macOS (Fase 4).

---

## 9. Perguntas em aberto

1. Guests podem pedir controle? (Proposta: não por padrão, configurável por sala.)
2. Permitir "sempre aceitar esta pessoa nesta sala"? (Proposta: não na C1. Reavaliar depois do uso.)
3. Área de transferência compartilhada (copiar e colar texto) entra? (Proposta: não na primeira versão. Talvez como permissão separada depois.)
4. WebSocket ou DataChannel do SFU para os eventos? (Proposta: WebSocket primeiro, medir, trocar só se a latência for ruim.)
5. Mostrar o cursor remoto para todos que assistem, ou só para quem transmite? (Proposta: para todos, por transparência.)
