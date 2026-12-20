# Plano complementar: transmissões acima de 60 fps (até 120)

Complemento do [PLANO.md](PLANO.md), escrito em 2026-10-27 a pedido do Henrique. Amplia os presets da [§8.2](PLANO.md#82-qualidade-e-presets), que hoje param em 60 fps. **Quando:** depois da rodada atual de dívidas das Fases 1 e 2, porque o Henrique tem como testar (monitor de 175 Hz, RTX 4080).

---

## 1. Objetivo

Quem transmite pode escolher **até 120 fps** (por exemplo, um jogo rápido), e quem assiste numa tela de 120 Hz ou mais vê os 120 fps. Quem não tem tela rápida, rede ou decodificador para isso continua recebendo 60 fps, sem precisar fazer nada.

120 fps é o teto: acima disso o ganho visual é pequeno, o custo cresce na mesma proporção, e quase ninguém que assiste tem tela e rede para aproveitar.

---

## 2. O que já sabemos

| Parte | Situação | Fonte |
|---|---|---|
| **Captura (KWin)** | Entregou até 173 fps sem limite na Fase 0. O helper trava em `max-framerate=60/1` de propósito | P4 |
| **Encoder** | A RTX 4080 faz 1440p120 no NVENC com folga. O VA-API (AMD/Intel) depende da GPU, e o x264 na CPU não aguenta | P4, PR #42 |
| **SFU** | A Cloudflare não limita fps, só repassa pacotes | P1, P6 |
| **Quem assiste** | O Chrome e o Edge no desktop decodificam acima de 60 fps quando a tela acompanha. O Safari do iPhone (inclusive o Pro, de 120 Hz) pode limitar o WebRTC a 60. Precisa medir | a medir |
| **H.264 e iPhone** | A resolução precisa ser múltipla de 16 e o nível anunciado precisa bater com o real, como vimos no bug da janela no iPhone (PR #35) | PR #35 |

---

## 3. Presets novos

| Preset | Resolução e fps | Bitrate alvo (H.264) | Nível H.264 | Custo por espectador |
|---|---|---|---|---|
| **Jogo 120** | 1080p a 120 | ~14 Mbps | 4.2 | ~6,3 GB por hora |
| **Máximo 120** | 1440p a 120 | ~20 Mbps | 5.1 | ~9 GB por hora |

Para comparar: o preset Jogo, 1080p60 a 8 Mbps, custa ~3,6 GB por hora por espectador. Os valores de bitrate são pontos de partida, e a medição (seção 6) fecha os números.

**Camadas (simulcast):** a camada alta usa o fps do preset (120). A média continua 720p60 e a baixa 480p30. Assim, o "Automático" do espectador (ADR 0028) cai para a camada de 60 quando a tela, a rede ou o decodificador não acompanham.

---

## 4. Mudanças

### Helper

- `max-framerate` vem do preset (60 ou 120), não fixo. Se o monitor tiver menos Hz que o pedido, captura no máximo do monitor e avisa.
- Encoder configurado para 120 fps: GOP em quadros, VBV em quadros (hoje são 2 quadros), keyframe sob demanda igual, e o nível H.264 certo no SDP (`profile-level-id`) para cada camada.
- Bitrate ao vivo e o controle de banda (GCC, watchdog) escalados para o bitrate maior.
- O `doctor` testa 120 fps em cada encoder disponível e diz se o encoder segura.

### Worker e protocolo

- O teto de fps da plataforma (`maxFps`, hoje 60) passa a aceitar 120. Os presets 120 entram na lista de presets permitidos, **desligados por padrão** (o admin liga em `/admin/settings`).
- Limites de bitrate da sala e da plataforma considerando os presets novos.
- Protocolo: o fps do preset já é um campo. Conferir se algum enum limita a 60 (mudança aditiva, se precisar).

### Web

- Seletor de preset mostra os de 120 fps só quando o admin permitir, com o custo por espectador.
- O "stats para nerds" mostra o fps recebido e o da tela de quem assiste, e avisa "sua tela é de 60 Hz, você está vendo 60 fps" quando for o caso.
- O "Automático" (ADR 0028) considera também os quadros descartados pelo decodificador, para descer da camada de 120 quando o aparelho não dá conta.
- Calculadora, limites mensais (ADR 0037) e medidor contam o bitrate dos presets novos.

---

## 5. Custo

O custo cresce com o bitrate. Com 6 espectadores numa transmissão de 1440p120 a ~20 Mbps, são ~54 GB por hora, contra ~32 GB por hora a 12 Mbps (o exemplo do PLANO §15.1). Por isso os presets 120 ficam desligados por padrão, e a calculadora mostra quantas horas cabem no limite escolhido.

---

## 6. Medição (com o Henrique)

Como na P7 da Fase 0, no monitor DP-2 (175 Hz):

1. Latência ponta a ponta a 120 fps, comparada com 60 fps (no ritmo de 120 fps, cada quadro tem 8,3 ms).
2. Quadros capturados, enviados e decodificados, perda e congelamentos, em 1080p120 e 1440p120.
3. Qualidade (VMAF) em conteúdo de movimento rápido, a 60 e a 120 fps com bitrates comparáveis: vale a pena ou é melhor gastar o bitrate em resolução?
4. Quem assiste: Chrome no desktop numa tela de 120 Hz ou mais, Safari no iPhone e Chrome no Android. Ver o que cada um realmente mostra.
5. CPU e GPU do helper com captura a 120 fps.

---

## 7. Fases

| Fase | Conteúdo | Critério de saída |
|---|---|---|
| **F1** | Helper com fps do preset, encoder e níveis H.264 corretos, presets 120 no Worker e no admin, `doctor` a 120 fps | 1440p120 publicado localmente a 120 fps capturados e enviados, sem perda |
| **F2** | Web: seletor, stats, "Automático" sensível aos quadros descartados, custo na calculadora | Um espectador no desktop vê 120 fps, e um celular cai para 60 sozinho |
| **F3** | Medição da seção 6 e ajuste dos bitrates | Tabela de resultados no relatório, presets finais definidos |

Esforço estimado: uma rodada de um worker (F1 e F2) mais a medição com o Henrique (F3).

---

## 8. Perguntas em aberto

1. Os bitrates de partida (14 e 20 Mbps) bastam para movimento rápido a 120 fps? (A F3 responde.)
2. Permitir 120 fps só na camada alta, ou também uma camada média de 720p120? (Proposta: só a alta, para não aumentar o custo do envio.)
3. AV1 a 120 fps, quando a Fase 5 trouxer o AV1, para cortar o bitrate? (Proposta: sim, mas depois.)
4. Monitores acima de 120 Hz (144, 165, 175): capturar a 120 e deixar o compositor reamostrar, ou permitir o valor nativo? (Proposta: teto fixo de 120.)
