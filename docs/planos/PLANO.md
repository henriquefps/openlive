# Plano: Openlive, transmissão de tela em salas privadas (Cloudflare + helper nativo)

Plano de 2026-10-25. **Ainda não implementado.** Nome do produto: **Openlive** (falta verificar domínio e conflito de marca). As decisões tomadas em entrevista estão em [Decisões registradas](#26-decisões-registradas).

Fontes: o que está marcado como **confirmado** foi lido na documentação da Cloudflare em 2026-10-25 (preço do Realtime SFU e TURN, limites e codecs do SFU, arquitetura recomendada). O resto vem de conhecimento geral e está listado em [A confirmar](#27-a-confirmar). Complementa as notas `cloudflare-limites-e-complementos.md` e `cloudflare-escala-massiva.md`, que ficam no repositório `cf-workers-sample`.

---

## 1. Visão

Uma alternativa privada ao Discord para grupos de amigos: **salas com transmissão de tela, voz, texto e câmeras, num servidor que é seu**. O grupo entra numa sala, vê quem está transmitindo a tela e assiste a quem quiser, com qualidade de live (1080p a 60 fps ou mais), latência baixa o bastante para acompanhar ao vivo, pelo computador ou pelo celular, e conversa na mesma sala por voz, câmera e texto.

*Atualizado em 2026-10-28 ([ADR 0041](../adr/0041-private-alternative-to-discord.md)).* O texto original dizia "a voz continua no Discord". Com a voz (V1, #54 e #55), o chat de texto (T1, #56) e as câmeras (V2, #57) prontos, o Openlive passa a substituir o servidor do Discord do grupo.

### Por quê

1. **Privacidade.** Os dados ficam na conta Cloudflare do próprio grupo. Nada é gravado, não há anúncio nem varredura de conteúdo.
2. **Posse e controle.** Cadastro só por convite, papéis, regras e banimentos do próprio grupo. Nenhuma plataforma decide o que o grupo pode fazer nem se ele continua existindo. O código é AGPL-3.0 e cada grupo hospeda o seu.
3. **Qualidade sem assinatura.** O Discord lista "HD video streaming" como vantagem do Nitro ([discord.com/nitro](https://discord.com/nitro), lido em 2026-10-27). O Openlive transmite 1080p60 a 1440p60 (120 fps opcional) com cerca de 100 ms, sem assinatura.

### Limites honestos

- "Grátis" quer dizer dentro do free tier da Cloudflare: 1.000 GB de egress por mês. Acima disso a Cloudflare cobra (US$ 0,05 por GB), e o app avisa e freia no limite mensal que o admin escolher (ADR 0037).
- Depende da Cloudflare como infraestrutura. É uma dependência bem menor que a de uma rede social: a conta, o código e os dados são do grupo, e o código é portável.
- Ainda não tem: mensagens diretas, bots e integrações, notificações push, app nativo para celular (o PWA cobre o celular). Não é feito para comunidades públicas grandes, e sim para grupos privados.

### Princípios

1. **Qualidade primeiro.** 60 fps no mínimo, imagem nítida para texto e fluida para jogo, latência abaixo de 300 ms entre a tela de quem transmite e a de quem assiste.
2. **Assistir é na web, transmitir é no helper.** Qualquer pessoa assiste pelo navegador (desktop ou celular). Para transmitir, é obrigatório instalar o helper nativo, que captura e codifica com hardware. _Emenda de 2026-11-08 (ADR 0055):_ o helper continua sendo o caminho recomendado, mas um navegador desktop pode transmitir como alternativa de qualidade limitada (até 1080p60, `getDisplayMedia`, a aba precisa ficar aberta).
3. **Privado por padrão.** Salas fechadas, convites, nada gravado, nada público.
4. **Parece produto, não protótipo.** UI cuidada, estados claros (conectando, pausado, reconectando, encerrado), instalação simples.
5. **Self-host primeiro.** Open source (AGPL-3.0), e cada grupo implanta na **própria conta Cloudflare**, com a própria cota grátis. Você roda a instância do seu grupo e não paga a banda de ninguém.
6. **Multi-tenant desde o primeiro dia.** Todo dado pertence a um *space*, com quotas e limites configuráveis por space, mesmo que hoje sejam 5 pessoas.
7. **Barato de operar.** Caber no free tier no uso normal do grupo, com bloqueio automático ao fim da cota e um onboarding que mostra ao admin o efeito de cada configuração no custo.

### Fora do escopo (por enquanto)

- Gravação ou VOD.
- Transmitir **a partir do celular** (exige app nativo móvel).
- Comunidades públicas grandes, mensagens diretas, bots e notificações push.
- HDR (transmissões em SDR; conteúdo HDR passa por tone-mapping).
- Transmissão pública aberta, tipo Twitch.

---

## 2. Resumo das decisões

| Tema | Decisão | Seção |
|---|---|---|
| Distribuição de vídeo | **Cloudflare Realtime SFU** (servidor central), não P2P | [8](#8-mídia-captura-codificação-e-distribuição) |
| NAT e firewall | **Cloudflare Realtime TURN** | [8](#8-mídia-captura-codificação-e-distribuição) |
| Backend | **1 Worker** (Hono) servindo a SPA e a API | [11](#11-backend-worker-durable-objects-d1) |
| Estado ao vivo | **Durable Object por sala** (`RoomDO`) e **por usuário** (`UserHubDO`) | [11](#11-backend-worker-durable-objects-d1) |
| Dados persistentes | **D1** | [5](#5-modelo-de-domínio-e-dados) |
| Arquivos (miniaturas, releases) | **R2** | [11](#11-backend-worker-durable-objects-d1) |
| Implantação | **Self-host primeiro**: cada grupo na própria conta Cloudflare, com guia e onboarding | [17](#17-distribuição-e-implantação) |
| Login | **Login próprio**: Discord OAuth e link mágico por e-mail. Cloudflare Access avaliado e descartado | [6](#6-identidade-autenticação-e-controle-de-acesso) |
| Controle de acesso | Papéis por space, regras por sala, convites. **Convidados só assistem** até receberem permissão para transmitir. **Sem** Cloudflare Access na frente do app | [6.4](#64-controle-de-acesso) |
| Limite de espectadores | Teto por transmissão definido pelo **admin da plataforma**, que os admins de space só podem reduzir. Transmissão lotada tem **fila, com prioridade para members** | [6.4.6](#646-limite-de-espectadores) |
| Teto de qualidade | **Configurável pelo admin no onboarding**, com estimativa de custo. Padrão: 1440p60 e 6 vagas | [15.1](#151-onboarding-do-admin-e-calculadora-de-custo) |
| Fim da cota grátis | **Bloqueia novas transmissões** até o mês virar (o admin pode trocar por só alertas) | [15](#15-custos-free-tier-e-freios) |
| Ordem dos sistemas no helper | **Linux (Wayland)**, depois **macOS**, e **Windows por último**, depois de todo o resto (decisão 32, substitui a ordem anterior) | [9.3](#93-backends-de-mídia-por-sistema) |
| Áudio | **Só do app transmitido**, já no helper v1, desligado por padrão | [8.6](#86-áudio-do-app) |
| Criptografia de ponta a ponta | **Fase posterior, opcional** por sala | [14](#14-segurança-e-privacidade) |
| Licença | **AGPL-3.0** | [17](#17-distribuição-e-implantação) |
| Repositório | **Novo (`openlive`), privado até o fim da Fase 0**, depois público | [19](#19-repositório-e-ferramentas) |
| Identidade visual | **Identidade hfps** (skills `hfps-app-ui` e `hfps-repo-assets`) | [10](#design-identidade-visual-hfps) |
| Idioma | **Todo o código em inglês.** Interface em inglês por padrão, **pt-BR opcional** | [19.1](#191-idioma-do-código-e-localização) |
| Helper | **Go** + **pion/webrtc**, com captura e codificação por backend nativo de cada sistema | [9](#9-helper-nativo-go) |
| Controle do helper | Pelo **navegador, via nuvem** (o helper mantém uma conexão de saída), sem porta local aberta | [9.4](#94-como-o-site-controla-o-helper) |
| Codec padrão | **H.264 por hardware**, AV1 opcional | [8.3](#83-codecs) |
| Salas | **Fixas** (persistentes) e **rápidas** (efêmeras, expiram sozinhas) | [7](#7-salas-tipos-e-ciclo-de-vida) |
| Voz e chat de texto | **Opcionais**, atrás de feature flags, em fase posterior | [13](#13-recursos-opcionais) |
| Código | **Open source**, binários oficiais e opção de compilar localmente | [17.2](#172-distribuição-do-helper) |

---

## 3. Arquitetura geral

```
                ┌──────────────────────────── Cloudflare ────────────────────────────┐
                │                                                                     │
 Navegador      │  Worker (Hono)                                                      │
 (assistir) ────┼─▶ /            SPA estática (React)                                 │
                │   /api/*       REST: auth, spaces, salas, convites, dispositivos    │
                │   /ws/room/:id ─────▶ RoomDO  (presença, streams ativos, chat)      │
                │   /ws/user     ─────▶ UserHubDO (helpers online, comandos)          │
                │   /api/rtc/*   proxy para a API do SFU (o segredo fica no Worker)   │
                │                                                                     │
                │  D1 (usuários, spaces, salas, convites, dispositivos)               │
                │  R2 (miniaturas, binários do helper)                                │
                │                                                                     │
                │  Realtime SFU ◀──── mídia WebRTC ────▶ espectadores                 │
                │  Realtime TURN (quando o caminho direto falha)                      │
                └───────────────▲─────────────────────────────────────────────────────┘
                                │ mídia (WebRTC) + controle (WebSocket de saída)
                       ┌────────┴────────┐
                       │ Helper (Go)     │  captura nativa → encoder de hardware → pion
                       │ Win / Mac / Lin │
                       └─────────────────┘
```

O papel de cada peça segue o que a documentação do SFU descreve (**confirmado**): o SFU só encaminha faixas de mídia e DataChannels. **Nossa aplicação** fornece sinalização, identidade, descoberta e permissões. Salas e participantes são conceitos nossos. O exemplo de "video room" da Cloudflare usa exatamente um Worker mais um Durable Object por sala.

### Fluxo de uma transmissão

1. A pessoa abre a sala no navegador e clica em **Transmitir**.
2. O `UserHubDO` repassa o pedido ao helper dela, que responde com a lista de telas e janelas (com miniaturas).
3. Ela escolhe a fonte e o preset de qualidade na própria página.
4. O helper captura, codifica e cria uma sessão no SFU **pelo nosso Worker** (que tem o segredo da API), e publica as faixas.
5. O helper avisa o `RoomDO`, que anuncia para a sala: "Fulano está ao vivo: Tela 1, 1080p60".
6. Quem quer assistir clica no card. O navegador pede ao Worker uma sessão de recepção, assina as faixas dessa publicação e o vídeo começa.

---

## 4. Componentes

| Componente | Tecnologia | Responsabilidade |
|---|---|---|
| **Web** | React + Vite + TypeScript, Tailwind v4 + shadcn/ui (`radix-vega`, identidade hfps), Phosphor, TanStack Router e Query, Zustand | Login, spaces e salas, assistir, controlar o próprio helper, configurações |
| **API** | Cloudflare Worker + Hono + Zod | REST, autenticação, proxy do SFU, credenciais TURN, convites |
| **RoomDO** | Durable Object com SQLite, WebSocket Hibernation | Presença, streams ativos, quem assiste o quê, chat (opcional), expiração da sala |
| **UserHubDO** | Durable Object | Helpers online do usuário, envio de comandos do site ao helper, avisos para o usuário |
| **D1** | SQLite gerenciado | Dados de longo prazo |
| **R2** | Object storage | Miniaturas das fontes, binários do helper, manifestos de atualização |
| **Realtime SFU / TURN** | Cloudflare Realtime | Distribuição da mídia |
| **Helper** | Go + pion, backends de mídia por SO | Captura, codificação, publicação, estatísticas, bandeja do sistema |
| **protocol** | JSON Schema, gerando tipos TS e Go | Contrato único entre web, API, DOs e helper |

---

## 5. Modelo de domínio e dados

### Conceitos

- **User:** uma pessoa (login pelo Discord).
- **Space:** um grupo (como um servidor do Discord). Tem membros e papéis. Para os amigos, um space basta. É a **unidade de tenant**: quotas e limites.
- **Room:** uma sala dentro de um space, **fixa** ou **rápida** (ver [seção 7](#7-salas-tipos-e-ciclo-de-vida)).
- **Device:** um helper pareado com um usuário (um usuário pode ter vários computadores).
- **Stream:** uma transmissão ao vivo de uma fonte. É estado efêmero do `RoomDO`, **nunca** vai para o D1 como conteúdo.
- **Invite:** link de convite para um space ou para uma sala, com validade e limite de usos.

### Tabelas D1

```sql
users          (id, display_name, avatar_url, primary_email, locale, is_platform_admin,
                created_at, last_seen_at, deleted_at)
identities     (id, user_id, provider, provider_user_id, email, created_at,
                UNIQUE (provider, provider_user_id))
email_tokens   (token_hash PRIMARY KEY, email, purpose, expires_at, used_at)
sessions       (id, user_id, created_at, expires_at, user_agent, ip_hash, revoked_at)
platform_settings (key PRIMARY KEY, value_json, updated_by, updated_at)
spaces         (id, name, slug UNIQUE, owner_id, plan, settings_json, created_at, deleted_at)
space_members  (space_id, user_id, role, invited_by, joined_at, banned_at,
                PRIMARY KEY (space_id, user_id))
rooms          (id, space_id, kind, name, slug, visibility, settings_json, created_by,
                created_at, last_active_at, expires_at, archived_at)
room_access    (room_id, user_id, can_view, can_stream, granted_by, granted_at,
                expires_at, PRIMARY KEY (room_id, user_id))
invites        (id, space_id, room_id NULL, token_hash, role, can_stream,
                requires_approval, max_uses, uses, expires_at, created_by, revoked_at)
join_requests  (id, space_id, room_id NULL, user_id, invite_id, status,
                decided_by, created_at, decided_at)
devices        (id, user_id, name, os, arch, helper_version, token_hash,
                created_at, last_seen_at, revoked_at)
audit_log      (id, space_id, actor_id, action, target, data_json, created_at)
usage_daily    (space_id, day, egress_gb_est, viewer_minutes, stream_minutes)
```

- `kind` em `rooms`: `fixed` ou `quick`. `visibility`: `space` (todos os membros) ou `restricted` (só quem está em `room_access`).
- `role` em `space_members`: `owner`, `admin`, `member`, `guest` (ver [6.4](#64-controle-de-acesso)).
- `room_access` guarda as exceções por sala: quem vê uma sala restrita e quem **pode transmitir** além do que o papel permite (é onde fica a permissão de transmitir dada a um convidado).
- `platform_settings` guarda os tetos globais definidos pelo admin da plataforma (por exemplo `max_viewers_per_stream`).
- Tokens (convites, dispositivos) são guardados **só como hash**.
- Toda consulta de dados de domínio filtra por `space_id`, para que o modelo já seja multi-tenant.

### Estado no RoomDO (SQLite do DO e memória)

- Conexões: `connectionId → { userId, role, client: web|helper, deviceId?, subscribedTo[] }`.
- Streams: `streamId → { userId, deviceId, sfuSessionId, tracks[{ name, kind, rid? }], source: { kind, label }, preset, startedAt, paused }`.
- Chat (opcional): mensagens por canal, com política de retenção.
- Alarm: expiração da sala rápida e limpeza de streams órfãos.

---

## 6. Identidade, autenticação e controle de acesso

### 6.1 Login na web

O login é **do próprio app**. O Cloudflare Access foi avaliado como camada de autenticação e descartado (ver [6.4.1](#641-por-que-não-cloudflare-access-zero-trust)).

- **Discord OAuth 2.0** (escopo `identify`, mais `email` para ligar contas). O grupo já usa o Discord, então o login é de um clique e o avatar vem pronto.
- **Link mágico por e-mail**, para quem não tem ou não quer usar o Discord:
  - O link vale por 15 minutos, é de uso único e só tem o hash guardado (`email_tokens`).
  - Limite de envios por e-mail e por IP, e resposta idêntica para e-mails cadastrados ou não (para não revelar quem tem conta).
  - Envio por um provedor com cota grátis (por exemplo Resend), atrás de uma interface, para que cada instância self-host escolha o seu. Verificar se o envio de e-mail da própria Cloudflare atende (ver [A confirmar](#27-a-confirmar)).
- **Contas ligadas:** um usuário pode ter as duas identidades (`identities`). Se o e-mail do Discord for verificado e igual ao de uma conta existente, oferecer a ligação, nunca fazê-la em silêncio.
- Implementação: avaliar o **Better Auth** sobre o D1 (Discord e link mágico prontos) contra uma implementação própria pequena. A escolha fica atrás de uma camada `auth/` para poder trocar depois.
- Sessão em **cookie `HttpOnly`, `Secure`, `SameSite=Lax`**, com o id de sessão no D1 (permite revogar). Rotação a cada renovação.
- Proteção CSRF nas rotas que alteram estado (cabeçalho customizado mais verificação de `Origin`).
- No futuro: outros provedores (Google, GitHub) sem mudar o modelo.

### 6.2 Pareamento do helper (fluxo de dispositivo)

Inspirado no fluxo de autorização de dispositivo (RFC 8628, o mesmo de `gh auth login`):

1. O helper, ao iniciar sem token, pede um código ao Worker e mostra: "Abra <sua-instância>/link e digite **K7F-2QM**". Também abre o navegador com o código já preenchido.
2. A pessoa, já logada, confirma ("Parear *PC do Henrique*, Windows").
3. O helper recebe um **token de dispositivo** longo, guardado no **cofre do sistema** (Credential Manager, Keychain, Secret Service).
4. Cada dispositivo aparece em **Configurações > Dispositivos pareados** (`/settings/devices`), com última atividade e botão de revogar.

### 6.3 Credenciais de mídia

- O segredo da API do SFU e o do TURN **nunca** saem do Worker.
- Credenciais TURN são geradas pelo Worker, **de curta duração**, por sessão.
- Toda operação no SFU (criar sessão, publicar, assinar) passa pelo Worker, que verifica as permissões. A documentação é explícita (**confirmado**): o nome de uma sala, um id de sessão ou um nome de faixa **não** conferem permissão. Quem decide é o backend.

### 6.4 Controle de acesso

#### 6.4.1 Por que não Cloudflare Access (Zero Trust)

Ter acesso ao site **não dá acesso a nada**. O que vale é quem a pessoa é e o papel dela.

| | Access na frente do site | Login próprio + papéis (escolhido) |
|---|---|---|
| Quem entra | Lista de e-mails, tudo ou nada | Papel por space e regras por sala |
| Convidar alguém | Um admin edita a política na Cloudflare | Link de convite dentro do app |
| Quem transmite, quem modera | Não existe | Existe |
| Helper | Precisaria de service token | Pareamento próprio (6.2) |
| Vários grupos na mesma instância | Não escala | Cada space tem os seus papéis e convites |

Também foi avaliado usar o Access **só para autenticar** (código por e-mail), com papéis e convites no app. Foi descartado porque:
- O Discord não é um provedor nativo do Access.
- Convidar alguém exigiria que o Worker alterasse a política do Access pela API, com um token de escrita guardado nele.
- O helper precisaria de um service token por dispositivo.
- Servir vários grupos na mesma instância exigiria trocar a autenticação inteira depois.

O Access fica só para **ambientes de preview e staging** (só você entra) e, se houver, para um painel técnico interno.

#### 6.4.2 Camadas

1. **Autenticado:** sem login, só a página inicial.
2. **Membro do space:** só membros veem as salas daquele space. Entra-se por convite.
3. **Papel no space:** define o que a pessoa pode fazer em geral.
4. **Regras da sala:** visibilidade restrita e exceções em `room_access` (por exemplo, um convidado autorizado a transmitir).
5. **Verificação em toda ação**, no Worker e no `RoomDO`, inclusive ao publicar e ao assinar no SFU.

#### 6.4.3 Papéis

| Papel | Quem é |
|---|---|
| **Admin da plataforma** | Quem opera a instância (você). Define os tetos globais (espectadores, bitrate, cota de banda), vê o uso de todos os spaces, suspende spaces. **Não** vê conteúdo (nada é gravado) |
| **Owner** | Dono do space. Um por space, transferível |
| **Admin** | Administra o space |
| **Member** | Participante regular |
| **Guest** | Convidado. **Só assiste por padrão** |

#### 6.4.4 Matriz de permissões

| Ação | Owner | Admin | Member | Guest |
|---|---|---|---|---|
| Ver salas e assistir | ✅ | ✅ | ✅ | ✅ nas salas a que tem acesso |
| **Transmitir** | ✅ | ✅ | ✅ | ❌ até receber permissão (6.4.5) |
| Criar sala rápida | ✅ | ✅ | ✅ | ❌ |
| Criar, editar e arquivar sala fixa | ✅ | ✅ | ❌ | ❌ |
| Convidar **guests** | ✅ | ✅ | ✅ (configurável) | ❌ |
| Convidar **members** | ✅ | ✅ | ❌ | ❌ |
| Dar ou tirar a permissão de transmitir de um guest | ✅ | ✅ | ✅ só para quem ele convidou | ❌ |
| Encerrar uma transmissão ou remover alguém da sala | ✅ | ✅ | Só a própria transmissão | Só a própria |
| Aprovar pedidos de entrada | ✅ | ✅ | ❌ | ❌ |
| Mudar papéis | ✅ | ✅ até `member` | ❌ | ❌ |
| Banir do space | ✅ | ✅ (menos owner e admins) | ❌ | ❌ |
| Limites e configurações do space (dentro dos tetos da plataforma) | ✅ | ✅ | ❌ | ❌ |
| Apagar o space ou transferir a posse | ✅ | ❌ | ❌ | ❌ |

Regras gerais:
- Ninguém concede uma permissão que não tem.
- Um admin não age sobre o owner nem sobre outros admins.
- Toda mudança de papel ou de permissão vai para o `audit_log`.

#### 6.4.5 Convidados e a permissão de transmitir

- Um guest **só assiste** até que um owner, um admin **ou a pessoa que o convidou** dê a permissão de transmitir.
- A permissão pode valer **para uma sala** (`room_access.can_stream`) ou **para o space** (promover a `member`, que só admins fazem).
- A permissão pode ter **validade** (por exemplo, "só hoje") e é revogável a qualquer momento. Ao revogar, uma transmissão em andamento é encerrada.
- O convite já pode nascer com a permissão (`invites.can_stream`), mas só se quem convida também puder concedê-la.
- Se quem convidou sair do space, as permissões que essa pessoa deu **continuam valendo**, e a gestão passa aos admins. O `audit_log` registra quem concedeu.

#### 6.4.6 Limite de espectadores

Os espectadores consomem a banda de saída (a cota grátis de 1.000 GB). Por isso o limite é uma peça central, e não um detalhe.

Hierarquia de limites (cada nível só **reduz** o de cima):

| Nível | Quem define | Exemplo |
|---|---|---|
| Plataforma | Admin da plataforma (`platform_settings`), no onboarding ([15.1](#151-onboarding-do-admin-e-calculadora-de-custo)) e depois no painel | Padrão: 6 espectadores por transmissão, até 1440p60 |
| Space | Owner ou admin, até o teto da plataforma | 6 espectadores por transmissão |
| Sala | Owner ou admin, até o limite do space | Sala "Jogatina": 4 |
| Transmissão | Quem transmite, até o limite da sala | "Só 2 pessoas nesta" |

Como é aplicado:
- Antes de criar a sessão de recepção no SFU, o Worker pede ao `RoomDO` uma **vaga** naquela transmissão. Como o DO processa um evento por vez, a contagem é exata, sem condição de corrida.
- A vaga é um **aluguel com heartbeat**. Se o espectador sumir sem avisar (aba fechada, celular sem sinal), a vaga é liberada após cerca de 30 s.
- Transmissão cheia: o espectador vê "Transmissão lotada (6/6)" e pode entrar numa **fila**, sendo avisado quando houver vaga (com 30 s para aceitá-la antes de passar para o próximo).
- **Members têm prioridade sobre guests** na fila. Dentro do mesmo papel, vale a ordem de chegada.
- Quem transmite pode **liberar uma vaga extra** na hora, sempre dentro do teto da plataforma.
- **Multi-view conta uma vaga por transmissão** assistida.
- Quem transmite vê sempre quantas vagas estão ocupadas e quem está assistindo.
- Banda estimada por transmissão ≈ espectadores × bitrate. O painel do admin mostra essa conta, para ajudar a escolher os limites.

#### 6.4.7 Convites e entrada

- **Convite para o space:** papel (`member` ou `guest`), validade (padrão de 7 dias), limite de usos (padrão 1), permissão de transmitir opcional e aprovação opcional. Revogável.
- **Convite para uma sala:** entra como `guest` daquela sala apenas (`room_access`), sem ver o resto do space.
- **Sala rápida por código:** a pessoa faz login e vira **guest só daquela sala**, e perde o acesso quando a sala expira. Membros do space entram com o próprio papel.
- **Aprovação:** se o convite exigir, a entrada vira um `join_request` e um admin aprova ou recusa (com notificação).
- **Ligação com o Discord (opcional, depois):** liberar automaticamente quem tem certo cargo num servidor do Discord. Exige escopos adicionais do OAuth.

#### 6.4.8 Revogação e remoção

- Remover, banir ou rebaixar alguém fecha **na hora** as conexões dessa pessoa nas salas afetadas (código 4004) e encerra as transmissões e assinaturas dela.
- Revogar um dispositivo invalida o token e derruba o helper.
- Sessões ativas aparecem nas configurações do usuário e podem ser encerradas.

#### 6.4.9 Miniaturas

Uma miniatura mostra o conteúdo da tela, então tem as mesmas regras de acesso da transmissão.

- **Miniaturas de uma transmissão (cards da sala):** quem tem permissão de **assistir** àquela transmissão vê a miniatura. Quem não tem, não vê. Contar como espectador não é necessário: ver a miniatura não ocupa vaga.
  - Guardadas num bucket R2 **privado**, nunca público.
  - Servidas só pelo Worker (`GET /api/streams/:id/thumbnail`), que verifica a permissão com `can()` a cada pedido, com `Cache-Control: private` e sem URLs permanentes.
  - Apagadas quando a transmissão termina (e o Cron limpa as que sobrarem).
  - Também param de ser enviadas durante a cortina de privacidade, e a última miniatura é trocada por um quadro "Pausado".
- **Miniaturas do seletor de fontes** (todas as telas e janelas da pessoa, antes de transmitir): vão do helper **só para as sessões web da própria pessoa**, pelo `UserHubDO`, e **nunca são guardadas** (nem no R2, nem no DO).

#### 6.4.10 Onde as regras ficam no código

- **Uma única função de autorização** (`can(actor, action, resource)`) no Worker, usada pelas rotas REST e pelo `RoomDO`. Testada pela matriz da seção 6.4.4.
- O `RoomDO` mantém em memória o papel e as permissões de cada conexão e é avisado (via evento) quando algo muda, para aplicar a mudança sem esperar o próximo request.

---

## 7. Salas: tipos e ciclo de vida

Há dois tipos, porque o uso real tem dois padrões: "a nossa sala de sempre" e "abre uma sala agora para mostrar uma coisa".

### Sala fixa

- Pertence a um space, tem nome e URL permanente (`/s/amigos/r/jogatina`).
- Vive **até ser arquivada ou apagada** por um owner ou admin.
- **Sem custo quando vazia:** o `RoomDO` hiberna e só há uma linha no D1.
- Chat (se ativo) tem retenção configurável (padrão de 30 dias).

### Sala rápida

- Criada por qualquer membro em um clique, com código curto (`OL-4821`) e senha opcional.
- **Expira sozinha:**
  - depois de **30 minutos sem ninguém** (configurável), ou
  - **12 horas** após a criação, o que vier primeiro (configurável por space).
- Implementação: o `RoomDO` agenda um **alarm** sempre que fica vazio. Se alguém entrar, o alarm é cancelado. Ao disparar, encerra as transmissões, fecha as conexões, apaga o estado do DO e marca a sala como expirada no D1. Um **Cron Trigger** diário varre salas expiradas que ficaram para trás.
- O criador pode encerrá-la antes, ou "promover" a sala a fixa.

### Ciclo de vida de uma transmissão

| Evento | Comportamento |
|---|---|
| Helper perde a conexão | Período de tolerância de **15 s** para reconectar sem derrubar os espectadores. Depois disso o stream é encerrado. |
| A fonte foi minimizada ou escondida | O stream fica **pausado**: o card avisa em vez de mostrar uma imagem congelada (mesma ideia do `app-share`) |
| O espectador fecha a aba | A assinatura é encerrada imediatamente (custo zero) |
| A aba do espectador fica em segundo plano | Depois de 60 s a assinatura é pausada, e retoma ao voltar (economia de banda, ver [seção 15](#15-custos-free-tier-e-freios)) |
| Admin encerra o stream | O helper recebe `stop`, os espectadores veem "encerrado pelo admin" |
| A sala expira | Todos os streams são encerrados, com aviso |

### Limites por sala (configuráveis)

Sempre dentro dos tetos da plataforma e do space (ver [6.4.6](#646-limite-de-espectadores)):

- Máximo de transmissões simultâneas (padrão 5).
- **Máximo de espectadores por transmissão** (o limite mais importante para o custo).
- Teto de bitrate e de resolução.
- Codecs permitidos.

---

## 8. Mídia: captura, codificação e distribuição

### 8.1 Caminho da mídia

```
fonte (tela/janela) → captura nativa (GPU) → escala/conversão (GPU)
   → encoder de hardware (H.264/AV1) → pion (RTP/SRTP) → SFU → espectadores
áudio do app (opcional) → loopback por processo → Opus → pion → SFU
```

### 8.2 Qualidade e presets

Presets que a pessoa escolhe ao começar (e que são lembrados por fonte, como no `app-share`):

| Preset | Resolução e fps | Bitrate alvo (H.264) | `contentHint` | Quando usar |
|---|---|---|---|---|
| **Texto e código** | 1080p a 30–60 | 5–8 Mbps | `detail` | IDE, documentos, terminal |
| **Jogo** | 1080p a 60 | 8–12 Mbps | `motion` | Jogos e vídeo |
| **Máximo** | 1440p a 60 | 12–18 Mbps | `motion` | Rede boa dos dois lados |
| **Fonte** | Nativa, até 4K a 60 | Até 25 Mbps | conforme o conteúdo | Uso pontual, consome muita cota |

Camadas para quem assiste em rede pior (simulcast, **confirmado** na P6):

| Camada | Resolução e fps | Bitrate |
|---|---|---|
| Alta | Conforme o preset | Conforme o preset |
| Média | 720p a 60 | 3–5 Mbps |
| Baixa | 480p a 30 | 0,8–1,5 Mbps |

O espectador escolhe "Automático" (padrão), ou fixa uma camada.

**Acima de 60 fps (até 120):** presets "Jogo 120" e "Máximo 120", desligados por padrão, detalhados em [PLANO-120FPS.md](PLANO-120FPS.md) (2026-10-27).

**Política de simulcast (decisão 28, [ADR 0028](../adr/0028-client-side-simulcast-policy.md)):**
- O simulcast é **uma faixa com três codificações** (`f`, `h`, `q`) num só `tracks/new`, não faixas separadas.
- O "Automático" roda **no cliente**, a partir do `getStats()`, e troca de camada com `tracks/update`, sem renegociar (mediana de 311 ms na P6).
- Começa na **camada alta**. No SFU: `priorityOrdering: none` e `ridNotAvailable: asciibetical` sempre. A troca automática do próprio SFU começa todo espectador na camada baixa por 20 a 40 s, por isso não é usada.
- Só a camada recebida é cobrada.

### 8.3 Codecs

O SFU aceita **H.264, H.265, VP8, VP9 e AV1** (**confirmado**).

- **Padrão: H.264 por hardware.** Todos os navegadores e celulares decodificam em hardware, com o menor risco de incompatibilidade.
- **AV1 opcional**, quando o encoder tem suporte (GPUs recentes da NVIDIA, Intel e AMD) e **todos** os espectadores conectados decodificam. Mesma qualidade com bitrate menor, o que economiza cota. Ressalva: celulares antigos e Macs sem AV1 por hardware decodificam por software, gastando bateria. A sala decide pelo menor denominador comum, ou publica AV1 na camada alta e H.264 na baixa.
- **H.265:** sem uso por padrão (suporte desigual nos navegadores).
- Áudio: **Opus** 48 kHz estéreo, 128–160 kbps.

### 8.4 Latência

Meta: **abaixo de 300 ms** entre a tela de origem e a do espectador, na mesma região.

- Encoder: sem B-frames, preset de baixa latência (por exemplo, NVENC com tuning de baixa latência), CBR com buffer VBV pequeno.
- Keyframes **sob demanda**: quando um espectador entra ou perde pacotes, o SFU manda PLI ou FIR. O helper força um keyframe na hora. Isso dá entrada rápida sem precisar de GOP curto (que desperdiça banda). GOP longo de reserva (4–10 s).
  - **Atualizado na Fase 0 (decisão 30, [ADR 0030](../adr/0030-keyframe-on-every-pli.md)):** **todo** PLI/FIR força um IDR, com limite de taxa e pedidos agrupados. O SFU não gera PLI quando alguém entra: repassa o do espectador, um por entrada, e limita a cerca de 1 por segundo por faixa. Com isso o GOP pode ser mais longo, ou usar *intra refresh*, o que tira o pulso de qualidade a cada keyframe.
  - O VBV fica **fixo** ao mudar o bitrate: mudar o tamanho do VBV junto força um IDR.
- Controle de banda: o helper usa estimativa de banda (GCC/TWCC nos interceptors do pion) e **ajusta o bitrate do encoder em tempo real**, com histerese, em vez de deixar o vídeo travar.
  - **Não confiar só no GCC do pion** (Fase 0, P5): com uma fila de 200 ms e retransmissões NACK ele parou de atualizar. O helper tem um *watchdog* que corta o bitrate quando a perda continua e a estimativa não se mexe. Avaliar RTX ou um histórico de feedback maior ([22](#22-riscos)).
- Receptor: `jitterBufferTarget` baixo no `RTCRtpReceiver`, com equilíbrio entre suavidade e atraso.
- Sincronia de áudio e vídeo: mesmo relógio para os timestamps RTP e Sender Reports RTCP. No espectador, áudio e vídeo vão num só stream msid (ver [Áudio no player](#áudio-no-player)).
- **Primeiro quadro (decisão 25, [ADR 0025](../adr/0025-viewer-connects-before-click.md)):** "clicar e depois conectar" levou 2,19 s de mediana na Fase 0, e a API do SFU sozinha custa cerca de 1,1 s. Por isso **o espectador conecta antes do clique**: a página da sala abre **uma sessão no SFU por espectador e por sala** e termina o DTLS enquanto mostra a grade. O clique só puxa a faixa na sessão já conectada (37 ms do clique ao quadro na Fase 0). O último passo é medido na Fase 2 entre três opções: puxar no clique, puxar no *hover*, ou puxar antes as transmissões visíveis na camada `q` e subir com `tracks/update`. Puxar antes consome banda, então entra na calculadora ([15.1](#151-onboarding-do-admin-e-calculadora-de-custo)) e no limite de espectadores ([6.4.6](#646-limite-de-espectadores)).

### 8.5 Captura

- Cursor incluído na imagem (opção de esconder).
- Fontes: monitores inteiros, janelas, e depois uma região.
- Janela minimizada vira estado **pausado**, não imagem congelada.
  - **No KDE (Fase 0, P7):** a janela minimizada continua mandando quadros ao vivo, e o KWin não avisa que pausou. O helper pergunta o estado da janela ao compositor (script do KWin ou D-Bus). "Conteúdo igual por N s" fica só como reserva.
  - Redimensionar a janela trava o `pipewiresrc` até o ramo da fonte ser reiniciado. O helper reinicia o ramo quando o tamanho muda.
- **Token de restauração do portal (Fase 0, P4):** funciona (sem diálogo, início em 4 a 13 ms), mas **muda a cada início** e **pode restaurar outra saída em silêncio** se a original sumiu. O helper salva o token novo depois de cada início, confere o que foi restaurado com o que a pessoa escolheu (nome e tamanho da saída, ou a janela) e sempre mostra o que está sendo compartilhado.
- Escala e conversão de cor feitas na GPU.
- **Cortina de privacidade:** um atalho global que substitui a imagem por um quadro "Pausado" sem derrubar a transmissão (para quando aparece algo que não deve).
- Opção de excluir as janelas do próprio helper e as notificações do sistema (onde o SO permitir).

### 8.6 Áudio do app

**Decidido: entra no helper v1, só do app transmitido, desligado por padrão.**

Transmitir o som do jogo ou do vídeo é útil, mas há uma armadilha: capturar o **áudio do sistema inteiro** inclui a voz do Discord, e os espectadores ouviriam a própria conversa duplicada. Por isso a captura é **por aplicativo**: só o processo da janela transmitida. Ao transmitir uma tela inteira, a pessoa escolhe de qual app vem o som.
  - Windows 10 2004 ou superior: loopback por processo do WASAPI (incluir ou excluir uma árvore de processos).
  - macOS: ScreenCaptureKit, que captura áudio por app e permite excluir apps.
  - Linux: PipeWire, que permite ligar só o nó de áudio do app.

---

## 9. Helper nativo (Go)

### 9.1 Por que Go, e não Rust

| Critério | Go | Rust |
|---|---|---|
| Pilha WebRTC fora do navegador | **pion**: madura, pura em Go, com controle fino de RTP/RTCP, interceptors (GCC, TWCC, NACK) e simulcast | webrtc-rs (menos madura) ou bindings do libwebrtc |
| Manutenção | Simples, compila rápido, ecossistema enxuto | Mais segurança de memória, mais curva de aprendizado e tempo de compilação |
| Sua preferência | Sim | — |
| Código nativo por SO | Exige cgo (que tira o cross-compile fácil, mas o CI compila em cada SO) | Mesma situação, com bindings melhores para algumas APIs |

**Decisão: Go.** O trabalho difícil não está na linguagem, e sim na captura e codificação por SO, que exigem código nativo em qualquer caso. O pion é o ponto forte do Go aqui.

Alternativa descartada: **libwebrtc** (o "Chrome sem navegador"). Ele traz os mesmos capturadores e encoders do Chrome, ou seja, quase o **mesmo resultado do navegador**, e o objetivo do helper é superá-lo com encoders de hardware dedicados e captura de áudio por app.

### 9.2 Estrutura interna

```
helper/
  cmd/openlive/         entry point (CLI and daemon)
  internal/auth/        device pairing and OS keychain
  internal/hub/         outbound WebSocket to UserHubDO and RoomDO
  internal/sources/     screen and window enumeration, thumbnails
  internal/media/       MediaBackend interface and per-OS backends
  internal/rtc/         pion: SFU sessions via the Worker, publishing, RTCP, BWE
  internal/stats/       metrics (fps, bitrate, loss, CPU/GPU)
  internal/tray/        tray icon, live indicator, global shortcuts
  internal/update/      signed auto-update
  internal/i18n/        tray and CLI strings (en default, pt-BR optional)
  internal/config/      configuration and logs
macos-capture/          Swift sidecar (ScreenCaptureKit + VideoToolbox)
```

Regras de mídia que vieram da Fase 0 ([relatório](../phase0-report.md) §3, mudança 6), para `internal/media/` e `internal/rtc/`:
- Todo PLI/FIR força um IDR, com limite de taxa e pedidos agrupados. VBV fixo ao mudar o bitrate. GOP mais longo ou *intra refresh* ([ADR 0030](../adr/0030-keyframe-on-every-pli.md)).
- *Watchdog* de bitrate além do GCC do pion (ver [8.4](#84-latência)).
- Para o simulcast, o pion precisa de um interceptor que escreve as extensões de cabeçalho `mid` e `rtp-stream-id`. Sem elas o SFU nunca vê a faixa.
- Linux: `max-framerate` fixo na fonte do PipeWire (sem ele o KWin entrega até a taxa do monitor), reinício do ramo da fonte quando o tamanho muda, e um *watchdog* para a fonte que nunca negocia.
- Linux: áudio pela **libpipewire**, nunca pelos elementos de áudio PipeWire do GStreamer ([ADR 0029](../adr/0029-helper-audio-through-libpipewire.md)).

### 9.3 Backends de mídia por sistema

Todos implementam a mesma interface:

```go
type MediaBackend interface {
    ListSources(ctx context.Context) ([]Source, error)
    Start(ctx context.Context, src Source, p Profile) (Stream, error)
}

type Stream interface {
    Video() <-chan EncodedFrame // Annex B ou OBU, com PTS e flag de keyframe
    Audio() <-chan EncodedFrame // Opus
    SetBitrate(kbps int) error
    RequestKeyframe() error
    Stop() error
}
```

Ordem decidida: **1º Linux (Wayland)**, **2º Windows**, **3º macOS**.

**Atualizado em 2026-10-27 (decisão 32, [ADR 0032](../adr/0032-windows-helper-backend-last.md)):** o **Windows fica por último**, depois de todo o resto. Ele deve ser só mais um backend (plugin) atrás da `MediaBackend`. Nova ordem: **1º Linux (Wayland)**, **2º macOS**, **3º Windows**. A coluna "Ordem" da tabela abaixo é a original.

| Ordem | SO | Captura | Encoder | Áudio por app | Forma |
|---|---|---|---|---|---|
| 1 | **Linux** | Portal xdg-desktop-portal ScreenCast + PipeWire (Wayland), X11 como reserva | VA-API ou NVENC (via GStreamer), x264 como último recurso | Nós do PipeWire do app, via **libpipewire** (decisão 29) | GStreamer embutido no processo (go-gst) para o vídeo |
| 2 | **Windows** | Windows Graphics Capture (via GStreamer `d3d11screencapturesrc`) | NVENC, AMF, QuickSync ou Media Foundation (via GStreamer) | Loopback por processo do WASAPI | GStreamer embutido no processo (go-gst) |
| 3 | **macOS** | ScreenCaptureKit | VideoToolbox (H.264 e HEVC; sem AV1 por hardware) | ScreenCaptureKit | **Sidecar em Swift** que manda quadros por socket Unix |
| — | **Teste/CI** | Padrão de teste gerado com relógio | Encoder de software | Tom de teste | Go puro |

Ambiente de teste do Linux: a máquina de desenvolvimento (Linux com KDE Plasma), acessível por SSH. Registrar a GPU, o driver, o compositor (KDE ou GNOME, por exemplo) e a versão do PipeWire dela, porque o comportamento do portal varia por compositor. Testar também em pelo menos um segundo compositor antes da v1.

O portal do Wayland mostra um diálogo de escolha de tela que exige um clique na própria máquina, e pelo SSH ninguém clica:
- **Durante o desenvolvimento:** você confirma o diálogo na máquina quando o teste pedir.
- **Depois:** usar o token de restauração do portal (se o compositor suportar) para não pedir a escolha de novo, e uma sessão gráfica virtual para os testes automáticos no CI.

Por que GStreamer em vez de chamar o FFmpeg como subprocesso: o FFmpeg em subprocesso não aceita mudar o bitrate nem forçar keyframe em tempo real, e os dois são essenciais para entrada rápida e adaptação à rede. O FFmpeg fica como **plano B**, documentado, se o GStreamer der problema em algum SO.

Por que Swift no macOS: ScreenCaptureKit é uma API Objective-C/Swift. Um sidecar pequeno em Swift é mais limpo que cgo com Objective-C, e o `app-share` já mostra esse caminho (helper em Swift com permissões do macOS).

### 9.4 Como o site controla o helper

O helper **não abre porta local**. Ele mantém uma conexão WebSocket **de saída** com o `UserHubDO`. O site manda comandos pelo DO:

```
Site ──▶ UserHubDO ──▶ helper:  list-sources | start | stop | set-preset | pause
Helper ──▶ UserHubDO ──▶ site:  sources | status | stats | error
```

Vantagens sobre um servidor local em `127.0.0.1`:
- Nenhuma superfície de ataque local (qualquer site aberto poderia tentar falar com uma porta local).
- Sem problemas de conteúdo misto, Private Network Access ou bloqueio do Safari.
- Dá para controlar a transmissão **de outro aparelho**, como parar o stream pelo celular.
- A página sabe se o helper está online e mostra "Helper conectado: PC do Henrique".

Um esquema de URL (`openlive://`) registrado na instalação acorda o helper se ele estiver fechado.

### 9.5 Experiência do helper

- Roda na **bandeja do sistema**, sem janela principal (a interface é a web).
- **Indicador claro de "ao vivo"**: o ícone muda de cor, e há notificação ao começar e ao parar.
- Atalhos globais: parar a transmissão, cortina de privacidade.
- Início automático com o sistema (opcional).
- Permissões guiadas:
  - macOS: Gravação de Tela (e Microfone, só se a voz for ligada). Explicar que uma build local sem assinatura pode pedir a permissão de novo depois de recompilar.
  - Linux Wayland: o sistema mostra o próprio seletor de tela (comportamento do portal). Documentar a diferença. Com o token de restauração, o helper salva o token novo a cada início, confere a fonte restaurada e **sempre mostra o que está sendo compartilhado** (ver [8.5](#85-captura)).
  - Windows: sem permissões especiais.
- CLI para diagnóstico: `openlive status`, `openlive doctor` (verifica encoders de hardware, permissões, conectividade com SFU e TURN e **upload**), `openlive logs`.

#### Upload de quem transmite

Os espectadores consomem a cota, mas quem transmite precisa de **upload** suficiente, e isso varia muito entre conexões (é comum ter bem menos upload que download). Sem cuidado, um preset alto numa conexão fraca vira imagem travando para todos.

- **Requisito por preset**, mostrado no seletor: o bitrate do preset somado ao das camadas de simulcast, mais uma folga de 30%. Por exemplo, 1440p60 a 12 Mbps com as camadas média e baixa precisa de cerca de 22 Mbps de upload.
- **Teste de upload** no `openlive doctor` e na primeira transmissão: um envio curto até a Cloudflare, cujo resultado fica salvo e é refeito de tempos em tempos.
- **Sugestão automática:** o seletor marca como recomendado o maior preset que cabe no upload medido, e avisa ao escolher um acima disso ("Seu upload medido é de 10 Mbps. Este preset precisa de cerca de 22 Mbps").
- **Durante a transmissão:** a estimativa de banda (8.4) já reduz o bitrate ao detectar congestionamento. Se a redução for grande ou durar, quem transmite vê um aviso discreto ("Rede instável, qualidade reduzida").

#### Várias instâncias

Com self-host, uma pessoa pode participar de grupos em instâncias diferentes.

- O helper pode ser **pareado com várias instâncias**, com um token por instância, e o site de cada uma só enxerga o próprio pareamento.
- **Uma transmissão por vez:** enquanto o helper está ao vivo numa instância, pedidos de transmissão de outra são recusados com o código `helper_busy`, e o site mostra "Seu helper está transmitindo em outra instância".

### 9.6 Versões e compatibilidade

- O `hello` do helper envia a versão do protocolo. O servidor responde com a mínima suportada.
- Helper desatualizado: aviso na web e na bandeja, e recusa só abaixo da mínima.
- Atualização automática com **assinatura verificada** (chave pública embutida no binário), canais `stable` e `beta`.

---

## 10. Aplicação web

### Telas

| Tela | Conteúdo |
|---|---|
| Início | O que é o Openlive, login com Discord |
| Spaces | Lista de grupos, criar um, aceitar convite |
| Space | Salas fixas, salas rápidas ativas, membros, convites |
| **Sala** | Grade de transmissões ao vivo (card com miniatura, nome, fonte, resolução e fps, espectadores), membros presentes, botão **Transmitir**. Ao abrir, já conecta ao SFU para o primeiro quadro sair rápido (ver [8.4](#84-latência)) |
| **Assistir** | Vídeo em destaque, **controle de volume e mudo**, modo teatro, tela cheia, picture-in-picture, seletor de qualidade, "stats para nerds", lista de quem assiste |
| Multi-view (fase posterior) | Duas ou mais transmissões lado a lado, com aviso de consumo |
| Transmitir | Seletor de fonte com miniaturas vindas do helper, preset, áudio do app, iniciar e parar |
| Download | Detecta o SO, mostra o binário certo, instruções e link para compilar do código-fonte |
| Configurações | Lista curta de linhas em grupos; cada uma abre a sua tela, com URL própria (ver [Configurações: lista e telas](#configurações-lista-e-telas)) |
| Admin do space | Limites, papéis, uso de banda do mês |

### Configurações: lista e telas

Decidido em 2026-12-03 (Henrique: "como o app Ajustes do iPhone"). `/settings` é uma lista curta de linhas em
cartões agrupados, com títulos em eyebrow; cada linha abre a sua tela, com URL própria. Os componentes são
compartilhados com as páginas do admin da plataforma (`apps/web/src/components/settings`, API no `index.ts`).

- **Grupos e telas, nesta ordem:** **Conta**: Perfil (`/settings/profile`, mostra o nome), Sessões
  (`/settings/sessions`); **Preferências**: Idioma (`/settings/language`, mostra o idioma), Aparência
  (`/settings/appearance`: tema e paleta, mostra o tema), Ponteiro (`/settings/pointer`); **Voz e sons**: Voz
  (`/settings/voice`), Avisos (`/settings/notifications`, mostra "Sem som" quando silenciados); **Dispositivos e
  apps**: Dispositivos pareados (`/settings/devices`, mostra quantos), Usar o app no celular
  (`/settings/mobile-app`), Baixar o helper (`/download`); **Ajuda**: Rever tutorial (uma ação); e **Sair**,
  sozinho no fim, em vermelho.
- **Linhas:** ícone, rótulo e uma marca: chevron (uma tela ou página do app), seta para cima e à direita (uma página
  fora do app) ou nada (uma ação aqui). Uma linha pode mostrar o valor atual, uma segunda linha de explicação ou um
  selo de estado.
- **Abaixo de 1024 px:** cada tela é uma página com o seu título e a seta de volta para a lista; a navegação do app
  continua visível. A tela abre no topo; de volta à lista, ela está onde estava.
- **A partir de 1024 px:** mestre-detalhe, como os Ajustes do macOS: a lista à esquerda, a tela à direita (Perfil
  quando a URL não escolhe nenhuma), cada coluna rolando sozinha, a linha escolhida destacada.
- **Foco:** ao abrir uma tela, o foco vai para o título dela (leitores de tela o anunciam).
- **Explicação:** cada tela tem uma frase sob o título e cada controle diz, numa linha, o que muda quando é mudado.
- **Salvar:** como antes. Tudo salva na hora, menos o nome e uma foto nova, que têm o próprio Salvar. Telas que
  salvam só ao confirmar (as do admin que mexem no custo) usam a barra de rodapé da tela.
- **Links antigos:** `/settings#<seção>` e `/settings?section=<seção>` (também `tab=` e `screen=`) abrem a tela
  que guarda a seção agora (`#theme` e `#palette` → Aparência, `#push-to-talk` → Voz, `#helpers` → Dispositivos
  pareados; a lista completa está em `apps/web/src/routes/settings-screens.ts`); uma tela desconhecida volta para
  a lista. Os links de Transmitir e do pareamento abrem Dispositivos pareados.

### Estados que precisam de tela própria

Conectando, ao vivo, pausado pela fonte, cortina de privacidade, rede instável (qualidade reduzida), reconectando, encerrado, sem permissão, sala expirada, helper offline, helper desatualizado.

### Áudio no player

- **Controle de volume e mudo** em todo player, com atalhos de teclado (`M` para mudo, setas para volume quando o player está em foco).
- O volume é **lembrado por pessoa que transmite** (no `localStorage` e, se logado, no perfil), porque cada jogo e cada microfone soam diferente.
- **Multi-view: só uma transmissão com som por vez.** A que está em destaque toca o som e as outras ficam mudas. Clicar no ícone de som de outra troca o som para ela.
- Indicador de "sem áudio" quando quem transmite não ligou o áudio do app, para não parecer que o som está com defeito.
- No celular, o "toque para ativar o som" continua necessário (política de autoplay).
- **Lip sync (decisão 26, [ADR 0026](../adr/0026-lip-sync-one-msid-stream.md)):** o SFU entrega áudio e vídeo em streams msid diferentes, e o áudio chega 72 ms atrasado. O player junta os dois num só stream msid (ajuste do SDP antes do `setRemoteDescription`), o que deixa a diferença em −5 ms e custa cerca de 60 ms de latência no vídeo. ~~Uma opção por sala, "menor latência", pode pular isso para jogos.~~ A opção "menor latência" foi removida em 2026-10-27: não era necessária e expôs um bug ao puxar o stream de novo.

### Avisos sonoros

**Decidido:** os avisos são **sons dentro do app**, opcionais e desligáveis. Não haverá notificação push nem notificação do sistema na v1.

| Evento | Som | Padrão |
|---|---|---|
| Alguém começou a transmitir na sala em que você está | Curto e suave | Ligado |
| Abriu vaga na transmissão que você esperava na fila | Destacado (você tem 30 s para aceitar) | Ligado |
| Alguém começou a assistir à sua transmissão | Discreto | Desligado |
| Sua transmissão caiu ou a rede está instável | De alerta | Ligado |

- Cada aviso pode ser ligado ou desligado nas configurações, e há um "silenciar todos".
- Os sons só tocam com a aba aberta (inclusive em segundo plano) e depois de a pessoa já ter interagido com a página, por causa da política de autoplay.
- Sempre acompanhados de um aviso visual (toast), para quem estiver com o som desligado.
- O helper usa os mesmos sons para os próprios avisos (começou, parou, rede instável), com a mesma opção de desligar.
- O webhook do Discord ([13](#13-recursos-opcionais)) continua como opção à parte, desligada por padrão.

### Celular

- Só assistir. Layout responsivo, tela cheia, orientação horizontal.
- PWA instalável, com manter a tela acordada (Wake Lock, e o truque de vídeo em loop que o `app-share` já usa para navegadores sem Wake Lock).
- "Toque para ativar o som" (política de autoplay dos navegadores).
- Camada média ou baixa automática em redes móveis.

### Design: identidade visual hfps

**Decidido:** o Openlive usa a identidade de apps do Henrique (hfps), descrita em skills de agente dele:

| Skill | Cobre |
|---|---|
| `hfps-app-ui` | A interface web: shadcn/ui, tokens, tipografia, densidade, temas, layout |
| `hfps-repo-assets` | Ícone do app, favicon, ícones do PWA, social preview do GitHub, cabeçalho do README |
| `shadcn` | Regras gerais do shadcn, que a `hfps-app-ui` pede para carregar junto |

As skills não ficam no repositório. O que o código segue delas está no [README da web](../../apps/web/README.md) (design system) e nos próprios componentes.

Decisões fixas que vêm da identidade (seguidas como estão):

| Área | Regra |
|---|---|
| Base | shadcn/ui estilo **`radix-vega`**, base `radix`, com o `components.json` da skill |
| Paleta | Base **olive** com os tokens OKLCH do `theme.css` da skill. Destaque em `--primary` (verde oliva) |
| Fonte | **Inter** em tudo. Mono do sistema para ids, códigos de sala, versões, bitrate e fps |
| Ícones | **Phosphor** (`@phosphor-icons/react`) |
| Raio | `--radius: 0.75rem`, cards `rounded-xl`, controles `rounded-md` |
| Tema | **Segue o sistema**, com menu Claro, Escuro e Sistema. Isso substitui o "escuro por padrão" que constava antes neste plano |
| Tipografia | A escala da skill, sem nada abaixo de 12 px. Caixa alta só no `eyebrow` |
| Superfícies | Layout *inset*: barra superior e lateral sobre `--background`, conteúdo numa superfície `--card` única |
| Cores de estado | Só tokens: ok e ativo = `primary`, atenção e pausado = `warning`, falha = `destructive`, parado = `muted-foreground`. Nunca cores cruas do Tailwind |
| Contraste | WCAG AA nos dois temas, com os valores ajustados da skill |
| Verificação | 390, 1024, 1280 e 1440 px, nos dois temas, antes de dar uma tela por pronta |

Como a identidade se aplica às telas do Openlive (a skill foi escrita para ferramentas com muitos dados, como dashboards, então algumas telas são adaptações):

| Tela ou elemento | Aplicação |
|---|---|
| Página da sala | Layout *inset* da skill. A grade de transmissões é a superfície `--card`, com um card por stream |
| Card de transmissão | Miniatura, nome da pessoa (15–16 px), meta em mono 13 px (`1440p60 · 12 Mbps`), vagas (`4/6`) com `tabular-nums` |
| Lista de membros e de quem assiste | Linhas de cerca de 56 px, nome mais meta, como as listas da skill |
| Painel do admin e onboarding | Faixa de resumo da skill para os números (uso do mês, horas lotadas que cabem), calculadora em cards |
| **Player** | Exceção: a área do vídeo é sempre preta, em qualquer tema, porque o vídeo é o conteúdo. Controles sobre o vídeo em overlay escuro, com os mesmos ícones Phosphor e a mesma tipografia |
| Indicador "ao vivo" | Pela regra de estados, ativo = `primary` (oliva). Ver a pergunta em aberto sobre usar vermelho |
| Estados (pausado, reconectando, lotado) | `warning` para pausado e lotado, `destructive` para falha, `muted-foreground` para encerrado |
| Helper | O ícone da bandeja deriva do glifo do app: versão monocromática (no macOS, imagem *template*) e uma variante "ao vivo" |

Outros:
- Interface em **inglês por padrão**, com **pt-BR** como localização opcional desde a v1 (ver [19.1](#191-idioma-do-código-e-localização)). Os exemplos de texto em português neste plano são só ilustração.
- Acessibilidade: navegação por teclado, foco visível só com teclado, contraste e rótulos, como pede a skill.
- **Ícone e social preview** seguem a receita da `hfps-repo-assets` (quadrado oliva com glifo branco, variante clara, PNGs, favicon, ícones do PWA com `--site`). Ideia de glifo a testar: uma tela com ondas de transmissão, com a pilha de opacidades da receita para "vários espectadores". Precisa ser legível a 16 px.

### Reaproveitamento do `app-share`

| Do `app-share` | Uso no Openlive |
|---|---|
| `viewer/watchdog.js`: travamento detectado por `framesDecoded`, com backoff | Reconexão automática do espectador |
| Overlay de estatísticas (fps, kbps) | "Stats para nerds" |
| Estado `paused` quando a faixa fica `muted` | Card e player com estado pausado |
| `keep-awake.js` + vídeo em loop | Tela acordada no celular |
| PWA, service worker e manifest | Viewer instalável |
| `presets.js`: qualidade lembrada por nome da fonte | Presets lembrados por fonte |
| Preferência por H.264 para celulares | Política de codec padrão |
| Códigos de fechamento de WebSocket e `PROTOCOL.md` como contrato | Mesma prática no Openlive |
| Helper em Swift com permissões do macOS | Base para o sidecar `macos-capture` |
| `CONTROL.md` (controlar a máquina pelo aparelho) | Ideia para uma fase futura ("pedir controle") |

---

## 11. Backend: Worker, Durable Objects, D1

### Um Worker só

Um Worker com **Static Assets** serve a SPA e executa a API. Rotas `/api/*` e `/ws/*` rodam o código, o resto cai no `index.html`.

### Rotas REST (principais)

Paths, parâmetros e comentários em inglês (ver [19.1](#191-idioma-do-código-e-localização)):

```
GET    /api/me                        PATCH /api/me                → profile, locale
POST   /api/auth/discord/start        → redirects to Discord
GET    /api/auth/discord/callback
POST   /api/auth/email/start          → sends the magic link
GET    /api/auth/email/verify         → consumes the magic link token
POST   /api/auth/logout

GET    /api/spaces                    POST /api/spaces
GET    /api/spaces/:id                PATCH/DELETE /api/spaces/:id
GET    /api/spaces/:id/members        PATCH/DELETE /api/spaces/:id/members/:userId
POST   /api/spaces/:id/invites        DELETE /api/invites/:id
POST   /api/invites/:token/accept
GET    /api/spaces/:id/join-requests  POST /api/join-requests/:id/approve|reject
GET    /api/rooms/:id/access          PUT/DELETE /api/rooms/:id/access/:userId   → per-room view/stream grants
GET    /api/spaces/:id/audit

GET    /api/admin/settings            PATCH /api/admin/settings   → platform ceilings (platform admin)
GET    /api/admin/usage               → usage per space

GET    /api/spaces/:id/rooms          POST /api/spaces/:id/rooms
PATCH  /api/rooms/:id                 DELETE /api/rooms/:id
POST   /api/rooms/quick               → creates a quick room, returns its code
POST   /api/rooms/join                → joins by code (and password)

POST   /api/devices/code              → helper requests a pairing code
POST   /api/devices/confirm           → signed-in user confirms the pairing
POST   /api/devices/token             → helper exchanges the code for a device token
GET    /api/devices                   DELETE /api/devices/:id

POST   /api/rtc/rooms/:id/publish     → creates an SFU publishing session (helper)
POST   /api/rtc/rooms/:id/subscribe   → checks the viewer slot (slotId), pulls on the viewer's SFU session
POST   /api/rtc/sessions/:sid/renegotiate
POST   /api/rtc/sessions/:sid/close   → also accepts sendBeacon on pagehide
GET    /api/rtc/turn                  → short-lived TURN credentials

GET    /api/helper/latest             → version manifest per OS and architecture

PUT    /api/streams/:id/thumbnail     → helper uploads the latest snapshot
GET    /api/streams/:id/thumbnail     → requires permission to watch the stream
```

### Proxy do SFU

O Worker guarda o token da aplicação no SFU e é o **único** que fala com a API do Realtime. Antes de cada chamada:
1. Verifica sessão ou token de dispositivo.
2. Verifica a permissão com `can()` (papel no space, `room_access`, sala ativa). Publicar exige a permissão de transmitir.
3. Verifica limites (transmissões, bitrate) e, para assinar, confere a **vaga de espectador** no `RoomDO` (ver [6.4.6](#646-limite-de-espectadores)). A vaga é pedida antes pelo WebSocket (`slot.request`), e o `slotId` vem na chamada.
4. Faz a chamada, registra no `RoomDO` e devolve só o necessário. O `RoomDO` guarda os `sessionId`s do Realtime que cria, para conferir a saída real por space ([15](#15-custos-free-tier-e-freios)).

Fluxo do espectador (Fase 0, decisões 25 e 31):
- **Antes do clique:** a página da sala cria **uma sessão no SFU por espectador e por sala** e conecta o DTLS enquanto mostra a grade ([8.4](#84-latência)).
- **No clique:** `slot.request` no WebSocket, depois `subscribe` com o `slotId`, que puxa a faixa na sessão já conectada.
- **Saída limpa** ([relatório](../phase0-report.md) §3, mudança 4): `pc.close()` no `pagehide`, mais um `sendBeacon` para o Worker, que chama `tracks/close` com `force: true`. A API do SFU não tem "fechar sessão". Uma aba que some sem isso custa de 10 a 15 s a mais da camada.

Limite do SFU a respeitar (**confirmado**): **50 requisições por segundo por sessão**, e de 1 a 4 faixas por requisição. Mutações de uma mesma sessão devem ser **serializadas**, e o resultado de cada item deve ser conferido antes de tentar de novo.

Comportamentos do SFU a tratar (**confirmado**):
- Uma faixa que não recebe pacotes é coletada como lixo. É preciso restaurar a publicação e refazer as assinaturas.
- Ao perder a conectividade WebRTC, há uma janela de **30 s** para reaproveitar a sessão. Depois disso, criar uma nova.
- Fechar os recursos ao terminar (com `tracks/close` e `force: true`).
- `status: active` não quer dizer que a mídia está passando. Erros chegam em três níveis (HTTP, corpo e por faixa). URLs de TURN na porta 53 são removidas para navegadores (Fase 0, P1).

### WebSocket da sala (`RoomDO`)

Usa a **WebSocket Hibernation API** (o DO não fica cobrando tempo enquanto só mantém conexões abertas).

**O contrato é o [`docs/PROTOCOL.md`](../PROTOCOL.md)** (protocolo 1.0). As tabelas abaixo resumem as mensagens, com os nomes de lá. Em caso de diferença, vale o `PROTOCOL.md`.

Cliente para a sala:

| Mensagem | Efeito |
|---|---|
| `hello { protocol, client: "web"\|"helper", deviceId? }` | Entra na sala |
| `stream.announce { source, preset, sfuSessionId, tracks }` | (helper) Anuncia um stream publicado |
| `stream.update { streamId, paused?, preset? }` | (helper) Pausado, cortina ou novo preset |
| `stream.end { streamId }` | (helper) Fim |
| `slot.request { streamId }` / `slot.renew { slotId }` / `slot.release { slotId }` | (web) Pede a vaga para assistir, renova o aluguel (a cada 10 s, aluguel de 30 s) e libera. Antes eram `watch` / `unwatch` (decisão 31, [ADR 0031](../adr/0031-viewer-slots-as-websocket-leases.md)) |
| `queue.join { streamId }` / `queue.accept { offerId }` / `queue.leave { streamId }` | (web) Fila de uma transmissão lotada e aceite da vaga oferecida |
| `chat.send { channel, text }` | (opcional) |
| `ping` | Mantém a conexão |

Sala para o cliente:

| Mensagem | Quando |
|---|---|
| `welcome { you, members, streams, settings }` | Após o `hello` |
| `member.joined` / `member.left` | Presença |
| `stream.started` / `stream.updated` / `stream.ended` | Ciclo de vida dos streams |
| `viewers { streamId, users, limit }` | Quem assiste e quantas vagas existem |
| `slot.granted` / `slot.renewed` / `slot.released { reason }` | Vaga concedida, aluguel renovado, vaga liberada |
| `error viewer_limit_reached { limit, used }` | Transmissão lotada (substitui o antigo `stream.full`) |
| `queue.position { position, length }` / `queue.offer { offerId, expiresAt }` / `queue.left { reason }` | Posição na fila, vaga oferecida por 30 s (substitui o antigo `queue.slot`), saída da fila |
| `permissions.changed { you }` | Papel ou permissões da própria conexão mudaram |
| `room.expiring { at }` / `room.closed { reason }` | Expiração |
| `chat.message` | (opcional) |

Códigos de fechamento, no estilo do `app-share`:

| Código | Significado |
|---|---|
| 4001 | Não autenticado ou sessão expirada |
| 4002 | Substituído por uma conexão mais nova do mesmo cliente |
| 4003 | Sem permissão para esta sala |
| 4004 | Removido por um admin |
| 4005 | Sala encerrada ou expirada |
| 4006 | Versão de protocolo não suportada |

### UserHubDO

- Uma instância por usuário.
- Conexões: as abas web do usuário e os helpers pareados.
- Repassa comandos da web para o helper certo, e respostas e estatísticas de volta.
- Também entrega os avisos do usuário (por exemplo, "Fulano começou a transmitir na sala X"), que a web transforma em som e toast.

### Tarefas agendadas (Cron Triggers)

- Varrer salas rápidas expiradas e convites vencidos.
- Consolidar `usage_daily` e alertar quando o consumo do mês passar de 70% e 90% da cota.
- Limpar miniaturas antigas no R2.

---

## 12. Protocolo e contrato

- Um pacote `packages/protocol` com **JSON Schema** de todas as mensagens (WebSocket e REST), gerando tipos **TypeScript** (web, Worker) e **Go** (helper).
- Um `docs/PROTOCOL.md` legível, que é o **contrato**: muda-se o documento antes de mudar o código, como no `app-share`.
- Versão de protocolo explícita em todo `hello`.
- Mudanças só aditivas dentro de uma versão principal.

---

## 13. Recursos opcionais

Todos atrás de **feature flags** por space, desligados por padrão.

*Atualizado em 2026-10-28:* voz (V1), chat de texto (T1) e câmeras (V2) estão prontos e deixaram de ser "opcionais porque o Discord já cobre". Continuam sendo **recursos da sala** (cada sala escolhe transmissão, voz e/ou texto), mas agora fazem parte do produto, que é uma alternativa privada ao Discord ([ADR 0041](../adr/0041-private-alternative-to-discord.md)).

### Chat de texto

- **Detalhado em [PLANO-VOZ-TEXTO-E-CAMERA.md](implementados/PLANO-VOZ-TEXTO-E-CAMERA.md) §11** (2026-10-27), junto com os **recursos da sala**: cada sala escolhe transmissão, voz e/ou texto (pelo menos um).

- Canais por sala, guardados no SQLite do `RoomDO`, entregues pelo mesmo WebSocket.
- Retenção configurável. Em salas rápidas, o chat some junto com a sala.
- Emojis e menções. Anexos no R2 numa fase posterior.
- **Pronto (T1, #56):** mensagens no SQLite do `RoomDO`, editar e apagar, menções, não lidas, links, retenção por sala (sem histórico, 7, 30 ou 90 dias).

### Voz

- Faixas de áudio Opus no mesmo SFU, com cancelamento de eco do navegador, push-to-talk ou detecção de voz.
- O custo é desprezível (cerca de 30 MB por hora por ouvinte; o medidor conta 32 kbps por microfone puxado, #54).
- **Pronta (V1, #54 e #55):** entrar e sair, mute, deafen, push-to-talk, dispositivos, volume por pessoa, indicador de fala, mute e remoção pelo owner e admin, até 12 pessoas por padrão. Câmeras na voz prontas na V2 (#57). Falta a V3: abaixar a transmissão quando alguém fala e sons de entrar e sair.
- **Detalhado em [PLANO-VOZ-TEXTO-E-CAMERA.md](implementados/PLANO-VOZ-TEXTO-E-CAMERA.md)** (2026-10-27): voz por sala com mute, deafen e push-to-talk, e câmera opcional. Prioridade secundária, depois da Fase 5.

### Integração com o Discord

- Webhook opcional por space: "🔴 Fulano está ao vivo na sala Jogatina", com o link. Útil enquanto o grupo ainda está no Discord.

### Pedir controle (futuro)

- Um espectador pede para controlar a tela, e quem transmite aprova (ideia do `CONTROL.md` do `app-share`). Exige cuidado extra de segurança. Bem depois.
- **Detalhado em [PLANO-CONTROLE-REMOTO.md](PLANO-CONTROLE-REMOTO.md)** (2026-10-27): mouse e, opcionalmente, teclado pelo portal RemoteDesktop no Linux, com aceite por pessoa e sessão, atalho de pânico e indicador visível. Fase 6.

---

## 14. Segurança e privacidade

### Ameaças e mitigação

| Ameaça | Mitigação |
|---|---|
| Alguém de fora entra numa sala | Login obrigatório, papéis por space, convites com hash, validade e limite de usos, códigos de sala rápida com senha opcional e limite de tentativas |
| Alguém assina uma transmissão sem permissão | Toda assinatura passa pelo Worker, que verifica o papel. Ids de sessão e de faixa não são credenciais |
| Alguém vê a miniatura de uma tela sem permissão | Bucket R2 privado, miniatura servida só pelo Worker com a permissão de assistir, exclusão ao fim do stream. Miniaturas do seletor de fontes nunca saem das sessões da própria pessoa ([6.4.9](#649-miniaturas)) |
| Vazamento do segredo do SFU ou TURN | Só no Worker, como secrets. TURN com credenciais curtas por sessão |
| Roubo do token do helper | Guardado no cofre do SO, revogável, só como hash no servidor |
| Ataque local ao helper | Nenhuma porta aberta, só conexão de saída |
| Binário adulterado | Checksums e assinaturas publicados, verificação no auto-update, opção de compilar do código-fonte |
| Transmitir algo sem querer | Indicador "ao vivo" sempre visível, cortina de privacidade, exclusão de notificações, confirmação antes de transmitir a tela inteira |
| XSS e CSRF na web | CSP rígida, cookies `HttpOnly`, verificação de `Origin`, validação Zod em todas as entradas |
| Abuso (spam, flood) | Rate limit por usuário e por IP no Worker e no DO, limites por sala |

### Criptografia

- **Em trânsito, sempre:** WebRTC usa DTLS-SRTP em todos os trechos, e HTTPS e WSS no resto.
- **Ponta a ponta, numa fase posterior:** num SFU, o servidor decifra e reencaminha a mídia. Para que nem a Cloudflare veja o conteúdo, os quadros podem ser cifrados no emissor e decifrados no receptor (Insertable Streams / SFrame; o SFU encaminha a carga sem precisar entendê-la).
  - O ponto difícil é distribuir a chave **sem passar pelo servidor**. Para salas rápidas: a chave vai no **fragmento do link** (`#k=...`), que o navegador não envia ao servidor (técnica usada por Excalidraw e Jitsi). O helper recebe a chave pelo `openlive://` local.
  - Para salas fixas, gerenciar chaves entre membros (entrada, saída, rotação) é mais complexo. Avaliar MLS mais adiante.
  - Efeitos colaterais: quadros cifrados impedem alguns recursos do lado do servidor, e o custo de CPU precisa ser medido.

### Privacidade e LGPD

- Nada de vídeo é gravado ou armazenado.
- Dados mínimos: id do Discord, nome, avatar, atividade.
- Exclusão de conta apaga os dados pessoais (com período de retenção curto para o log de auditoria).
- Telemetria do helper **opt-in**, sem conteúdo de tela.

---

## 15. Custos, free tier e freios

### Realtime (confirmado na documentação)

- SFU e TURN: **US$ 0,05 por GB de saída** (da Cloudflare para os clientes).
- **1.000 GB grátis por mês, compartilhados** entre SFU e TURN.
- **O que o helper envia para a Cloudflare é grátis**, mesmo sem ninguém assistindo.
- Tráfego entre TURN e SFU não é cobrado duas vezes.
- STUN em `stun.cloudflare.com`: grátis e ilimitado.

Consumo por espectador: 8 Mbps ≈ **3,6 GB por hora**, 12 Mbps ≈ 5,4 GB, 15 Mbps ≈ 6,75 GB.

| Cenário (20 dias por mês, 2 h por dia) | Consumo | Custo |
|---|---|---|
| 1 transmite, 4 assistem, 1080p60 a 8 Mbps | ~576 GB | Grátis |
| 1 transmite, 4 assistem, a 15 Mbps | ~1.080 GB | ~US$ 4 |
| 2 transmitem, cada um visto por 3, a 8 Mbps | ~864 GB | Grátis |
| 5 transmitem, cada um visto pelos outros 4, a 8 Mbps | ~2.880 GB | ~US$ 94 |

### Resto da plataforma (a confirmar)

Workers, Durable Objects, D1 e R2 têm limites grátis generosos para este uso. Sinalização, presença e chat são mensagens pequenas, e **a mídia não passa por eles**. Os números exatos e a exigência ou não de plano pago ou cartão para usar o Realtime estão em [A confirmar](#27-a-confirmar).

O que a Fase 0 (P8) encontrou ([relatório](../phase0-report.md) §2 e §3, mudança 9):
- O Realtime **não exige plano pago**. Acima de 1.000 GB ele cobra, e nunca bloqueia.
- **E-mail:** o envio de e-mail da Cloudflare para qualquer destinatário exige o Workers Paid. Por isso o link mágico vai pelo **Resend** por padrão (decisão 34, [ADR 0034](../adr/0034-magic-link-email-through-resend.md)).
- **R2:** provavelmente exige cartão para ativar, mesmo no grátis. Ou o R2 fica opcional, ou o guia diz "cartão necessário, US$ 0 dentro do grátis" (ver [Ainda em aberto](#ainda-em-aberto)).

### Freios de custo (parte do produto, não ajuste posterior)

0. **Limite de espectadores por transmissão** (o freio principal, ver [6.4.6](#646-limite-de-espectadores)). O custo máximo de uma transmissão é previsível: vagas × bitrate × tempo.
1. **Medidor de uso:** o `RoomDO` estima a saída (bitrate × tempo × espectadores) e grava em `usage_daily`. A página de admin mostra "uso do mês: 412 de 1.000 GB".
   - **Modelo de custo da Fase 0 (decisão 27, [ADR 0027](../adr/0027-cost-model-billed-egress-overheads.md)):** a saída cobrada fica entre 1,4 e 1,6 vez o que o Chrome conta, e cada entrada curta de espectador custou cerca de 17,6 MB. Até explicar as duas coisas, a estimativa usa **~1,5 × o bitrate da camada**, mais **~15 MB por entrada de espectador** a 1080p60.
   - O uso real vem do GraphQL Analytics da Cloudflare (`callsUsageAdaptiveGroups`), por minuto, com cerca de 2 min de atraso, o que basta para o medidor quase em tempo real. O token precisa de Account Analytics: Read. O `RoomDO` guarda os `sessionId`s do Realtime que cria, para conferir a saída por space.
2. **Alertas** a 70% e 90% (na web e, opcionalmente, no Discord).
3. **Modo econômico** automático acima de 90%: teto de 1080p a 8 Mbps e camada média por padrão.
4. **Bloqueio ao fim da cota, ligado por padrão (decidido):** a 100% da cota, novas transmissões ficam bloqueadas até o mês virar, e as que estão em andamento recebem um aviso e terminam ao fim do tempo de tolerância (padrão de 10 minutos). O admin pode trocar por "só alertas" no painel.
   - **Cartão na conta (decidido em 2026-10-26, P8):** acima de 1.000 GB a Cloudflare cobra (US$ 0,05/GB) e não bloqueia, e um cartão cadastrado recebe a cobrança. Manter o cartão é aceito, desde que o app mostre os **avisos de custo dentro da própria interface** (70%, 90% e 100% da cota, mais o custo estimado acima dela). Este freio e os alertas são, portanto, obrigatórios, não opcionais.
   - A medição é uma **estimativa**. Para não ultrapassar por erro de cálculo, o bloqueio usa uma margem de segurança (por exemplo, bloqueia a 95% do estimado) e, quando possível, a estimativa é conferida com o uso real que a Cloudflare reporta (ver [A confirmar](#27-a-confirmar)).
   - O mês de cobrança segue o ciclo da conta Cloudflare, configurado no onboarding.
5. **Aba em segundo plano:** depois de 60 s, a assinatura é pausada.
6. **Espectador inativo:** depois de 2 h sem interação, "Ainda está assistindo?".
7. **Miniaturas por snapshot**, não por vídeo: o helper envia um JPEG pequeno a cada 10 s, em vez de cada card da grade assinar uma camada de vídeo.
8. AV1 quando possível, que reduz o bitrate na mesma qualidade.
9. **Freio de limites da Cloudflare (decidido em 2026-11-07, [ADR 0054](../adr/0054-limits-monitor-and-brake.md)):** depois de dois dias fora do ar por limites de Durable Objects (2026-10-28 linhas gravadas; 2026-11-07 um alarme em loop), um cron a cada 5 minutos lê os números do dia (UTC) de cada limite (e, no Workers Paid, os do mês contra o incluído), guarda o retrato no D1 e manda e-mail aos admins da plataforma uma vez por nível por dia, em 50 %, 70 % e no nível do freio.
   - Os números são **da conta Cloudflare inteira**, não só do Openlive: por isso o freio para **abaixo de 100 %** (padrão 80 %, de 50 % a 95 %, com um botão de desligar que avisa o que se perde), para não esgotar o free tier dos outros projetos da conta. No Workers Paid o admin escolhe o orçamento: a mesma fração do incluído no mês e/ou um teto de excedente em US$ por dia.
   - Acionado, o Worker recusa tudo o que acordaria um Durable Object (sockets e as rotas da API que chamam objetos) com o mesmo 503 / 1013 de quando a Cloudflare recusa, com o motivo `limits_brake`; os objetos acordados fecham os sockets e apagam o alarme (alarmes rodam sem o Worker). Login e painel de admin continuam funcionando.
   - Libera sozinho às 00:00 UTC (ou na virada do mês, no orçamento mensal do Paid); o admin libera ou aciona à mão no painel.
10. **Disjuntor em cada Durable Object** ([ADR 0053](../adr/0053-durable-object-circuit-breaker.md)): cada `RoomDO`, `SpaceDO` e `UserHubDO` conta em memória, por minuto e por hora, os alarmes, as chamadas (fetch e RPC) e as mensagens que recebe. Muito acima do uso real (por exemplo, mais de 120 alarmes num minuto), o objeto para por 10 minutos: apaga o alarme, recusa tudo e registra um log e uma métrica, uma vez por disparo. Um socket que manda mensagens demais é fechado sozinho. Nasceu dos incidentes de 2026-10-28 e 2026-11-07, em que um único objeto derrubou a instância por um dia.
11. **Teto de transmissões ao vivo na instância (decidido em 2026-12-03, [ADR 0056](../adr/0056-instance-live-stream-cap.md)):** a saída do Realtime não tem teto de gasto na Cloudflare (o Spend Management cobre só Workers e Durable Objects), e os limites por sala e o orçamento do mês não limitam quantas transmissões estão no ar ao mesmo tempo. Uma transmissão lotada custa cerca de 101 GB por hora (~US$ 5/h acima do incluído), uma sala lotada ~US$ 25/h.
    - Configuração opcional do admin da plataforma, **desligada por padrão**: o máximo de transmissões ao vivo ao mesmo tempo na instância inteira (inteiro ≥ 1, ou nenhum teto). No teto, um novo "entrar ao vivo" (helper ou navegador) é recusado com `instance_stream_limit_reached`; **as transmissões já no ar nunca são encerradas por ele**, nem quando o admin baixa o teto.
    - A contagem reusa `stream_starts`, que a sala já grava ao anunciar a transmissão: ganhou `ended_at` e `seen_at`. O flush do medidor da sala (a cada 5 min enquanto há transmissão, e no fim de uma) marca as que terminaram e, só com o teto ligado, renova `seen_at` das que estão no ar. Conta como ao vivo a linha sem `ended_at` vista nos últimos 15 min, o que descarta transmissões que terminaram sem parada limpa. Cada go-live com o teto ligado faz uma consulta ao D1 num índice parcial; nenhum Durable Object novo, e com o teto desligado nada é escrito por tick.
    - O teto é aproximado: a transmissão conta a partir do `stream.announce` (até 60 s depois do publish), então go-lives no mesmo minuto podem passar juntos. O painel de admin mostra "N de M ao vivo" (`GET /api/admin/overview`, `liveStreams`).

### 15.1 Onboarding do admin e calculadora de custo

Na primeira vez que a instância sobe, quem a implantou passa por um assistente. O objetivo é que o admin **entenda claramente** como cada escolha consome a cota, antes de convidar alguém.

Passos:

1. **Conta de admin:** o primeiro login (Discord ou e-mail) vira o admin da plataforma. Um código de instalação, mostrado no terminal no deploy, impede que outra pessoa chegue antes.
2. **Verificações:** o assistente testa se os secrets estão configurados (Discord, e-mail, Realtime SFU e TURN) e se o D1 e o R2 respondem. Cada item mostra ✅ ou o que falta, com o link do guia.
3. **Qualidade e vagas:** o admin escolhe o teto da plataforma:
   - resolução e fps máximos (padrão 1440p60);
   - bitrate máximo (padrão 12 Mbps para 1440p60);
   - espectadores por transmissão (padrão 6);
   - transmissões simultâneas por sala.
4. **Calculadora ao vivo:** à medida que o admin mexe nos valores, a tela mostra:
   - custo de **uma hora de transmissão lotada** (por exemplo, 6 vagas × 12 Mbps ≈ 32 GB por hora);
   - **quantas horas lotadas cabem** na cota grátis (≈ 31 horas por mês nesse exemplo);
   - um cenário típico editável ("2 transmissões por noite, 2 h cada, 4 espectadores, 20 noites") com o total do mês e o custo acima da cota;
   - uma comparação lado a lado com dois perfis de referência ("Econômico: 1080p60, 8 Mbps, 4 vagas" e "Máximo: 1440p60, 12 Mbps, 6 vagas").
5. **Fim da cota:** bloquear novas transmissões (padrão) ou só alertar, e o dia em que o ciclo da conta vira.
6. **Primeiro space e convites:** cria o space do grupo e gera os primeiros links de convite.

Tudo o que é escolhido no onboarding pode ser mudado depois no painel do admin, que mostra a mesma calculadora ao lado do uso real do mês.

A calculadora usa a mesma fórmula da medição (vagas × bitrate × tempo, em GB de saída), para que a estimativa do onboarding e o medidor do mês nunca discordem. Desde a Fase 0, essa fórmula inclui as folgas da decisão 27 (~1,5 × o bitrate da camada e ~15 MB por entrada) e, se a Fase 2 escolher puxar antes as transmissões visíveis na camada `q`, o custo desse pré-carregamento ([8.4](#84-latência)).

---

## 16. Observabilidade

- **Espectador:** `getStats()` a cada segundo (fps, bitrate, perdas, jitter, congelamentos, RTT). Overlay "stats para nerds" e envio agregado a cada 30 s.
- **Helper:** fps capturado e enviado, bitrate alvo e real, carga do encoder, CPU e GPU, perdas e RTT pelo RTCP.
- **Servidor:** Workers Logs com `X-Request-Id` correlacionado, métricas no **Analytics Engine** (streams, espectadores, minutos, erros, tempo até o primeiro quadro).
- **Métricas que importam:** tempo até o primeiro quadro (meta: menos de 1 s), latência ponta a ponta, congelamentos por hora, taxa de queda de stream e uso de banda.
- Página de status do space para admins.

---

## 17. Distribuição e implantação

### 17.1 Implantação self-host (decidido: self-host primeiro)

Cada grupo implanta o Openlive na **própria conta Cloudflare**. Assim cada instância tem a própria cota grátis de 1.000 GB do Realtime, e quem mantém o projeto não paga a banda de ninguém.

O guia de implantação precisa levar alguém sem experiência com Cloudflare do zero a uma instância funcionando:

1. Criar a conta Cloudflare (e, se necessário, ativar o plano ou o método de pagamento que o Realtime exigir, ver [A confirmar](#27-a-confirmar)).
2. Criar um app no **Realtime** (SFU) e uma chave de **TURN**.
3. Criar um app OAuth no **Discord** (com a URL de callback da instância, `https://<instância>/api/auth/discord/callback`).
4. Configurar o provedor de **e-mail**: o **Resend** por padrão (decisão 34), com uma API key só de envio e um domínio verificado no Resend para enviar a qualquer pessoa.
5. Rodar um script de setup (`pnpm setup`) que cria o D1 e o R2, aplica as migrations, grava os secrets com o Wrangler e faz o deploy.
   - **Secrets antes do tráfego** ([relatório](../phase0-report.md) §3, mudança 10): os secrets vão no primeiro upload, ou com `wrangler versions`, antes de rotear tráfego, para que as primeiras requisições não caiam numa versão sem eles.
   - O R2 pode exigir cartão para ser ativado (ver [15](#15-custos-free-tier-e-freios)).
6. Abrir a instância e seguir o [onboarding do admin](#151-onboarding-do-admin-e-calculadora-de-custo).

Objetivos:
- Domínio próprio opcional (o padrão é o `*.workers.dev`). A instância do Henrique usa um subdomínio do domínio dele, aqui escrito **`openlive.example.com`** (decisão 33, ver [19](#19-repositório-e-ferramentas)).
- Avaliar um botão "Deploy to Cloudflare" no README, se o recurso atender aos passos acima (ver [A confirmar](#27-a-confirmar)). **Fase 0 (P8):** o botão não atende bem a monorepos e não cria apps do Realtime, então o **`pnpm setup`** é o caminho principal.
- **Atualizar uma instância** = `git pull` + `pnpm deploy`, com migrations automáticas e notas de versão.
- O helper aponta para a instância do grupo: o endereço vem no pareamento, então o mesmo binário serve a qualquer instância.
- **Backup: fora do escopo (decidido).** O Openlive não terá backup próprio. O que existir no D1 (spaces, convites, permissões) é fácil de recriar, e nada de vídeo é guardado. A única proteção é a restauração para um ponto no tempo que o D1 já oferece (Time Travel), mencionada no guia com o comando de restauração.

### 17.2 Distribuição do helper

| Canal | Detalhes |
|---|---|
| **Binários oficiais** | GitHub Releases ou R2, para Windows (x64, arm64), macOS (arm64, x64) e Linux (x64, arm64), com checksums e assinatura |
| **Compilar do código-fonte** | `make build` documentado por SO, com dependências listadas (GStreamer, toolchain Swift no macOS). Mais simples no Linux e no macOS. No Windows exige o toolchain do GStreamer |
| **Gerenciadores (depois)** | Homebrew tap, winget, Flatpak (combina bem com o portal do Wayland), AUR |

Assinatura de código:
- **Windows:** sem certificado, o SmartScreen avisa na primeira execução. Aceitável para o grupo, e avaliar um certificado para os builds oficiais.
- **macOS:** sem Developer ID e notarização, o Gatekeeper bloqueia o primeiro uso e a permissão de Gravação de Tela pode ser pedida de novo após cada build. Para o grupo, documentar como liberar. Para os builds oficiais, Apple Developer Program (pago).
- **Linux:** sem exigência.

### 17.3 Licença (decidido: AGPL-3.0)

- **AGPL-3.0** em todo o projeto (web, Worker e helper). Qualquer um pode usar e implantar. Quem oferecer uma versão modificada como serviço precisa publicar o código.
- **Contribuições externas:** é preciso uma política de contribuição. Opções: um **CLA** (acordo de licença de contribuidor), aceitar só contribuições com cessão de direitos, ou o **DCO** (`Signed-off-by`, sem cessão). Decidir antes de o repositório ficar público, porque é difícil aplicar depois.
  - **Decidido em 2026-10-28: DCO, sem CLA** (decisão 37, [ADR 0042](../adr/0042-contributions-under-the-dco.md)). Cada commit de um PR leva `Signed-off-by` (`git commit -s`), conferido por um workflow no CI. Quem contribui mantém os direitos e licencia em AGPL-3.0, que fica sendo a licença do projeto inteiro.
- **Dependências:** a AGPL é compatível com dependências MIT, Apache-2.0 e LGPL. GStreamer é LGPL (ligação dinâmica). Plugins como o x264 são GPL, compatível com a AGPL, mas confira cada binário empacotado.
- Arquivo `LICENSE`, cabeçalho de licença nos arquivos e uma seção no README explicando o que a AGPL significa para quem implanta.

---

## 18. Preparado para crescer

O que já fica pronto desde o início para não precisar refazer:

- **Multi-tenant:** `space_id` em todos os dados de domínio, quotas e limites por space em `settings_json` e `plan`.
- **Admin global:** listagem de spaces, uso e abuso, sem acesso a conteúdo (que não existe, porque nada é gravado).
- **Moderação:** denúncias, bloqueio de usuários, termos de uso e política de privacidade.
- **Audiências grandes:** o SFU não tem um teto fixo de faixas por sessão (**confirmado**: os limites práticos vêm da capacidade dos endpoints e das conexões), mas para 1 transmissor com centenas de espectadores o custo de saída manda. Avaliar então o Cloudflare Stream (WHIP/WHEP), com outro modelo de preço.
- **Login:** além de Discord e e-mail, outros provedores, sem mudar o modelo (`identities`).
- **Apps móveis nativos:** para transmitir do celular (no iOS, uma extensão de broadcast com ReplayKit).

---

## 19. Repositório e ferramentas

**Decidido:** repositório novo, `openlive`, **privado durante a Fase 0** (para experimentar e descartar à vontade) e **público depois**, com `LICENSE` AGPL-3.0, README, guia de self-host e a política de contribuição (ver [17.3](#173-licença-decidido-agpl-30)) já definidos.

```
openlive/
  apps/
    web/              React + Vite + shadcn (src/locales/en, src/locales/pt-BR)
    api/              Worker (Hono), RoomDO, UserHubDO, wrangler.jsonc, D1 migrations
  helper/             Go module (cmd/, internal/)
  helper/macos-capture/  Swift sidecar package
  packages/
    protocol/         JSON Schema + generated TS and Go types (incl. error codes)
    ui/               shared components (if needed)
  docs/
    PROTOCOL.md
    adr/              architecture decision records
  .github/workflows/  CI and releases
```

- **pnpm workspaces** para a parte TS. Módulo Go independente.
- **Wrangler** para dev local (`wrangler dev`), migrations do D1 e deploy, já que o projeto terá `wrangler.jsonc`.
- Ambientes: `dev` (local), `preview` (por PR) e `prod`, cada um com seu D1, R2 e app do Realtime.
- **Domínio (decisão 33, [ADR 0033](../adr/0033-domain-of-the-maintainers-instance.md)):** a instância do Henrique fica num subdomínio de um domínio que ele já tem na Cloudflare (aqui, **`openlive.example.com`**). O nome continua Openlive.
  - Callback do Discord em produção: `https://openlive.example.com/api/auth/discord/callback`. Em dev local: `http://localhost:5179/api/auth/discord/callback`, pelo proxy do Vite.
  - Remetente do link mágico sugerido: `login@openlive.example.com` ou `no-reply@example.com`, depois de verificar o domínio no Resend.
- Secrets: `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `SESSION_SECRET`, `REALTIME_APP_ID`, `REALTIME_APP_TOKEN`, `TURN_KEY_ID`, `TURN_KEY_TOKEN`, `RESEND_API_KEY` (decisão 34), `HELPER_UPDATE_SIGNING_PUBKEY` (a chave privada de assinatura fica só no CI).
- Lint e formatação: ESLint + Prettier (TS), `gofmt` + `golangci-lint` (Go), SwiftFormat (Swift).
- ADRs para cada decisão grande (por exemplo: SFU em vez de P2P, Go no helper, GStreamer em vez de FFmpeg).

### 19.1 Idioma do código e localização

**Decidido: todo o código é em inglês. A interface é em inglês por padrão, com português (pt-BR) como localização opcional.**

Este plano continua em português, mas tudo o que entra no repositório segue as regras abaixo. Onde o plano mostra exemplos de textos da interface em português ("Transmissão lotada (6/6)", "Fulano está ao vivo"), eles são só ilustração: o texto padrão é o equivalente em inglês, e o português vem do arquivo de tradução.

**Em inglês, sempre:**
- Identificadores: variáveis, funções, tipos, tabelas e colunas, rotas e parâmetros da API, tipos de mensagem do WebSocket, nomes de faixas e de eventos, chaves de configuração e de feature flags.
- Comentários, mensagens de log, mensagens de commit, nomes de branch, títulos e descrições de PR.
- Documentação do repositório: README, `PROTOCOL.md`, ADRs, guia de self-host, CHANGELOG.
- Códigos de erro da API (`viewer_limit_reached`, `stream_permission_required`).

**Localização da interface:**
- Idiomas: `en` (padrão e reserva de qualquer chave que falte) e `pt-BR`. A estrutura aceita outros idiomas depois, sem mudar código.
- Biblioteca de i18n na web (por exemplo `react-i18next` ou Lingui, decidir na Fase 1), com arquivos por idioma em `apps/web/src/locales/`.
- Ordem de escolha do idioma: preferência salva no perfil (`users.locale`) > idioma do navegador > `en`. Seletor de idioma nas configurações e na tela de login.
- Datas, horas, números e unidades (GB, Mbps) formatados com `Intl` conforme o idioma.
- **O servidor não devolve texto para o usuário.** A API e o `RoomDO` devolvem **códigos de erro e de evento** com parâmetros (`{ "code": "viewer_limit_reached", "limit": 6 }`), e a web traduz. Assim o backend fica todo em inglês e a tradução fica em um lugar só.
- E-mails (link mágico) e mensagens do webhook do Discord: localizados pelo idioma do usuário ou do space (`settings_json.locale`), com `en` como padrão.
- Helper: textos da bandeja, das notificações e da CLI em inglês, com `pt-BR` opcional conforme o idioma do sistema ou do perfil.
- CI: verifica que todas as chaves existem nos dois idiomas e que nenhum texto visível está fixo no código (lint de strings soltas).

---

## 20. Testes e qualidade

| Nível | O quê | Como |
|---|---|---|
| Unidade | Regras de permissão (a matriz da [6.4.4](#644-matriz-de-permissões) vira uma tabela de testes, uma linha por célula), expiração de salas, vagas de espectador, protocolo | Vitest com `@cloudflare/vitest-pool-workers`, `go test` |
| Integração | Worker + DOs + D1 | Miniflare/workerd local |
| Contrato | Mensagens válidas pelo schema nos dois lados | Testes gerados do JSON Schema |
| Ponta a ponta | Login, criar sala, transmitir, assistir | Playwright (viewer) + **helper de teste** (backend Go com padrão de teste) publicando num app Realtime de staging |
| Mídia | Tempo até o primeiro quadro, latência, congelamentos | Padrão de teste com relógio visível e medição no receptor |
| Resistência | Rede ruim (perda, jitter, banda limitada) | Simulação de rede no CI e manual |
| Duração | Transmissões de horas sem vazamento de memória | Teste noturno |
| Matriz manual | Cada SO × cada GPU × navegadores (Chrome, Firefox, Safari, iOS, Android) | Checklist por release |

---

## 21. Roteiro em fases

Cada fase tem critério de saída. Nenhuma começa sem o critério da anterior.

**Estado em 2026-10-27:** a Fase 0 no Linux terminou ([relatório](../phase0-report.md)). A Fase 1 começou pelas partes que não dependem de segredos.

### Fase 0: provas técnicas (1 a 2 semanas)

Objetivo: tirar os riscos técnicos antes de construir o produto.

Ordem das provas: P8 e P1 primeiro (validam o SFU e o custo), depois o Linux, que é o primeiro sistema do helper.

| Prova | Pergunta | Onde |
|---|---|---|
| P8 | O Realtime funciona no plano grátis sem cartão? Como ler o uso real de banda? | Conta Cloudflare |
| P1 | O pion publica no Realtime SFU via Worker e o navegador assiste? | Qualquer máquina |
| P4 | **Linux:** portal + PipeWire + VA-API ou NVENC no Wayland, a 1080p60 e 1440p60, com áudio de um app pelo PipeWire | Máquina Linux de desenvolvimento por SSH, com você na máquina para confirmar o diálogo do portal |
| P5 | Keyframe sob demanda (PLI) e mudança de bitrate em tempo real funcionam de ponta a ponta? | Máquina Linux de desenvolvimento |
| P6 | O SFU aceita simulcast, e como o espectador troca de camada? | Qualquer máquina |
| P7 | Latência real e qualidade comparadas com o Discord, lado a lado | Máquina Linux de desenvolvimento + navegador. **Comparação com o Discord cancelada** (decisão 35): o Henrique não consegue fazê-la. Valem os números do próprio Openlive (102 ms de mediana a 1080p60, 91 ms a 1440p60) |
| P2 | **Windows:** WGC + NVENC/AMF/QSV via GStreamer a 1080p60, com loopback de áudio por processo. **Movida para o início do passo do Windows na Fase 4** (decisão 32) | Máquina Windows |
| P3 | **macOS:** sidecar ScreenCaptureKit + VideoToolbox entregando quadros ao Go a 60 fps (pode ficar para o início da Fase 4) | Mac |

Critério de saída: **no Linux Wayland, 1080p60 estável a 8 Mbps e 1440p60 a 12 Mbps, latência abaixo de 300 ms, primeiro quadro em menos de 1 s, áudio do app sincronizado**. ~~P2 respondida para o Windows.~~ Se uma prova de captura falhar, aplicar o plano B (FFmpeg) naquele SO.

**Atualizado em 2026-10-27 (decisão 32):** o critério de saída **não espera mais a P2**. A P2 passa para o início do passo do Windows na Fase 4. Com isso, a Fase 0 está concluída: todos os critérios do Linux passaram, o do primeiro quadro com a mudança da decisão 25 e o do áudio com a da decisão 26 ([relatório](../phase0-report.md) §1).

No fim da Fase 0: decidir a política de contribuição (CLA), confirmar o nome e o domínio, e tornar o repositório público. O caminho até lá (implantação fácil, guia testado do zero, arquivos da comunidade, auditoria do histórico) está em [PLANO-OPEN-SOURCE.md](PLANO-OPEN-SOURCE.md), de 2026-10-27. Nome e domínio: confirmados em 2026-10-27 (Openlive, um subdomínio do domínio do Henrique, decisão 33). Faltam o CLA e a verificação de marca, e o repositório continua privado até lá.

### Fase 1: fundação

Monorepo, CI, Worker com D1 e DOs, **i18n desde o primeiro componente** (`en` e `pt-BR`, com a verificação de chaves no CI), **login pelo Discord e por e-mail**, spaces, salas fixas e rápidas, **controle de acesso completo** (papéis, matriz de permissões, convites, `room_access`, tetos da plataforma, vagas de espectador e fila com prioridade), **script de setup self-host e onboarding do admin com calculadora de custo**, **medidor de uso e bloqueio ao fim da cota**, pacote de protocolo, design system e páginas base.

Critério de saída: uma instância nova é implantada seguindo só o guia, o admin conclui o onboarding, e o grupo entra, cria um space e uma sala e se vê presente.

### Fase 2: assistir

Página da sala com grade de streams, player com todos os estados, reconexão (watchdog do `app-share`), stats para nerds, celular e PWA, tudo usando o **helper de teste**.

Critério de saída: um stream sintético é assistido de ponta a ponta no desktop e no celular.

### Fase 3: helper v1 no Linux (Wayland)

Pareamento, bandeja, controle pela web, seletor de fonte com miniaturas, presets, publicação, PLI, adaptação de bitrate, **áudio do app transmitido**, atalhos, cortina de privacidade. Empacotamento inicial para Linux (binário e, se viável, Flatpak).

Critério de saída: transmissão real com a qualidade da Fase 0, com áudio do app, controlada só pela web, a partir da máquina Linux de desenvolvimento e de um segundo compositor.

### Fase 4: Windows, depois macOS, e distribuição

**Atualizado em 2026-10-27 (decisão 32):** nova ordem dos passos, com o **Windows por último**. O título da seção fica igual para não quebrar links.

1. **macOS:** P3 primeiro (se ainda não feita), depois o sidecar em Swift, permissões de Gravação de Tela, instruções para binário sem assinatura.
2. Releases no CI, auto-update assinado, página de download e guia de compilação por SO.
3. **Windows (último passo):** começa pela **P2** (WGC + NVENC/AMF/QSV via GStreamer a 1080p60, com loopback de áudio por processo), depois o backend GStreamer como mais um `MediaBackend`, instalador, aviso do SmartScreen documentado. O Henrique quer o Windows depois de todo o resto, então este passo pode ficar para depois das fases 5 e 6.

Critério de saída: um amigo em cada SO instala sozinho e transmite.

### Fase 5: acabamento de produto

AV1, simulcast em uso, avisos sonoros e webhook do Discord, multi-view com som em uma transmissão por vez, admin do space, i18n completo, revisão de acessibilidade.

Critério de saída: o grupo usa por um mês sem bugs graves e dentro do grátis.

### Fase 6: opcionais

Chat de texto, voz, criptografia de ponta a ponta para salas rápidas, pedir controle.

### Fase 7: depois (só se decidir)

Admin global, moderação, termos e política de privacidade, assinatura de código, gerenciadores de pacotes, apps móveis.

---

## 22. Riscos

| Risco | Probabilidade | Impacto | Mitigação |
|---|---|---|---|
| Captura e codificação diferentes em cada SO e GPU | Alta | Alto | Fase 0 por SO, interface `MediaBackend`, plano B com FFmpeg, matriz de testes |
| GStreamer difícil de empacotar no Windows | Média | Médio | Empacotar o runtime junto, ou FFmpeg como plano B no Windows |
| O SFU não aceitar simulcast como esperado | Média | Médio | P6 na Fase 0. Alternativa: publicar camadas como faixas separadas. **Resolvido na P6:** uma faixa com três codificações funciona (decisão 28) |
| Consumo de banda maior que o esperado | Média | Médio | Medidor, alertas, modo econômico, limite rígido opcional |
| Wayland exigir o seletor do sistema a cada transmissão | Alta | Baixo | Documentar. Avaliar o token de restauração do portal, se disponível |
| Permissões do macOS sem assinatura de código | Alta | Baixo para o grupo, alto para quem não conhece o projeto | Documentar. Developer ID para os builds oficiais |
| Mudanças na API ou nos preços do Realtime | Baixa | Alto | Isolar a integração em um módulo, acompanhar o changelog |
| Escopo crescer (voz, chat, controle) antes da qualidade estar pronta | Alta | Alto | Feature flags e fases com critério de saída |
| Windows só no fim (decisão 32): quem usa Windows assiste pelo navegador, mas não transmite até lá, e a captura no Windows segue sem prova | Alta | Médio | `MediaBackend` sem nada exclusivo do Linux. P2 no início do passo do Windows. Plano B com FFmpeg |
| GCC do pion trava com fila de 200 ms e NACK, comum em upload doméstico com *bufferbloat* (Fase 0, P5) | Média | Alto | *Watchdog* de bitrate no helper, RTX ou histórico de feedback maior, novo teste num link real (Fase 3) |
| Saída cobrada acima do esperado: 1,4 a 1,6 vez por espectador, ~17,6 MB por entrada, cobrança alta sob congestionamento (Fase 0, P6 e P7b) | Média | Médio | Números seguros na calculadora (decisão 27), teste dedicado, conferência com o GraphQL Analytics |

---

## 23. Critérios de "parece produto"

- Do zero até assistir em **menos de 1 minuto**: login com Discord, convite, sala.
- Instalação do helper em **menos de 2 minutos**, guiada.
- O espectador **nunca** vê uma tela preta sem explicação.
- Primeiro quadro em **menos de 1 s**, sem congelamentos perceptíveis em uma rede boa.
- Quem transmite **sempre sabe** que está ao vivo e quem está assistindo.
- Funciona igual no Windows, no Mac e no Linux, e o celular assiste sem fricção.

---

## 24. Próximos passos imediatos

1. Criar o repositório privado `openlive` e os ADRs das decisões registradas na [seção 26](#26-decisões-registradas). **Feito.**
2. Executar a Fase 0: P8 e P1 primeiro (SFU e custo), depois as provas de Linux na máquina de desenvolvimento. **Feito** (ver o [relatório](../phase0-report.md)).
3. Verificar domínio e conflito de marca do nome Openlive. Domínio decidido (um subdomínio do domínio do Henrique, decisão 33). Falta a verificação de marca.
4. Fase 1: criar as contas e os segredos que ela pede (app OAuth do Discord com os redirects local e de produção, domínio verificado no Resend, token da Cloudflare para o CI).

---

## 25. Glossário

- **SFU (Selective Forwarding Unit):** servidor que recebe a mídia de quem publica e encaminha para quem assina, sem recodificar.
- **TURN:** servidor que retransmite a mídia quando a conexão direta é bloqueada por NAT ou firewall.
- **Simulcast:** publicar a mesma fonte em várias qualidades ao mesmo tempo, para cada espectador receber a que a rede dele aguenta.
- **PLI/FIR:** mensagens RTCP em que o receptor pede um keyframe.
- **GCC/TWCC:** algoritmos de estimativa de banda usados pelo WebRTC.
- **Durable Object:** instância única e nomeada com estado próprio na Cloudflare.

---

## 26. Decisões registradas

Decididas em entrevista em 2026-10-25.

| # | Tema | Decisão | Seção |
|---|---|---|---|
| 1 | Implantação | **Self-host primeiro**: cada grupo na própria conta Cloudflare, com a própria cota | [17.1](#171-implantação-self-host-decidido-self-host-primeiro) |
| 2 | Teto de qualidade | **Configurável pelo admin no onboarding**, com calculadora de custo. Padrão: 1440p60, 12 Mbps, 6 vagas | [15.1](#151-onboarding-do-admin-e-calculadora-de-custo) |
| 3 | Ordem dos sistemas | **Linux (Wayland)** primeiro, testado na máquina Linux de desenvolvimento. Depois **Windows**. **macOS** por último, mas incluído. *Substituída pela decisão 32* | [9.3](#93-backends-de-mídia-por-sistema) |
| 4 | Login | **Login próprio com Discord e e-mail** (link mágico). Cloudflare Access descartado | [6.1](#61-login-na-web) |
| 5 | Fim da cota | **Bloquear novas transmissões** por padrão | [15](#15-custos-free-tier-e-freios) |
| 6 | Licença | **AGPL-3.0** | [17.3](#173-licença-decidido-agpl-30) |
| 7 | Criptografia de ponta a ponta | **Fase posterior, opcional** por sala | [14](#14-segurança-e-privacidade) |
| 8 | Áudio | **Só do app transmitido, no helper v1**, desligado por padrão | [8.6](#86-áudio-do-app) |
| 9 | Transmissão lotada | **Fila, members com prioridade** sobre guests | [6.4.6](#646-limite-de-espectadores) |
| 10 | Nome | **Openlive** | — |
| 11 | Repositório | **Novo, privado até o fim da Fase 0**, depois público | [19](#19-repositório-e-ferramentas) |
| 12 | Convidados | **Só assistem** até que um owner, admin ou quem os convidou dê a permissão de transmitir | [6.4.5](#645-convidados-e-a-permissão-de-transmitir) |
| 13 | Limite de espectadores | Teto da plataforma, que os níveis abaixo só reduzem | [6.4.6](#646-limite-de-espectadores) |
| 14 | Identidade visual | **Identidade hfps**: skills `hfps-app-ui` (interface) e `hfps-repo-assets` (ícones e social preview) | [10](#design-identidade-visual-hfps) |
| 15 | Idioma do código | **Inglês em tudo o que entra no repositório**: identificadores, rotas, mensagens, comentários, logs, commits, PRs e documentação. Este plano segue em português | [19.1](#191-idioma-do-código-e-localização) |
| 16 | Idioma da interface | **Inglês por padrão**, **pt-BR opcional**. O servidor devolve códigos, e a web traduz | [19.1](#191-idioma-do-código-e-localização) |
| 17 | Miniaturas | Vê quem tem permissão de **assistir** àquela transmissão. As do seletor de fontes só chegam à própria pessoa e nunca são guardadas | [6.4.9](#649-miniaturas) |
| 18 | Várias instâncias | O helper pode ser pareado com várias, mas **transmite para uma por vez** | [9.5](#95-experiência-do-helper) |
| 19 | Testes no Wayland | Durante o desenvolvimento, você confirma o diálogo do portal na máquina. Automação depois | [9.3](#93-backends-de-mídia-por-sistema) |
| 20 | Upload de quem transmite | Requisito mostrado por preset, teste de upload, preset recomendado e aviso (padrão adotado, sem objeção) | [9.5](#95-experiência-do-helper) |
| 21 | Backup | **Fora do escopo.** Só o Time Travel do D1, mencionado no guia | [17.1](#171-implantação-self-host-decidido-self-host-primeiro) |
| 22 | Avisos | **Sons dentro do app**, opcionais e desligáveis, sempre com toast. Sem push nem notificação do sistema | [10](#avisos-sonoros) |
| 23 | Volume | **Controle de volume e mudo** no player, lembrado por quem transmite. No multi-view, som em uma transmissão por vez | [10](#áudio-no-player) |
| 24 | Cartão na conta Cloudflare | **Mantido**, com **avisos de custo dentro do app** obrigatórios (70%, 90%, 100% e custo acima da cota). O Realtime cobra, e não bloqueia, acima de 1.000 GB | [15](#15-custos-free-tier-e-freios) |

Decididas em 2026-10-27, depois da Fase 0. As decisões 25 a 31 vêm do [relatório da Fase 0](../phase0-report.md) §3 e do `docs/PROTOCOL.md`, aceitas pelo Henrique. As 32 a 35 são decisões dele no mesmo dia. Cada uma tem um ADR em `docs/adr/`. A decisão 37 é de 2026-10-28.

| # | Tema | Decisão | Seção |
|---|---|---|---|
| 25 | Primeiro quadro | **O espectador conecta ao SFU antes do clique**: uma sessão por espectador e por sala, DTLS pronto enquanto a grade aparece. O último passo (no clique, no *hover* ou pré-carga na camada `q`) é medido na Fase 2. [ADR 0025](../adr/0025-viewer-connects-before-click.md) | [8.4](#84-latência), [11](#proxy-do-sfu) |
| 26 | Lip sync | Áudio e vídeo **num só stream msid** no player. Custa ~60 ms de vídeo. ~~Opção por sala "menor latência" para jogos.~~ (opção removida em 2026-10-27). [ADR 0026](../adr/0026-lip-sync-one-msid-stream.md) | [10](#áudio-no-player) |
| 27 | Modelo de custo | Saída cobrada ≈ **1,5 × o bitrate da camada**, mais **~15 MB por entrada** de espectador, até explicar as duas folgas. O `RoomDO` guarda os `sessionId`s do Realtime. [ADR 0027](../adr/0027-cost-model-billed-egress-overheads.md) | [15](#15-custos-free-tier-e-freios), [15.1](#151-onboarding-do-admin-e-calculadora-de-custo) |
| 28 | Simulcast | "Automático" **no cliente**, pelo `getStats()`, começando na camada alta. Uma faixa com três codificações. `priorityOrdering: none`, `ridNotAvailable: asciibetical`. [ADR 0028](../adr/0028-client-side-simulcast-policy.md) | [8.2](#82-qualidade-e-presets) |
| 29 | Áudio no Linux | O helper captura o áudio do app pela **libpipewire**, nunca pelos elementos de áudio PipeWire do GStreamer. [ADR 0029](../adr/0029-helper-audio-through-libpipewire.md) | [9.2](#92-estrutura-interna), [9.3](#93-backends-de-mídia-por-sistema) |
| 30 | Keyframes | **Todo PLI/FIR força um IDR** (com limite de taxa), VBV fixo, GOP mais longo ou *intra refresh*. [ADR 0030](../adr/0030-keyframe-on-every-pli.md) | [8.4](#84-latência), [9.2](#92-estrutura-interna) |
| 31 | Vagas de espectador | A vaga é um **aluguel no WebSocket** (`slot.request` / `slot.renew` / `slot.release`, fila em `queue.*`), no lugar de `watch` / `unwatch`. O contrato é o `docs/PROTOCOL.md`. [ADR 0031](../adr/0031-viewer-slots-as-websocket-leases.md) | [11](#websocket-da-sala-roomdo) |
| 32 | Ordem dos sistemas | **Windows por último**, depois de todo o resto: só mais um backend. A Fase 0 não espera a P2, que vai para o início do passo do Windows na Fase 4. Ordem: Linux, macOS, Windows. Substitui a decisão 3. [ADR 0032](../adr/0032-windows-helper-backend-last.md) | [9.3](#93-backends-de-mídia-por-sistema), [21](#21-roteiro-em-fases) |
| 33 | Domínio | Um **subdomínio do domínio do Henrique** na conta Cloudflare dele (aqui, `openlive.example.com`). O nome continua **Openlive**. [ADR 0033](../adr/0033-domain-of-the-maintainers-instance.md) | [17.1](#171-implantação-self-host-decidido-self-host-primeiro), [19](#19-repositório-e-ferramentas) |
| 34 | E-mail | Link mágico pelo **Resend** por padrão (o e-mail da Cloudflare exige o Workers Paid). [ADR 0034](../adr/0034-magic-link-email-through-resend.md) | [15](#15-custos-free-tier-e-freios), [17.1](#171-implantação-self-host-decidido-self-host-primeiro) |
| 35 | Comparação com o Discord (P7) | **Cancelada**: o Henrique não consegue fazê-la. Valem os números de latência do próprio Openlive. [ADR 0035](../adr/0035-no-discord-side-by-side-comparison.md) | [21](#21-roteiro-em-fases) |
| 36 | Ajustes menores da Fase 0 | Saída limpa do espectador (`pagehide` + `sendBeacon` → `tracks/close`), token de restauração conferido e salvo a cada início, estado "pausado" perguntado ao compositor no KDE, `pnpm setup` no lugar do botão de deploy, secrets antes do tráfego. Sem ADR próprio: [relatório da Fase 0](../phase0-report.md) §3, mudanças 4 e 7 a 10 | [8.5](#85-captura), [9.5](#95-experiência-do-helper), [11](#proxy-do-sfu), [17.1](#171-implantação-self-host-decidido-self-host-primeiro) |
| 37 | Política de contribuição | **DCO** (`Signed-off-by` em cada commit, `git commit -s`), **sem CLA** nem cessão de direitos. Decisão do Henrique em 2026-10-28, antes de abrir o repositório (G3). [ADR 0042](../adr/0042-contributions-under-the-dco.md) | [17.3](#173-licença-decidido-agpl-30) |

Padrão adotado sem decisão explícita: **members podem convidar guests**, só admins convidam members (configurável por space).

### Ainda em aberto

1. ~~**Política de contribuição** (CLA ou cessão de direitos), antes de o repositório ficar público ([17.3](#173-licença-decidido-agpl-30)).~~ Decidido: **DCO** (decisão 37).
2. ~~**Domínio e conflito de marca** do nome Openlive.~~ Domínio decidido: um subdomínio do domínio do Henrique, com o nome Openlive (decisão 33). Falta só a **verificação de marca**.
3. ~~**Provedor de e-mail** padrão para o link mágico (depende do que for confirmado sobre o envio de e-mail da Cloudflare).~~ Decidido: **Resend** (decisão 34). Falta **verificar o domínio** no Resend e escolher o remetente.
4. **Better Auth ou implementação própria** para o login (decidir na Fase 1).
5. **Cor do indicador "ao vivo":** a regra de estados da identidade hfps diz ativo = `primary` (oliva). Lives costumam usar vermelho, que as pessoas reconhecem na hora. Manter o oliva, ou criar um token local `--live` (como o `--warning` que a identidade já tem), com contraste verificado nos dois temas?
6. **R2 e cartão** para quem faz self-host: o R2 provavelmente exige cartão para ser ativado. Deixar o R2 opcional (miniaturas em outro lugar) ou dizer no guia "cartão necessário, US$ 0 dentro do grátis"? ([15](#15-custos-free-tier-e-freios))

---

## 27. A confirmar

- Limites grátis atuais de Workers, Durable Objects (com SQLite), D1 e R2, e como as mensagens de WebSocket contam com a Hibernation API.
- Se o Realtime (SFU e TURN) exige plano pago ou cartão cadastrado mesmo dentro dos 1.000 GB grátis.
  - **Fase 0 (P8):** não exige plano pago. Quanto ao cartão: a conta do Henrique **já tem um cartão cadastrado** (confirmado em 2026-10-27), então ela não responde a pergunta. Para quem faz self-host sem cartão, continua em aberto.
- Suporte e funcionamento do **simulcast** no Realtime SFU, e se o espectador escolhe a camada. **Confirmado na P6** (decisão 28).
- Se o SFU aceita WHIP diretamente (por ora, o plano assume a API HTTPS de sessões e faixas, com o pion).
- Nomes atuais das propriedades de loopback por processo no `wasapi2src` do GStreamer e a versão mínima.
- Existência de uma fonte do ScreenCaptureKit no GStreamer (o plano assume o sidecar em Swift).
- Token de restauração do portal ScreenCast no Wayland, para não pedir a fonte toda vez. **Funciona no KDE (P4)**, com as ressalvas de [8.5](#85-captura).
- Escopos e limites atuais do OAuth do Discord.
- Preço atual do Apple Developer Program e de certificados de assinatura para Windows.
- Como ler o **uso real** de banda do Realtime (API de analytics da Cloudflare), para conferir a estimativa do medidor. **Respondido na P8:** GraphQL Analytics, por minuto, ~2 min de atraso (ver [15](#15-custos-free-tier-e-freios)).
- Se o envio de e-mail da Cloudflare serve para o link mágico (envio para qualquer destinatário, cota, exigências de domínio), ou se é preciso um provedor externo. **Respondido na P8:** exige o Workers Paid, então o padrão é o Resend (decisão 34).
- Se o botão "Deploy to Cloudflare" cobre D1, R2, Durable Objects e secrets, para simplificar o self-host. **Respondido na P8:** não atende bem a monorepos nem cria apps do Realtime, então o `pnpm setup` faz isso.
