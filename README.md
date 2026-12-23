# Parking — Front-end

Front-end Angular do **Parking**: **busca pública com mapa** na página inicial (sem
login), **página pública compartilhável** de cada estacionamento
(`/estacionamento/:id`, com badge **"Aberto agora"**) e **área do dono** com
cadastro/login, **recuperação de senha**, CRUD dos estacionamentos e controle
de vagas livres. Consome a
Parking API (backend .NET, na pasta onde você extraiu o zip do backend).

## Stack

- **Angular 21** (standalone components, signals, formulários reativos, TypeScript strict)
- **PWA instalável** (`@angular/service-worker` + manifest): ícone na tela
  inicial e tela cheia no celular; offline só a casca do app, dados sempre da
  rede (ver seção PWA no fim deste README).
- **Leaflet + OpenStreetMap** no mapa público: sem chave de API (os tiles vêm do
  OpenStreetMap, então o mapa precisa de internet para carregar as imagens; a atribuição
  ao OpenStreetMap fica visível no canto do mapa).
- **Node.js**: `^20.19.0 || ^22.12.0 || >=24` — com nvm-windows, use a **v22.15.0**
  (`nvm use 22.15.0`). A v20.18.3 fica um pouco abaixo do mínimo do Angular 21.
- Sem biblioteca de UI: CSS próprio e mobile-first, com design system em variáveis
  (`src/styles.css`): tema claro elegante — azul-petróleo profundo + champanhe sobre
  neutros frios, topbar azul-marinho com linha champanhe, fonte Inter (Google Fonts,
  com fallback), microinterações discretas e respeito a `prefers-reduced-motion`.

## Como rodar (sequência exata)

1. **Backend primeiro**: na pasta do backend, siga o README dele e deixe a API rodando
   no perfil `http`, em **http://localhost:5096** (o CORS dela já libera
   `http://localhost:4200`).
2. Nesta pasta, com o Node na versão certa:

```bash
npm install
npm start        # ng serve, em http://localhost:4200
```

3. Abra **http://localhost:4200** — cai direto na **busca pública com mapa**, sem login.
   O estacionamento que você já cadastrou aparece na lista e no mapa **se estiver
   ativo**. Se o pino dele cair no lugar errado, edite o cadastro (em Meus
   estacionamentos) e arraste o pino do seletor de localização até a entrada certa.
4. Para a área do dono, clique em **Área do dono** no topo (ou vá a `/login`). Depois de
   entrar, você cai em **Meus estacionamentos**. O token JWT fica no `localStorage`.

Build de produção:

```bash
npm run build    # gera dist/parking-frontend
```

## O que a busca pública faz

- Mapa de Santos com pinos "P" (azul-petróleo = com vagas, cinza = sem vagas, anel
  champanhe no selecionado), lista sincronizada: clicar no card centraliza o mapa e
  abre o popup; clicar no pino destaca o card.
- Filtros ligados à API pública: busca por texto (nome/endereço/bairro), bairro, raio
  (Todos/1/2/5/10 km), **ordenação** (mais perto, menor preço, maior preço ou nome;
  preço = primeira hora), "só com vagas", **"só abertos agora"** (pelo horário
  cadastrado; sem horário, o estacionamento fica fora desse filtro) e **comodidades**
  em chips selecionáveis (coberto, câmeras, manobrista, aceita moto, carregador
  elétrico, acessível, aceita Pix, aceita cartão — marcar várias exige todas).
  Limpar filtros zera tudo, inclusive comodidades e ordenação. Sem localização,
  as distâncias e o raio são a
  partir do **centro de Santos**; o botão **Usar minha localização** pede a permissão do
  navegador e passa a medir a partir de você (em `localhost` isso funciona; se você
  negar, a busca continua normalmente a partir do centro).
- Cada card mostra **foto de capa**, badge **"Aberto agora · fecha às…"** /
  **"Fechado · abre…"** (calculado pela API em America/Sao_Paulo; sem horário
  cadastrado, sem badge), vagas, preços e até 4 **chips de comodidades**
  (o restante vira "+N") — e leva para a **página do estacionamento**. Clicar num pino destaca o card e abre um popup com o status e
  **Ver detalhes**. Os cards do painel do dono mostram o mesmo badge; sem foto,
  aparece um placeholder no tema (gradiente azul-petróleo/champanhe com a marca "P").

## Página do estacionamento (compartilhável)

`/estacionamento/:id`, sem login — é o link para mandar no WhatsApp, por exemplo.
Mostra foto de capa em destaque, badge aberto/fechado com o horário de hoje,
preços, vagas (e quando foram atualizadas), **comodidades** (lista completa em
chips com ícone), endereço, **mini-mapa** com o pino,
**horários da semana** (segunda a domingo, hoje destacado) e os botões **Como
chegar** (Google Maps), **WhatsApp** e **Ligar**. **Compartilhar** usa a Web Share
API do celular quando existe, com **Copiar link** (feedback "Link copiado") e
**Enviar no WhatsApp** como alternativas. O título da aba vira o nome do
estacionamento. Link de estacionamento inexistente/inativo mostra uma mensagem
amigável com volta para a busca.

As meta tags do `index.html` são genéricas do Parking (description/Open Graph).
Prévia personalizada por estacionamento ao colar o link (nome e foto no card do
WhatsApp) exigiria renderização no servidor (SSR) — ficou fora do escopo por
enquanto; o link em si funciona e abre a página certa.
- Estados de carregamento, lista vazia (com limpar filtros) e erro (com tentar de novo).

## Cadastro com seletor de localização

No passo 1 do formulário (novo e edição), a localização é marcada num **mapa
clicável**: toque/clique no mapa ou arraste o pino para a entrada do
estacionamento. Latitude/longitude continuam existindo, recolhidas em
"Ajustar coordenadas manualmente" — editar os números também move o pino.

- **Buscar endereço no mapa**: usa o endereço + bairro preenchidos e procura no
  Nominatim/OpenStreetMap (precisa de internet). A busca só acontece no clique
  do botão — nada é enviado enquanto você digita — e o endereço digitado vai
  para o serviço do OpenStreetMap nessa consulta. Se não encontrar, confira
  rua/número/bairro ou marque direto no mapa.
- **Usar minha localização**: pede a permissão do navegador e coloca o pino onde
  você está (útil cadastrando no próprio local). Negar não trava nada.
- Cadastro novo abre no centro de Santos; edição abre centrado nas coordenadas
  já salvas. O payload para a API não muda (latitude/longitude como antes).

## Horário de funcionamento

No passo 1 do formulário (novo e edição) há a seção **Horário de funcionamento**,
com três grupos — **Segunda a sexta**, **Sábado** e **Domingo** — cada um
**personalizado** (abre/fecha), **24 horas** ou **fechado**. Ao salvar, os grupos
expandem para os 7 dias que a API guarda. Fecha antes de abrir vale como **virada
de madrugada** (abre 18:00, fecha 02:00). Desmarcar **Informar horário** remove o
horário (o estacionamento continua na busca, só sem badge de aberto/fechado).

Se um horário salvo tiver dias úteis diferentes entre si (ex.: editado direto pela
API), a seção avisa: sem mexer nela, o horário original é reenviado como está;
alterando qualquer grupo, o horário de "Segunda a sexta" passa a valer para todos
os dias úteis. O antigo campo de texto livre ("Seg a sáb, 7h às 22h") saiu do
formulário — quem manda agora é o horário estruturado.

## Comodidades

No passo 1 do formulário (novo e edição) há a seção **Comodidades**: chips
alternáveis dos 8 itens da lista fechada — coberto, câmeras, manobrista, aceita
moto, carregador elétrico, acessível, aceita Pix e aceita cartão. Ao salvar, o
conjunto marcado vai no payload como códigos (`covered`, `pix`...); desmarcar
tudo limpa as comodidades. Na busca pública, os mesmos chips viram **filtro**
(marcar várias exige todas) ao lado do seletor de **ordenação** (mais perto,
menor/maior preço pela primeira hora, nome). Cards da busca e do painel do dono
mostram até 4 chips + "+N"; a página do estacionamento mostra a lista completa.
Catálogo, rótulos e ícones vivem em `src/app/shared/amenities.ts`.

## Foto do estacionamento

No passo 1 do formulário (novo e edição) há a seção **Foto do estacionamento**, com
preview da foto atual/escolhida, botão para escolher o arquivo e opção de remover
(com desfazer, antes de salvar). Formatos: **JPEG, PNG ou WebP, até 5 MB** — o front
valida tipo e tamanho na hora da escolha e a API valida de novo no upload.

O envio acontece **ao salvar**: no cadastro, o estacionamento é criado e a foto sobe
logo em seguida; na edição, salvar aplica a troca ou a remoção marcada. Se o upload
falhar, o cadastro **não se perde**: a tela avisa e fica aberta já editando o registro
salvo, para tentar de novo sem duplicar. A foto fica no backend
(`wwwroot/uploads/parking-lots/...`) e o `photoUrl` que a API devolve é um caminho
relativo (`/uploads/...`); o front monta a URL absoluta a partir do `apiUrl` do
environment — nada de localhost cravado em componente.

## Rotas

| Rota | Tela |
|---|---|
| `/` | **Busca pública com mapa** (sem login) |
| `/estacionamento/:id` | **Página pública do estacionamento** (compartilhável, sem login) |
| `/login` | Entrar (área do dono) |
| `/register` | Criar conta |
| `/esqueci-minha-senha` | Pedir o link de redefinição de senha |
| `/redefinir-senha?token=...` | Criar nova senha a partir do link do e-mail |
| `/meus-estacionamentos` | Meus estacionamentos (cards + controle de vagas +/-) |
| `/parking-lots/new` | Novo estacionamento |
| `/parking-lots/:id/edit` | Editar estacionamento |

As rotas do dono são protegidas por guard; sem token (ou com token expirado), cai no
login. Quem já está logado e abre `/login` ou `/register` vai direto para
`/meus-estacionamentos`. As rotas de recuperação de senha não têm guard de
propósito: o link do e-mail precisa funcionar mesmo com uma sessão aberta no
navegador. Um 401 da API nas rotas do dono também desloga e redireciona —
mas a busca pública nunca leva token nem redireciona para o login.

## URL da API

Configurada em `src/environments/environment.ts` (produção) e
`src/environments/environment.development.ts` (dev, via `fileReplacements` no
`angular.json`). Nos **dois o `apiUrl` é vazio de propósito**: as chamadas vão
relativas, na mesma origem do front, e quem serve o front repassa para a API em
`http://localhost:5096` — em dev é o proxy do servidor de dev
(`proxy.conf.json`), no build de produção local é o `tools/serve-pwa.mjs`
(ver PWA abaixo). É o que permite o túnel único do ngrok e o PWA no celular
(no aparelho, `localhost` seria o próprio celular). Se um dia a API ficar em
outro domínio, coloque a URL pública dela no `environment.ts` e libere a
origem do front no CORS do backend.

## Estrutura

```
src/app/
  core/       AuthService, interceptor (Bearer <redacted> 401; ignora /public/), guards,
              ParkingLotsService (dono), PublicParkingService (busca pública), erro da API,
              PwaService (convite de instalação e aviso de atualização)
  shared/     models TypeScript espelhando os DTOs do backend, banners do PWA
  features/
    public-search/  busca pública com mapa Leaflet (rota /)
    parking-detail/ página pública compartilhável (rota /estacionamento/:id)
    auth/           login, register, forgot-password e reset-password
    parking-lots/   lista do dono (controle de disponibilidade) e formulário criar/editar
```

## Contrato com a API

Espelha os DTOs reais de `Parking.Application/Dtos`:

- `GET /public/parking-lots?search=&neighborhood=&latitude=&longitude=&radiusKm=&onlyAvailable=&onlyOpenNow=&amenities=&sort=`
  → lista pública ordenada por distância (com coordenadas) ou por nome — ou
  pela ordenação pedida em `sort` (`distance`, `priceAsc`, `priceDesc`, `name`) —
  com `distanceKm`, preços, disponibilidade, `weeklyHours`, `isOpenNow`,
  `openingStatusLabel`, `todayHoursLabel` e `amenities` (códigos), sem dados do
  dono. `amenities=covered,pix` filtra exigindo todas as comodidades pedidas.
  `GET /public/parking-lots/{id}` é o detalhe da página compartilhável.
- Criação/edição aceitam `weeklyHours` (7 dias; `[]` remove; omitido preserva)
  e `amenities` (códigos; `[]` limpa; omitido/null preserva na edição).
  O cálculo de aberto agora é da API, em America/Sao_Paulo — o front só exibe.
- `POST /auth/register` e `POST /auth/login` → `{ token, expiresAt, user }`
- `POST /auth/forgot-password` com `{ email }` → sempre 200 com mensagem
  genérica (exista ou não a conta); `POST /auth/reset-password` com
  `{ token, newPassword }` → 200, sem login automático. Token inválido,
  expirado ou usado → 400 com erro genérico e caminho para pedir novo link.
- `GET/POST /parking-lots`, `GET/PUT/DELETE /parking-lots/{id}` (exclusão lógica no backend)
- `PATCH /parking-lots/{id}/availability` com `{ availableSpots }` — os botões +/- usam
  atualização otimista com rollback se a API recusar.
- `POST /parking-lots/{id}/photo` (multipart/form-data, campo `file`) envia/substitui a
  foto de capa e `DELETE /parking-lots/{id}/photo` remove; os dois retornam o
  estacionamento atualizado. O `photoUrl` das respostas é relativo (`/uploads/...`).
- Erros de negócio vêm como `{ "error": "mensagem" }` e erros de validação no formato
  ProblemDetails do ASP.NET; os dois são exibidos de forma amigável.

## Recuperação de senha

Na tela de login, **Esqueci minha senha** leva a `/esqueci-minha-senha`:
informe o e-mail e a tela mostra a mensagem genérica da API ("Se houver uma
conta com esse e-mail, você receberá um link para redefinir a senha.") —
idêntica exista ou não a conta. O link do e-mail abre
`/redefinir-senha?token=...`, com nova senha + confirmação e a mesma política
do cadastro (mínimo 8 caracteres). Link inválido/expirado mostra o erro
genérico com atalho para pedir um novo; sem `token` na URL, a tela orienta a
pedir um novo link. Ao salvar, **não loga automaticamente**: aparece o botão
para entrar com a nova senha.

Testando local sem SMTP: em Development, a API imprime o link de redefinição
no console dela — copie e abra no navegador (detalhes e como ligar o SMTP de
verdade no README do backend).

## Próximos passos

- Deploy de verdade (sair do ngrok).

## Acessar de qualquer lugar (ngrok)

Em desenvolvimento o front chama caminhos relativos e o proxy do servidor
de dev (`proxy.conf.json`, já ligado no `angular.json`) repassa
`/auth`, `/parking-lots`, `/public` e `/uploads` para a API em
`http://localhost:5096`. Por isso **um túnel só** basta:

1. Suba a API (perfil http, porta 5096) e o front (`npm start`, porta 4200).
2. `ngrok http 4200` e abra a URL pública gerada em qualquer aparelho.

Sem CORS e sem trocar URL quando o ngrok reinicia. Os hosts
`*.ngrok-free.app`/`*.ngrok.app`/`*.ngrok.io` já estão liberados no
`allowedHosts` do `angular.json`. Não exponha a API direto: pelo proxy,
só o front fica público.

## PWA — instalar no celular

O Parking é um **PWA**: dá para instalar no celular como aplicativo, com ícone
na tela inicial e abertura em tela cheia, sem loja de aplicativos. O
`manifest.webmanifest` (nome, cores do tema e ícones "P" em `public/icons/`) e
o **service worker** do Angular (`ngsw-config.json`) já estão prontos.

Detalhe importante: o service worker **só existe no build de produção** — no
`npm start` (desenvolvimento) ele fica desligado de propósito, porque cache
atrapalha o desenvolvimento. E PWA instalável exige **HTTPS**. Por isso existe
um jeito simples de servir o build de produção na sua máquina, com o mesmo
proxy da API do desenvolvimento:

```bash
npm run start:pwa   # faz o build de produção e serve na porta 4200
```

Isso roda o `tools/serve-pwa.mjs` (Node puro, sem dependência nova): serve a
pasta `dist/parking-frontend/browser` com fallback de SPA e repassa `/auth`,
`/parking-lots`, `/public` e `/uploads` para a API em `http://localhost:5096`.

### Instalar no Android (pelo ngrok)

1. Suba a **API** no perfil http (porta 5096).
2. Nesta pasta: `npm install` (primeira vez) e `npm run start:pwa`.
3. Em outro terminal: `ngrok http 4200`.
4. Abra a URL **https** do ngrok no **Chrome do celular** e navegue um pouco.
5. Toque em **Instalar aplicativo** — no banner que aparece no rodapé do app
   ou no menu do Chrome (⋮ → **Instalar app** / **Adicionar à tela inicial**).
6. Abra pelo ícone **Parking** na tela inicial: ele abre em tela cheia, sem a
   barra do navegador.

No iPhone/iPad a instalação é manual (o Safari não oferece o botão): abra no
Safari, toque em **Compartilhar** e depois em **Adicionar à Tela de Início** —
o app mostra essa dica num banner discreto. Se você dispensar o convite
("Agora não"), ele só volta a aparecer depois de 30 dias.

### O que fica offline — e o que não fica

- **Offline só a casca do app**: telas, JS/CSS e ícones ficam em cache, então o
  aplicativo abre mesmo sem rede. As **fotos** dos estacionamentos já vistas
  também ficam em cache (até 60, por 30 dias).
- **Dados sempre da rede**: vagas, preços e horários **nunca** são cacheados —
  as respostas da API (`/auth`, `/parking-lots`, `/public`) passam direto.
  Sem internet, a busca não carrega dados novos (e o mapa não carrega os
  tiles do OpenStreetMap, que também ficam fora do cache).

### Atualização

Quando uma versão nova é publicada (novo build servido), o service worker
baixa em segundo plano e o app mostra **"Nova versão disponível — Atualizar"**
no rodapé. Nada recarrega sozinho no meio do uso: a troca acontece quando
você toca em **Atualizar**.

### `npm start` × `npm run start:pwa`

| Comando | Para quê |
|---|---|
| `npm start` | Desenvolvimento: `ng serve` com live reload, sem service worker. |
| `npm run start:pwa` | Testar como produção: build otimizado + service worker + proxy, pronto para instalar pelo ngrok. Sem live reload — mudou o código, rode de novo. |
