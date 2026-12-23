# Plano complementar: open source e guia de implantação

Complemento do [PLANO.md](PLANO.md), escrito em 2026-10-27 a pedido do Henrique. Reúne o que falta para que **outra pessoa consiga implantar o Openlive sozinha** e para que o repositório possa **ficar público**. Detalha o PLANO [§17](PLANO.md#17-distribuição-e-implantação) (distribuição, licença) e [§19](PLANO.md#19-repositório-e-ferramentas), e o "tornar o repositório público" do fim da Fase 0 ([§21](PLANO.md#21-roteiro-em-fases)), que continua pendente.

---

## 1. Objetivo

> Uma pessoa com uma conta Cloudflare, sem conhecer o projeto, implanta a própria instância **seguindo só o guia**, em **até 30 minutos**, e os amigos dela instalam o helper **sem compilar nada**.

O que está pronto hoje (2026-10-27):

- `pnpm run setup` cria D1, R2, o app do Realtime, a chave TURN e os segredos, aplica as migrations e faz o deploy. É idempotente e recusa `DEV_AUTH` em produção.
- `docs/self-host.md` cobre pré-requisitos, passos, custos, rotação de segredos e remoção.
- Onboarding do admin na própria app: código de instalação, verificações com ✅, calculadora e primeiro space.
- Licença decidida (AGPL-3.0, ADR 0006), mas **ainda sem arquivo `LICENSE`**.

O que impede o objetivo:

| # | Problema | Efeito |
|---|---|---|
| 1 | O domínio da instância do Henrique está fixo em `apps/api/wrangler.jsonc` (`env.production`) | Outra pessoa precisa editar o arquivo à mão |
| 2 | Muitos passos manuais fora do script: app do Discord e redirects, conta e domínio no Resend, token da Cloudflare no painel, login em dois CLIs | Cada um é um ponto de erro, sem verificação |
| 3 | Exige Node 26 e pnpm só para implantar | Barreira para quem não é dev |
| 4 | O helper só existe compilando com Go e os headers do GStreamer | Os amigos não conseguem transmitir |
| 5 | O guia nunca foi testado do zero por outra pessoa | O critério de saída da Fase 1 ("implantada seguindo só o guia") não foi provado de fato |
| 6 | Sem `LICENSE`, `CONTRIBUTING`, `SECURITY`, política de contribuição (CLA) | O repositório não pode ficar público |

---

## 2. Implantação fácil

### 2.1 Setup parametrizado

- O `pnpm run setup` **pergunta o domínio**, com duas opções: um domínio próprio já na Cloudflare (ele confere se a zona existe) ou `<nome>.<conta>.workers.dev` para quem não tem domínio. Ele preenche o nome do Worker, a rota, o `APP_ORIGIN` e o `EMAIL_FROM` num arquivo gerado, git-ignored, sem editar o `wrangler.jsonc` versionado.
- O bloco `env.production` com o domínio do Henrique deixa de existir no repositório. A instância do Henrique passa a ser só mais uma configuração gerada.
- **Verificações antes de começar**, cada uma com a correção sugerida:
  - versão do Node e do pnpm;
  - login no `wrangler` e no `cf`;
  - conta com R2 ativo (ou o aviso de que o R2 pede cartão);
  - zona do domínio ativa.
- **Assistente para os segredos externos**, no próprio terminal:
  - mostra exatamente quais redirects colar no Discord, já com o domínio escolhido;
  - aceita só o Discord, só o e-mail, ou os dois;
  - testa a chave do Resend e o token de analytics antes de subir.
- **Recuperação:** se um passo falhar no meio (por exemplo o 500 temporário da Cloudflare que vimos), o script diz o que já foi criado e pode ser rodado de novo sem duplicar nada. Isso já é verdade hoje e precisa de teste automático.
- Mensagens e o guia em inglês. O assistente pode ter pt-BR (PLANO 19.1).

### 2.2 Menos ferramentas

- **Sem Node local, opção A:** um contêiner (`docker run ghcr.io/…/openlive-setup`) com o setup pronto, para quem só tem Docker.
- **Sem Node local, opção B:** o GitHub Actions faz o deploy a partir de um fork. A pessoa só cola os segredos no repositório. Exige um token de deploy da Cloudflare, criado pelo assistente com as permissões mínimas listadas.
- **Sem Node local, opção C: o botão "Deploy to Cloudflare"** (ADR 0058). Um `wrangler.jsonc` na raiz espelha o `env.production` do setup (um teste falha quando divergem) e os scripts `build` e `deploy` da raiz compilam o web, aplicam as migrations do D1 e publicam o Worker. O botão cria D1, R2 e os Durable Objects e pede três segredos (`SESSION_SECRET`, `INSTALL_CODE`, `CREDENTIALS_KEY`); o que ele não cria (app do Realtime, chave TURN, widget do Turnstile) a primeira execução cria: o código de instalação cria a conta do admin, e o onboarding recebe um token da Cloudflare, cria esses recursos para o próprio endereço e guarda ids e segredos no D1, cifrados com a `CREDENTIALS_KEY`. Segredos do Worker sempre têm prioridade, então instâncias do setup não mudam. As atualizações chegam por um workflow na cópia (`sync-upstream.yml`), que faz merge do `main` daqui todo dia e o Workers Builds publica; o botão copia o repositório sem `.github/workflows/`, então quem fez o deploy adiciona esse arquivo uma vez.

### 2.3 Helper sem compilar

Depende da Fase 4 do PLANO (releases e auto-update), mas faz parte do objetivo deste plano:

- Releases no GitHub, feitas pelo CI, com binários assinados (chave só no CI, PLANO §19):
  - Linux: binário mais Flatpak. **Workflow corrigido na G3 (2026-10-28):** os dois são compilados dentro do SDK do Flatpak (`org.freedesktop.Sdk//26.08`, GStreamer 1.28), porque o GStreamer 1.24 do Ubuntu 24.04 não compila o go-gst; o binário do tarball só exige a glibc 2.34. Ainda sem assinatura;
  - macOS e Windows: quando os backends existirem, com o Windows por último (ADR 0032).
- Página **Download** da instância detecta o sistema e aponta para o release certo, com as instruções de pareamento.
- Auto-update conferindo a assinatura (`HELPER_UPDATE_SIGNING_PUBKEY`).

### 2.4 Guia reescrito

`docs/self-host.md` vira um **checklist em ordem**, com:

1. O que você precisa antes: conta Cloudflare, cartão ou não e o que isso implica (ADR 0024), domínio ou workers.dev, conta Discord e/ou Resend.
2. Passo a passo com **capturas de tela** das telas do Discord, do Resend e do painel da Cloudflare (geradas e atualizadas por script, para não ficarem velhas).
3. O comando do setup e o que esperar de cada passo.
4. O primeiro acesso: código de instalação, onboarding e o primeiro convite.
5. Instalar o helper e transmitir.
6. **Custos em linguagem simples**, com link para a calculadora.
7. **Problemas comuns**, com o que já aconteceu de verdade:
   - erro 500 temporário da API da Cloudflare;
   - DNS local que não resolve o domínio novo;
   - redirect do Discord errado;
   - domínio do Resend não verificado;
   - diálogo do portal no Wayland que não aparece.
8. Atualizar, fazer backup do D1 (opcional, decisão 21 do PLANO) e remover tudo.

Também em inglês, com tradução pt-BR opcional. Um vídeo curto do deploy quando o repositório ficar público.

### 2.5 Teste do guia do zero

- Um agente (worker do Orca) segue **só** o `docs/self-host.md` e sobe uma segunda instância na conta do Henrique, com outro nome e um endereço `workers.dev`. Tudo dentro do grátis, e removido no final, com autorização explícita.
- Tudo o que travar vira correção no guia ou no script.
- Depois, uma pessoa de verdade (um amigo) repete o teste. Esse é o critério real.

---

## 3. Repositório público

### 3.1 Antes de abrir

- ~~**Política de contribuição:** decidir entre **CLA** (cessão ou licença ampla dos direitos ao projeto, PLANO 17.3) e **DCO** (`Signed-off-by`, mais simples, sem cessão de direitos). Pendência antiga da Fase 0 (`Ainda em aberto`, item 1). A recomendação está na [seção 5](#5-perguntas-em-aberto).~~ **Feito (G3, 2026-10-28):** **DCO**, decisão do Henrique ([ADR 0042](../adr/0042-contributions-under-the-dco.md), PLANO §26 decisão 37). O workflow `DCO` confere o `Signed-off-by` nos PRs novos; os commits antigos da `main` não têm e ficam como estão.
- **Verificação de marca** do nome Openlive (pendente desde o PLANO §24).
- **Auditoria do histórico do git** antes de tornar público. **Feita (G3, 2026-10-28)**, só leitura: nenhum segredo. Os dados pessoais que apareceram (nomes de máquina, e-mails de commit) saíram da árvore atual, e o histórico daquele repositório não é publicado ([ADR 0057](../adr/0057-develop-in-the-public-repository.md)).
- Garantir que nada da instância do Henrique está no repositório: o domínio vira configuração (item 2.1), e os segredos já estão fora.

### 3.2 Arquivos

| Arquivo | Conteúdo |
|---|---|
| `LICENSE` | AGPL-3.0, texto integral (**feito**, G3) |
| `README.md` | O que é, captura de tela ou GIF, como implantar (link para o guia), custos, status por SO, licença em uma frase |
| `CONTRIBUTING.md` | Como rodar localmente (o que os workers já documentaram), padrões (inglês, i18n, `can()`, protocolo primeiro), política de contribuição (DCO), como abrir PR (**feito**, G3) |
| `CODE_OF_CONDUCT.md` | Contributor Covenant 2.1 (**feito**, G3; o contato é o e-mail do perfil do GitHub do Henrique) |
| `SECURITY.md` | Como reportar vulnerabilidade em privado, o que está no escopo (**feito**, G3: pelo *private vulnerability reporting* do GitHub, que precisa ser ligado nas configurações ao abrir) |
| `CHANGELOG.md` | A partir da primeira versão pública |
| `.github/ISSUE_TEMPLATE/*`, `PULL_REQUEST_TEMPLATE.md` | Bug (com SO, GPU, compositor, logs do helper), ideia, pergunta (**feito**, G3) |
| Cabeçalho de licença | SPDX (`// SPDX-License-Identifier: AGPL-3.0-only`) nos arquivos de código (**feito**, G3: `pnpm spdx:check` no CI, `pnpm spdx:fix` para corrigir) |
| Imagens | Ícone, social preview e cabeçalho do README pela skill `hfps-repo-assets` |

### 3.3 Licenças de terceiros

- Lista das dependências e licenças (gerada no CI) e um arquivo `THIRD_PARTY_NOTICES` nos binários do helper. **Feito (G3):** `THIRD_PARTY_NOTICES` na raiz para a web e a API (`pnpm notices`, conferido no CI com `pnpm notices --check`), além do que o helper já gera no build (`packaging/linux/gen-third-party-notices.sh`).
- GStreamer é LGPL com ligação dinâmica. O x264 é GPL, compatível com a AGPL, mas cada binário empacotado precisa ser conferido (PLANO 17.3). O Flatpak empacota o runtime GStreamer: conferir.

### 3.4 Depois de abrir

- Releases versionadas (semver), com notas.
- CI rodando em PRs de forks sem acesso a segredos (o CI atual não usa segredos, e assim deve continuar).
- Rótulos `good first issue` e um roteiro público (as fases do PLANO, resumidas em inglês).
- O PLANO continua em português. Para colaboradores, um resumo da arquitetura em inglês, a partir dos ADRs.

---

## 4. Fases

| Fase | Conteúdo | Critério de saída |
|---|---|---|
| **G1: implantação fácil** | Setup parametrizado com domínio e workers.dev, verificações antes de começar, assistente dos segredos, guia em checklist com capturas e problemas comuns | Um agente sobe uma segunda instância seguindo só o guia, sem nenhuma edição manual de arquivo |
| **G2: prova com uma pessoa** | Um amigo implanta a própria instância sozinho, com o Henrique só observando | Instância no ar em até 30 minutos, com as dúvidas que surgirem viradas em correções do guia |
| **G3: abrir o repositório** | CLA ou DCO, marca, auditoria do histórico, `LICENSE` e os arquivos da 3.2, avisos de terceiros | Repositório público, sem nenhum segredo no histórico, com os arquivos da comunidade. **Preparado em 2026-10-28** (DCO, auditoria, arquivos, avisos, release do helper no SDK do Flatpak). Falta: verificação de marca, o `CHANGELOG.md` na primeira versão pública, ligar o *private vulnerability reporting* e tornar o repositório público |
| **G4: helper sem compilar** | Releases assinadas no CI, página de download, auto-update (junto com a Fase 4 do PLANO) | Um amigo instala o helper pelo download e transmite |

**Quando:** a G1 pode começar logo depois da Fase 3 (helper no Linux), porque não depende de mais nada. A G3 deve vir **antes** de convidar gente de fora para contribuir. A G4 acompanha a Fase 4 do PLANO.

---

## 5. Perguntas em aberto

1. ~~**CLA ou DCO?** Proposta: **DCO**, porque não pede documento nem cessão de direitos e espanta menos colaboradores. Decidir antes da G3.~~ Decidido em 2026-10-28: **DCO** ([ADR 0042](../adr/0042-contributions-under-the-dco.md)).
2. **workers.dev como padrão** para quem não tem domínio? Proposta: sim, com o domínio próprio como opção.
3. **Deploy pelo GitHub Actions a partir de um fork** como caminho principal para não-devs, ou o setup local? Proposta: setup local primeiro (G1), Actions como opção na G2 se o teste com o amigo mostrar que o Node é a barreira.
4. **Remover o bloco com o domínio do Henrique do repositório** antes de abrir? Proposta: sim. A instância do Henrique vira só uma configuração local.
5. **Tradução pt-BR do guia** desde o começo? Proposta: sim, porque o primeiro público são amigos brasileiros.
