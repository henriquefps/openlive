# Plano complementar: voz, texto e câmera nas salas

Complemento do [PLANO.md](../PLANO.md). Registrado em 2026-10-27, a pedido do Henrique. **Prioridade secundária:** entra depois das fases principais do plano (ver [Quando](#8-quando)). O plano original continua valendo. Este arquivo detalha os recursos "Voz" e "Chat de texto" da [seção 13](../PLANO.md#13-recursos-opcionais) e acrescenta a câmera. Em 2026-10-27 ganhou os **recursos da sala** (cada sala escolhe o que tem: transmissão, voz, texto) e o **chat de texto** ([seção 0](#0-recursos-da-sala) e [seção 11](#11-chat-de-texto)). Antes se chamava `PLANO-VOZ-E-CAMERA.md`.

---

## 0. Recursos da sala

Decidido em 2026-10-27, a pedido do Henrique: **voz e texto são opcionais por sala**. Ao criar uma sala, escolhe-se o que ela tem.

| Recurso | O que liga |
|---|---|
| **Transmissão** | A grade de streams e o player (o que existe hoje) |
| **Voz** | O canal de voz da sala ([seção 2](#2-experiência)) |
| ↳ **Câmera** | Sub-opção da voz: só pode ser ligada com a voz ligada |
| **Texto** | O chat de texto da sala ([seção 11](#11-chat-de-texto)) |

**Regra:** pelo menos um recurso ligado (transmissão, voz ou texto).

### Modelos no "Criar sala"

| Modelo | Recursos | Uso |
|---|---|---|
| **Assistir junto** | Transmissão, voz, texto | Padrão das salas fixas |
| **Só transmissão** | Transmissão | Como as salas de hoje |
| **Canal de voz** | Voz (e câmera, se quiser) | Conversar sem tela |
| **Canal de texto** | Texto | Recados, links |
| **Personalizado** | O que marcar | — |

Salas rápidas: padrão **transmissão e voz**, porque são encontros curtos.

### Mudar depois

Owner e admin ligam e desligam recursos nas configurações da sala a qualquer momento. Desligar com a sala em uso:

- **Voz:** todos saem da voz, com um aviso.
- **Texto:** o chat some, e as mensagens seguem a política de retenção ([seção 11](#11-chat-de-texto)).
- **Transmissão:** as transmissões em andamento terminam, com o mesmo aviso de sala encerrada.

### Três níveis, como os outros limites (PLANO 6.4.6)

1. **Plataforma** (admin da plataforma): liga ou desliga voz, câmera e texto na instância inteira. Por exemplo, sem câmera para não gastar banda.
2. **Space** (owner ou admin): o que as salas daquele space podem ter.
3. **Sala:** escolhe dentro do que o space permite.

### Tela conforme os recursos

- Só texto: a sala é uma tela de chat.
- Só voz: uma tela de canal de voz, com os participantes em destaque.
- Transmissão com outros: a grade de transmissões, com voz e chat em painéis laterais (no celular, em abas).

### Por baixo

- Um campo `capabilities { stream, voice, camera, text }` nas configurações da sala (`rooms.settings_json`), com o mesmo modelo nos níveis de plataforma e de space.
- O `can()` passa a conferir se o recurso está ligado, além do papel (novas linhas na matriz de testes).
- Mensagens de voz, câmera, texto e de transmissão numa sala sem o recurso são recusadas com o código `capability_disabled`.
- Hoje toda sala existente vira "só transmissão" na migração, sem mudar nada para quem usa.

---

## 1. Visão

Cada sala pode ter, além das transmissões de tela:

- **Chat de voz:** quem está na sala entra na voz, fala e ouve os outros, como num canal de voz do Discord.
- **Voz e vídeo com câmera:** opcionalmente, cada pessoa liga a câmera e aparece num quadro pequeno ao lado da transmissão.

A transmissão de tela continua sendo o centro da sala. Voz e câmera são o "estar junto" enquanto se assiste.

### Princípios

- **Tudo no navegador.** Microfone e câmera vêm do `getUserMedia`. O helper não participa.
- **Mesma base:** o mesmo SFU, o mesmo proxy no Worker, o mesmo `RoomDO`, o mesmo `can()`. A sessão do SFU que o espectador já abre ao entrar na sala (ADR 0025) também leva a voz.
- **Opt-in:** ninguém entra na voz nem liga a câmera sem clicar.
- **Custo previsível:** voz é quase de graça, câmera não. A câmera tem limites e entra na calculadora e no medidor ([seção 6](#6-custo)).

### Fora do escopo (por enquanto)

- Gravação de voz ou de câmera (o Openlive não grava nada).
- Salas grandes com muita gente falando ao mesmo tempo (mais de ~15 pessoas). Ver [seção 7](#7-limites-e-riscos).
- Compartilhar tela pelo navegador (`getDisplayMedia`). Transmissão de tela continua sendo pelo helper.
- Cancelamento de ruído próprio (o do navegador basta).

---

## 2. Experiência

### Voz

| Controle | Comportamento |
|---|---|
| **Entrar na voz** / **Sair** | Botão na sala. Entrar pede a permissão do microfone na primeira vez. |
| **Mute** | Para de enviar o microfone, sem renegociar (`replaceTrack(null)` ou `enabled = false`). Todos veem o ícone de mutado. |
| **Deafen** | Silencia todo áudio de voz localmente **e** muta o microfone, como no Discord. Sair do deafen restaura o mute anterior. A transmissão continua com som, a não ser que a pessoa a mute também. |
| **Push-to-talk** | Opcional, por pessoa. Uma tecla enquanto a aba está em foco (o navegador não captura teclas fora da aba). |
| **Volume por pessoa** | Ajuste local de 0 a 200%, lembrado por pessoa. |
| **Dispositivos** | Escolha de microfone e de saída de áudio (`setSinkId` onde houver), nas configurações e num menu rápido. |
| **Indicador de fala** | Anel no avatar de quem está falando (análise local do nível de áudio, sem mandar nada ao servidor). |
| **Abaixar a transmissão** | Opcional: quando alguém fala, o som da transmissão baixa um pouco (*ducking*). |

### Câmera

- **Ligar câmera** só dentro da voz. Desligada por padrão.
- Quadros pequenos numa faixa ao lado ou abaixo do player, com o nome e os ícones de mute e fala. No celular, uma faixa rolável.
- Clicar num quadro amplia aquela câmera. A transmissão continua em destaque.
- **Camadas:** a câmera publica em simulcast com duas camadas (por exemplo 360p a ~500 kbps e 180p a ~150 kbps). A faixa de quadros usa a camada baixa, e o quadro ampliado usa a alta.
- Sem câmera, aparece o avatar.

### Estados

Microfone negado, câmera negada, nenhum dispositivo, dispositivo removido no meio, rede instável (voz tem prioridade sobre câmera), voz cheia, sem permissão para falar. Cada um com uma mensagem clara, nos dois idiomas.

### Celular

Voz funciona com a aba aberta. O navegador pode cortar o microfone com a tela apagada ou em segundo plano, então isso tem que ser avisado. Câmera no celular: frontal por padrão, troca de câmera.

---

## 3. Permissões

Novas ações no `can()` (PLANO 6.4.10), com testes na mesma tabela da matriz:

| Ação | Owner | Admin | Member | Guest |
|---|---|---|---|---|
| Entrar na voz e ouvir | ✅ | ✅ | ✅ | ✅ |
| Falar na voz | ✅ | ✅ | ✅ | Configurável por sala (padrão: ✅) |
| Ligar câmera | ✅ | ✅ | ✅ | Configurável por sala (padrão: ❌) |
| Mutar outra pessoa para todos (*server mute*) | ✅ | ✅ (menos owner e admins) | ❌ | ❌ |
| Tirar alguém da voz | ✅ | ✅ (menos owner e admins) | ❌ | ❌ |

- Nas configurações da sala: voz ligada ou desligada, câmera permitida ou não, máximo de pessoas na voz, máximo de câmeras ligadas.
- Remover ou banir alguém da sala (PLANO 6.4.8) tira a pessoa da voz na hora.

---

## 4. Arquitetura

### Mídia

- **Publicar:** a sessão do SFU que a página da sala já abre (ADR 0025) ganha uma faixa de áudio (Opus, ~32 kbps, com `echoCancellation`, `noiseSuppression` e `autoGainControl`) e, se ligada, uma faixa de vídeo de câmera em simulcast.
- **Ouvir e ver:** cada pessoa na voz puxa as faixas de áudio dos outros participantes na mesma sessão, de 1 a 4 faixas por requisição (limite do SFU), com mutações serializadas como já é feito no proxy.
- **Câmeras:** cada pessoa puxa as câmeras ligadas na camada baixa e troca para a alta só no quadro ampliado (`tracks/update`, como no simulcast da tela).
- **Lip sync:** voz e câmera da mesma pessoa no mesmo stream msid (mesma técnica do ADR 0026).
- **Eco:** o cancelamento de eco do navegador cobre o áudio que sai pelo WebRTC, incluindo o da transmissão. Mesmo assim, aviso de "use fone" quando alguém entra na voz sem fone conhecido.
- **Voz fora do som da transmissão (acrescentado depois, ADR 0045):** quem transmite uma janela do navegador com o som dela também capturava a voz que o mesmo navegador toca, e quem está na voz se ouvia na transmissão. O helper no Linux cria o alto-falante virtual "Openlive – voz", a captura de som do app nunca pega o que toca nele, e a web toca a voz e os avisos sonoros nele (`setSinkId`). Sem isso (sem helper, navegador sem `setSinkId`), o painel de transmitir e o de "Voz conectada" avisam.

### Worker e `RoomDO`

- Rotas no proxy do SFU para a web publicar e retirar as próprias faixas de voz e câmera (hoje só o helper publica): `POST /api/rtc/rooms/:id/voice/publish`, `.../voice/unpublish`, `.../voice/subscribe` e `.../voice/layer`. Todas com `can()` e com os limites da sala.
- O `RoomDO` guarda quem está na voz, o estado de cada um (mutado, deafen, câmera) e as faixas de cada pessoa. As faixas só vão para quem está na voz.
- A voz não usa as vagas de espectador da transmissão (PLANO 6.4.6). Tem o próprio limite de participantes.

### Protocolo (aditivo, versão 1.x)

Mensagens novas na sala, primeiro no `docs/PROTOCOL.md`:

- `voice.join` / `voice.joined` / `voice.leave` / `voice.left`
- `voice.state { muted, deafened, camera }` → `voice.updated` para todos
- `voice.tracks` (só para quem está na voz: as faixas a puxar de cada pessoa)
- `voice.serverMute` / `voice.kick` (moderação)
- Erros: `voice_full`, `voice_disabled`, `voice_speak_not_allowed`, `camera_not_allowed`, `camera_limit_reached`

O indicador de fala é local e não passa pelo servidor.

---

## 5. Interface

- Barra de voz fixa na sala: entrar ou sair, mute, deafen, câmera, dispositivos.
- Lista de presença da sala com uma seção "Na voz", com ícones de mute, deafen, câmera e o anel de fala.
- Faixa de câmeras perto do player, e ampliação por clique.
- Configurações: dispositivos, push-to-talk, volume por pessoa, abaixar a transmissão.
- Tudo com o design system hfps, nos dois idiomas, com passos novos no tutorial interativo.

---

## 6. Custo

A saída do SFU é cobrada por quem recebe (US$ 0,05/GB acima de 1.000 GB/mês).

| Cenário | Conta | Saída por hora |
|---|---|---|
| Voz, 6 pessoas falando | 6 × 5 faixas × 32 kbps ≈ 1 Mbps | **~0,4 GB** |
| Câmera 180p (faixa), 6 câmeras | 6 × 5 × 150 kbps ≈ 4,5 Mbps | **~2 GB** |
| Câmera 360p, 6 câmeras, todos ampliando | 6 × 5 × 500 kbps ≈ 15 Mbps | **~6,8 GB** |
| Para comparar: 1 espectador da tela a 8 Mbps | | ~3,6 GB |

- **Voz:** desprezível, mesmo com as folgas do ADR 0027.
- **Câmera:** relevante. Por isso tem câmera desligada por padrão, camada baixa na faixa, máximo de câmeras por sala (padrão 6), e o custo entra na calculadora do onboarding e no medidor de uso, com a mesma fórmula.
- O freio de fim de cota (PLANO 15, freio 4) também bloqueia ligar câmera nova. A voz pode continuar, porque o custo é baixo (decisão a confirmar).

---

## 7. Limites e riscos

| Risco | Mitigação |
|---|---|
| Eco de quem assiste sem fone | Cancelamento de eco do navegador, aviso de "use fone", push-to-talk |
| Voz capturada ao transmitir uma janela do mesmo navegador | Alto-falante "Openlive – voz" do helper, fora da captura (ADR 0045); aviso quando a voz não está nele |
| Muita gente falando: cada pessoa puxa N-1 faixas | Limite de pessoas na voz (padrão 12). Acima disso exigiria escolher quem está falando para repassar, fora do escopo |
| Câmera consumindo a cota | Desligada por padrão, camada baixa, limite de câmeras, entra no medidor |
| Celular corta o microfone em segundo plano | Avisar. Manter a tela acordada enquanto está na voz (Wake Lock, já usado no player) |
| Rede fraca | Voz primeiro: com perda alta, a câmera cai para a camada baixa ou pausa antes da voz |
| Privacidade | Sem gravação. Câmera e microfone só com clique. Indicador claro de "você está transmitindo voz/câmera" |
| Limite de 50 requisições por segundo por sessão no SFU | Agrupar até 4 faixas por requisição, serializar por sessão (já é feito no proxy) |

---

## 8. Quando

**Secundário:** depois das fases principais do plano, ou seja, depois da Fase 5 (acabamento de produto), junto com os opcionais da Fase 6. Pode ser antecipado se o grupo pedir, porque não depende do helper: dá para fazer em paralelo a qualquer fase depois da Fase 2.

Fases do recurso:

| Fase | Conteúdo | Critério de saída |
|---|---|---|
| **R0: recursos da sala** | Campo `capabilities`, os três níveis, os modelos no "Criar sala", `can()` e `capability_disabled`. Só a transmissão existe ainda, então voz e texto aparecem como "em breve" | Criar uma sala de cada modelo, e as existentes continuam como só transmissão |
| **V1: voz** | Entrar e sair, mute, deafen, push-to-talk, dispositivos, indicador de fala, volume por pessoa, permissões, moderação, medidor | 4 pessoas conversam numa sala enquanto assistem uma transmissão, no desktop e no celular, sem eco perceptível com fone |
| **T1: texto** | Chat de texto da [seção 11](#11-chat-de-texto): mensagens, retenção, moderação, menções, links | Duas pessoas conversam por texto numa sala, e o histórico respeita a retenção escolhida |
| **V2: câmera** | Câmera em simulcast, faixa de quadros, ampliação, limites e custo na calculadora | 4 pessoas com câmera ligada assistindo uma transmissão, e o uso medido bate com a calculadora |
| **V3: acabamento** | Abaixar a transmissão, sons de entrar e sair da voz (como os avisos sonoros do PLANO 10), passos do tutorial, acessibilidade | Uso real pelo grupo por uma semana |

Esforço estimado: R0 em uma rodada de um worker (pode ser feita logo, porque é pequena e prepara o terreno). V1 em uma rodada de dois workers (backend e web) mais ajuste com teste real. T1 em uma rodada. V2 em mais uma rodada.

Ordem: R0 → V1 → T1 → V2 → V3. T1 pode vir antes da V1 se o grupo preferir.

---

## 9. Perguntas em aberto

1. Guests falam por padrão? (Proposta: sim, configurável por sala.)
2. No fim da cota, a voz continua? (Proposta: sim, só a câmera é bloqueada.)
3. Voz fica disponível também em salas rápidas? (Proposta: sim.)
4. Detecção de voz automática *versus* push-to-talk como padrão? (Proposta: detecção, com push-to-talk opcional.)
5. Um limite de tempo para câmera ligada sem interação, como o "Ainda está assistindo?" (PLANO 15, freio 6)?
6. Retenção padrão do chat: 30 dias? (Proposta: sim, com "sem histórico" e "90 dias" como opções.)
7. A R0 entra logo ou junto com a V1? (Proposta: logo, porque é pequena.)
8. Guests podem escrever no chat por padrão? (Proposta: sim, configurável por sala, como falar na voz.)

---

## 11. Chat de texto

Detalha o "Chat de texto" da PLANO §13. Só existe nas salas com o recurso **Texto** ligado ([seção 0](#0-recursos-da-sala)).

### Experiência

- Mensagens de texto com links clicáveis e **menções** (`@nome`, com aviso para a pessoa mencionada se ela estiver na sala).
- Editar e apagar a própria mensagem. Owner e admin apagam qualquer uma.
- Contador de não lidas na sala e no card da sala no space.
- Funciona no celular, como painel ou aba.
- **Primeira versão sem** anexos, imagens, reações, respostas em thread e "digitando…". Entram depois, se fizer falta.

### Retenção

Configurável por sala, dentro do que o space permite:

| Opção | Comportamento |
|---|---|
| **Sem histórico** | As mensagens somem quando a sala esvazia |
| **7 dias** | — |
| **30 dias** (padrão) | — |
| **90 dias** | — |

Salas rápidas: o chat some quando a sala expira, como o resto da sala.

### Arquitetura

- As mensagens ficam no **SQLite do `RoomDO`** da sala: rápido, perto da presença e da sala, e sai junto quando a sala é apagada. O D1 guarda só contadores e metadados, se precisar.
- Protocolo (aditivo, primeiro no `docs/PROTOCOL.md`): `chat.send` → `chat.message` para todos, `chat.edit` → `chat.edited`, `chat.delete` → `chat.deleted`, `chat.history { before? }` → `chat.page`. Os nomes `chat.send` e `chat.message` já estão reservados no protocolo.
- Limites: tamanho máximo da mensagem (por exemplo, 2.000 caracteres) e mensagens por minuto por pessoa.
- O alarme do DO apaga as mensagens vencidas pela retenção (nunca `setInterval`).

### Permissões

| Ação | Owner | Admin | Member | Guest |
|---|---|---|---|---|
| Ler o chat | ✅ | ✅ | ✅ | ✅ |
| Escrever | ✅ | ✅ | ✅ | Configurável por sala (padrão: ✅) |
| Apagar mensagem de outra pessoa | ✅ | ✅ (menos owner e admins) | ❌ | ❌ |

Remover ou banir alguém da sala (PLANO 6.4.8) também tira a pessoa do chat. Todas as linhas entram na matriz de testes do `can()`.

### Privacidade (LGPD)

- Excluir a conta pelo `/admin/users` apaga as mensagens da pessoa, ou as anonimiza ("conta removida"), conforme a escolha do admin ao excluir.
- O admin da plataforma não lê o chat das salas (PLANO 6.4.3).

### Custo

Desprezível: mensagens de texto passam pelo WebSocket da sala, que já existe, e ficam no SQLite do DO, dentro do grátis.

---

## 10. App móvel nativo (decidido em 2026-10-27: React Native, quando precisar)

O PWA já instala e assiste no celular. Um app nativo só se justifica pelo que o navegador não faz:

- **Voz com a tela bloqueada ou em segundo plano.** No iPhone isso exige WebRTC nativo com o CallKit. No Android, um serviço em primeiro plano. É o motivo principal.
- **Picture-in-picture da transmissão fora do app** no iPhone.
- **Notificações push** confiáveis ("Fulano começou a transmitir").
- Presença nas lojas.

**Decisão:** se e quando fizer, o app é em **React Native com `react-native-webrtc`**, mais o CallKit no iOS e o ConnectionService no Android. [ADR 0036](../../adr/0036-native-mobile-app-react-native.md).

- **Reaproveita:** o `@openlive/protocol` (tipos e validadores), o cliente da API, as traduções (i18next), a lógica do cliente RTC e o conhecimento de TypeScript e React.
- **Refaz:** as telas, em React Native, seguindo os tokens do tema hfps (o shadcn é só para a web).
- **Descartados:**
  - **Capacitor:** rápido, mas o WebRTC dentro da WebView do iOS para em segundo plano, que é justamente o motivo de ir para o nativo.
  - **Swift e Kotlin:** a melhor qualidade, mas são dois apps sem reaproveitamento. Só se um dia valer o custo de manter dois apps.
  - **Flutter:** não reaproveita o TypeScript.

**Quando:** depois da V1 de voz funcionar na web, e só se alguém sentir falta de voz em segundo plano, de PiP ou de push. Até lá, o PWA é o cliente móvel.

**Regra desde já:** o código compartilhado (`@openlive/protocol` e a lógica do cliente RTC) não pode depender do DOM nem de APIs exclusivas do navegador, para servir também ao app.

| Fase | Conteúdo | Critério de saída |
|---|---|---|
| **M1: assistir** | Login, spaces, salas, player com as camadas, presença | Assistir uma transmissão no app, no iPhone e no Android |
| **M2: voz** | Voz da V1 com CallKit e ConnectionService, em segundo plano | Conversar na voz com a tela bloqueada por 10 minutos |
| **M3: extras** | PiP, push, publicação nas lojas | Um amigo instala pela loja |
