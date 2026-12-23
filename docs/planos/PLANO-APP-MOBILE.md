# Plano complementar: app móvel (React Native) para qualquer instância

Complemento do [PLANO.md](PLANO.md), escrito em 2026-10-29 a pedido do Henrique. Detalha a decisão do [ADR 0036](../adr/0036-native-mobile-app-react-native.md) (React Native com `react-native-webrtc`). O push no Android passa pelo projeto Firebase de cada instância ([ADR 0063](../adr/0063-android-push-through-each-instances-firebase.md)).

---

## 1. Objetivo

Um app para iOS e Android que entra em **qualquer instância** do Openlive, não só na do Henrique, e faz o que o navegador do celular não faz bem:

- **voz com a tela bloqueada ou com outro app aberto**, como no Discord;
- entrar por um convite sem digitar nada;
- presença na App Store e na Play Store.

Assistir transmissões, chat e câmera já funcionam no navegador do celular (PWA). O app os traz junto, mas o motivo de existir é a voz em segundo plano.

### Fora da v1

- **Notificações push no iOS** (seção 6).
- **Transmitir a tela do celular.** O celular assiste, fala e usa câmera; quem transmite continua sendo o helper no computador.
- Controle remoto ([PLANO-CONTROLE-REMOTO.md](PLANO-CONTROLE-REMOTO.md)).

---

## 2. Conectar a uma instância

O app não tem servidor fixo, como Jellyfin, Mastodon, Element ou Home Assistant.

### 2.1 Primeira abertura

1. "Qual é o endereço do seu Openlive?", com um campo de URL e um **leitor de QR code**.
2. O app confere o endereço:
   - `GET /api/health` responde `ok`, `version` e `commit` (VER1, #80);
   - **novo:** `GET /.well-known/openlive.json` com o nome da instância, o ícone e a faixa de versões do protocolo que ela aceita. Público, sem dados de ninguém.
3. Se o protocolo da instância for antigo demais, o app avisa ("peça a quem cuida da instância para atualizar") em vez de falhar no meio.

### 2.2 Convites, o caminho principal

Quase ninguém vai digitar uma URL. A pessoa recebe um convite e abre no celular:

1. A página do convite (`/invite/<token>`) detecta celular e mostra **"Abrir no app"**, além do caminho normal no navegador.
2. O botão abre `openlive://join?instance=https://…&invite=<token>`. O app recebe o endereço e o convite juntos.
3. Sem o app instalado, o botão leva à loja, e o convite continua valendo no navegador.

*Universal Links* (iOS) e *App Links* (Android) **não servem aqui**: os dois exigem os domínios fixados no app na hora de compilar, e cada instância tem o seu. O esquema `openlive://` e o QR code resolvem sem isso.

### 2.3 Login

O login continua sendo o da instância (Discord ou link mágico), no **navegador do sistema** (`ASWebAuthenticationSession` no iOS, Custom Tabs no Android), nunca numa WebView do app.

Dois caminhos possíveis; decidir na fase A1:

- **(a) Retorno por `openlive://`:** o login termina com um redirecionamento para `openlive://auth?code=…`, e o app troca o código por uma sessão (PKCE). Precisa de uma rota nova na instância.
- **(b) Código de dispositivo, como o pareamento do helper:** o app mostra um código, abre `/link` da instância, a pessoa aprova logada, e o app recebe o token. As rotas já existem (`/api/devices/code`, `/api/devices/token`, `/api/devices/approve`).

Em qualquer caso o app recebe um **token de app**, novo tipo de credencial: hoje o token de dispositivo vale só nas rotas do helper (S1, #72), e o app precisa das rotas de um usuário logado. Ele aparece em "Configurações → Sessões" como "iPhone de Fulano", com revogação.

### 2.4 Várias instâncias

Uma lista de instâncias, como as contas do Mastodon: cada uma com nome, ícone e o próprio token, guardado no **Keychain** (iOS) ou no **Keystore** (Android). Trocar de instância fecha as conexões da anterior.

---

## 3. Voz em segundo plano (o motivo do app)

| | iOS | Android |
|---|---|---|
| Manter a chamada viva | `UIBackgroundModes: audio` e sessão de áudio ativa enquanto está na voz | *foreground service* do tipo microfone |
| O que a pessoa vê | **CallKit**: tela bloqueada, indicador verde, mudo e desligar | notificação fixa "Na voz em #sala", com mudo e sair |
| Ao fechar o app | a chamada termina | a chamada termina |

- **Com o app em segundo plano**, uma chamada que já está acontecendo continua: microfone, áudio dos outros e a conexão com o servidor (`RoomDO` e hub) ficam vivos enquanto a sessão de áudio está ativa.
- **Com o app fechado**, tudo para. Como a voz do Openlive é um canal em que se **entra**, e não uma ligação que **toca**, ninguém precisa "chamar" o celular.
- **A transmissão de vídeo** segue na janela do Android, ou para em segundo plano e volta ao abrir o app.
- **Revisão da Apple:** áudio em segundo plano com CallKit é aceito em apps de voz. Vale citar na descrição para a revisão.
- A notificação fixa do Android é local, não é push: funciona sem servidor de push.

---

## 4. O que a v1 faz

- Spaces, salas, presença e quem está transmitindo (SpaceDO).
- **Assistir** transmissões, com a mesma escolha de qualidade e o AV1 quando o aparelho decodifica.
- **Voz** (V1), com mudo, ensurdecer, *push-to-talk* na tela, volume por pessoa e o indicador de fala.
- **Câmera** na voz (V2).
- **Chat** (T1), com menções e não lidas.
- Avisos sonoros e toasts com o app aberto (V3).
- Perfil (nome e foto, P1) e as configurações pessoais.
- Português e inglês, temas claro e escuro, tokens hfps.

Fica no web: admin da plataforma, configurações do space, criar instância.

### A sala e o player

Uma ordem só em todos os estados ([ADR 0060](../adr/0060-app-room-one-column-and-leaving-a-stream.md)): o palco
em cima (a transmissão ou os rostos), as pessoas da voz numa faixa, o chat e a barra de voz embaixo, sob o polegar.
Assistir não esconde o chat nem o próprio microfone.

- **Deitado,** o vídeo ocupa a tela e o chat abre ao lado, com os controles de voz junto.
- **Digitando,** ficam o vídeo e o chat, com o microfone ao lado do campo.
- **Telas pequenas e letras grandes:** cedem, nesta ordem, o título do chat, a faixa (vira uma linha de fotos), a
  prévia antes de assistir e, com o teclado aberto, o vídeo, até 120 px.
- **Sair da sala não para a transmissão** ([ADR 0061](../adr/0061-back-keeps-the-stream-in-a-mini-player.md)):
  ela segue num mini player fixo embaixo, junto com a voz. Só o X para.
- **Sair do app** abre a janela do Android (Picture-in-Picture, Android 12 ou mais novo), com um interruptor em
  Configurações ([ADR 0062](../adr/0062-picture-in-picture-and-background-clock.md)). Sem a janela, o vídeo para em
  10 s e a vaga volta em 1 min.

### Como não deixar ninguém perdido

- Com o app aberto, tudo chega na hora, como no web.
- **Ao abrir o app**, um resumo do que aconteceu: "Fulano transmitiu às 20h", "3 menções em #geral". As não lidas já existem no servidor (T1).
- **Com o app fechado, no Android:** notificação de menção e de transmissão que começa, nas instâncias que têm um projeto Firebase (seção 6).

---

## 5. Arquitetura

- **Monorepo:** `apps/mobile` (React Native com Expo e *development builds*, porque `react-native-webrtc` e CallKit precisam de código nativo).
- **Reuso** (ADR 0036): `@openlive/protocol` (tipos e validadores), o cliente da API, as traduções do i18next, a lógica do cliente de voz e de transmissão. Tudo isso precisa ficar sem DOM: extrair o que hoje está em `apps/web` para um pacote compartilhado (`packages/client`) antes da fase A2.
- **Telas** refeitas em React Native, com os mesmos tokens de cor (incluindo `--live` e as cores de gráfico do T1, #81).
- **WebRTC:** `react-native-webrtc`, com o mesmo SFU e as mesmas rotas `/api/rtc/...`.
- **Na instância (servidor):** `/.well-known/openlive.json`, o token de app (2.3), o botão "Abrir no app" na página de convite e, se escolhido o caminho (a), a rota de retorno do login.
- **Cotas:** o app usa as mesmas conexões do web; os tetos do CI (#69, #82) continuam valendo. Uma conexão a mais por pessoa (o celular além do computador) entra na estimativa.

---

## 6. Push

- **Android:** cada instância manda pelo projeto Firebase do próprio administrador, que o app conhece ao entrar nela. O Google recebe só ids; o texto vem da instância ([ADR 0063](../adr/0063-android-push-through-each-instances-firebase.md), [passo a passo](../push-notifications.md)).
- **iOS:** a chave do APNs pertence a **quem publica o app**. Uma instância de outra pessoa não consegue mandar push para o app sem um intermediário. Decidir quando houver app no iOS.

---

## 7. Fases

| Fase | Conteúdo | Critério de saída |
|---|---|---|
| **A0: servidor** | `/.well-known/openlive.json`, token de app com escopo de usuário, revogação em Sessões, "Abrir no app" no convite, rota de retorno do login (se for o caminho a) | Um cliente de teste conecta a uma instância, entra por convite e recebe um token de app |
| **A1: esqueleto** | `apps/mobile` com Expo dev build, `packages/client` extraído do web, conectar por URL, QR e `openlive://`, login, lista de instâncias | Entrar em duas instâncias diferentes no mesmo celular |
| **A2: assistir e chat** | Spaces, salas, presença, assistir com qualidade e AV1, chat | Assistir uma transmissão do helper no iPhone e no Android |
| **A3: voz** | Voz completa, câmera, CallKit, *foreground service*, áudio em segundo plano | 4 pessoas na voz, uma no celular com a tela bloqueada por 30 minutos, sem cair |
| **A4: lojas** | Ícones, capturas, política de privacidade, instância de demonstração para a revisão, TestFlight e teste interno da Play Store | O app aprovado nas duas lojas |

Esforço estimado: A0 numa rodada de um worker; A1 e A2 em duas rodadas; A3 em duas rodadas mais teste real com o Henrique; A4 depende das lojas.

---

## 7.1 Decisões de 2026-11-02 (início da A1)

- **Android primeiro.** O Henrique testa num Android; o iOS (CallKit, TestFlight) fica para depois
  da A3 no Android.
- **Expo com *development builds*** (pergunta 2): `react-native-webrtc` por plugin de configuração.
- **Login pelo caminho (a)** (pergunta 1): já implementado na A0 (PKCE, `openlive://auth`,
  PROTOCOL 11.6).
- **Builds locais no Mac do Henrique** (Android Studio e o SDK já instalados), por SSH, numa pasta
  própria; sem EAS. Cada marco entrega um APK instalável.
- **Identificador:** `dev.hfps.openlive` (o mesmo prefixo do helper).
- **A1 em duas frentes paralelas:** o esqueleto do app (`apps/mobile`, com o próprio cliente
  mínimo para descobrir a instância e fazer login) e a extração de `packages/client` do web, que a
  A2 passa a usar.

## 7.2 Decisões de 2026-11-03 (distribuição antes das lojas)

- **APK fora da loja, por enquanto:** o Henrique distribui o APK para os amigos; a Play Store
  (A4) fica para depois.
- **Chave própria:** o APK de release é assinado com a chave de upload do Openlive, que fica no Mac
  em `~/.openlive-keys/` (com backup fora do Mac). Nunca a chave de debug do modelo. Certificado
  SHA-256 `c50fefe1f7c2db45ce34ad06c96dbc8729a6de801a5276ff53d30e035eda9c16`.
- **GitHub Releases públicas:** cada versão do app sai como pre-release `android-vX.Y.Z` no
  repositório público (beta), com checksums e o certificado nas notas; o Obtainium serve como
  atualizador para quem quiser.
- **Na A4:** enviar a **nossa** chave ao Play App Signing (não deixar o Google gerar uma), para o
  APK do GitHub e o da Play Store terem a mesma assinatura e um poder atualizar o outro.

## 8. Perguntas em aberto

1. **Login:** caminho (a) `openlive://` com PKCE ou (b) código de dispositivo? (b) já existe e não exige rota nova; (a) é mais fluido.
2. **Expo ou React Native puro?** Expo com *development builds* simplifica as builds e as lojas; confirmar que `react-native-webrtc` e CallKit funcionam bem nesse caminho.
3. **Instância de demonstração para a revisão da Apple:** a do Henrique, com uma conta de teste, ou uma instância separada só para isso?
4. **Conta de desenvolvedor do Google** (taxa única) para a Play Store.
5. **Nome na loja** e verificação de marca do "Openlive" (pendente também para o repositório público).
