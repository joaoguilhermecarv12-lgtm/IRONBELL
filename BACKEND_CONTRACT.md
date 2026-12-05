# Bunker: contrato de backend

O app fala direto com Supabase Auth, PostgREST e Storage via `fetch` (sem SDK), com `apikey: <publishable key>` e `Authorization: Bearer <access_token do usuário>`. Execute `schema.sql` antes de usar. Tokens vivem só em memória no frontend; ao recarregar a página é preciso entrar de novo.

## Princípios de segurança
- Nenhum `service_role` ou `client_secret` no frontend. Só a publishable key e o `client_id` do Spotify (público em PKCE).
- RLS ativa em todas as tabelas. Regra geral: `auth.uid() = user_id` para escrever; amigos aceitos só leem (`bunker_is_friend`).
- **Nada sensível é retornado em consultas públicas.** `auth.users` (e-mail) não é exposto pela API, e as constraints `*_no_secrets` impedem gravar `email`, `password` ou tokens dentro de `payload`.
- Limites fisiológicos aplicados também no banco: carga de 0 a 1000 kg e 1 a 100 repetições (`workout_sets_in_bounds`). O frontend ignora séries fora disso no ranking.
- Erros de login são genéricos; não revelam se um e-mail existe.

## 1. Autenticação (Supabase Auth)
| Função (`api.js`) | Chamada |
|---|---|
| `signInEmail` login / cadastro | `POST /auth/v1/token?grant_type=password` / `POST /auth/v1/signup` |
| `signInGoogle` | `GET /auth/v1/authorize?provider=google&redirect_to=<origin+path>`; retorno em `#access_token`, validado por `GET /auth/v1/user` |
| renovação | `POST /auth/v1/token?grant_type=refresh_token` |
| `signOut` | `POST /auth/v1/logout` |

Cadastre a URL do app em Authentication > URL Configuration > Redirect URLs. Exija senha de 8+ caracteres, confirmação de e-mail e rate limit. Após `signup` sem sessão (confirmação pendente) o app mostra a mensagem de confirmação.

## 2. Perfil (`bunker_profiles`)
`id` = uid do usuário (texto), `payload` com: `display_name` (1 a 24), `tag` (`nome#1234`, minúsculas, única), `tag_locked`, `bio` (até 140), `focus` (`Hipertrofia`, `Força`, `Boxe`, `Condicionamento`), `playlist`, `top_tracks`. O `sync.js` envia o perfil com `id` = `sub` do JWT e remove o `avatar` do payload.
O trigger `bunker_guard_profile` impede trocar `user_id` e, depois que `tag_locked` é `true`, trocar a tag.

## 3. Avatar (Storage)
O app entrega imagem 256×256 já reexportada em canvas (WebP ou JPEG 0,82, sem EXIF/GPS). Bucket privado `avatars`, caminho fixo `avatars/<uid>/avatar.webp`, limite de 100 KB e MIME `image/webp` ou `image/jpeg`. Leitura: dono e amigos aceitos. Amigos baixam com `GET /storage/v1/object/authenticated/avatars/<uid>/avatar.webp` e o app converte para data URL (compatível com o CSP).

## 4. Spotify
- **Link público:** o front aceita só `https://open.spotify.com/(playlist|track|album)/<22 alfanuméricos>` e usa `GET https://open.spotify.com/oembed?url=` para título e capa (capa só de `*.scdn.co` / `*.spotifycdn.com`). Tudo que chega de outros usuários é revalidado do mesmo jeito.
- **Conta (OAuth 2.0 Authorization Code + PKCE, sem `client_secret`):** `GET https://accounts.spotify.com/authorize` com `code_challenge_method=S256`, `scope=user-top-read` e `state`; troca em `POST https://accounts.spotify.com/api/token` (`grant_type=authorization_code`, `code_verifier`); top faixas em `GET https://api.spotify.com/v1/me/top/tracks?limit=3`. O token do Spotify fica só em memória. Cadastre a Redirect URI exata no Dashboard.
- A API não distingue "ouvidas durante o treino". Para isso o backend pode cruzar `GET /v1/me/player/recently-played` com os horários de `bunker_workouts`.

## 5. Amigos
| Função | Chamada |
|---|---|
| `searchUser` | `GET /rest/v1/bunker_profiles?select=id,payload&payload->>tag=eq.<tag em minúsculas>&limit=1` |
| `listSocial` | `GET /rest/v1/friendships?or=(requester.eq.<uid>,addressee.eq.<uid>)` e `GET /rest/v1/bunker_profiles?id=in.(…)` |
| `sendRequest` | `POST /rest/v1/friendships {requester, addressee, status:'pending'}` |
| `respond` | aceitar: `PATCH /rest/v1/friendships?requester=eq.<outro>&addressee=eq.<eu>&status=eq.pending {status:'accepted'}`; recusar: `DELETE` no mesmo filtro |
| `removeFriend` | `DELETE /rest/v1/friendships?or=(and(requester.eq.A,addressee.eq.B),and(requester.eq.B,addressee.eq.A))` |

## 6. Feed, ranking e sequência
- **Histórico para gráficos (`friendProfiles`, `getPublicProfile`):** além de `lifts`, o app monta `history[exercício] = [{date, sets:[{kg,reps}]}]` (por sessão, com data) e `cardio = [{date, minutes}]`. Os minutos vêm de `GET /rest/v1/bunker_rounds?select=user_id,date,payload&user_id=in.(…)&order=date.asc&limit=500`, calculados como `completed_rounds × work_s ÷ 60` (teto de 99 rounds, 3600 s e 600 min). A RLS `rounds_friends_read` libera a leitura só para amigos aceitos.
- **Feed (`friendFeed`):** `GET /rest/v1/bunker_workouts?select=user_id,date,payload&user_id=in.(<amigos>)&order=date.desc&limit=30`. A RLS devolve só treinos de amigos aceitos.
- **Perfil público e ranking (`getPublicProfile`, `friendProfiles`):** `GET /rest/v1/bunker_workouts?user_id=in.(…)&order=date.asc&limit=2000`. O app monta `lifts[exercício] = [[{kg,reps}, …], …]` em ordem cronológica e calcula tudo no cliente com `ranking-engine.js`.
- **Fórmulas:** `1RM = carga × (1 + reps ÷ 30)`. `Pontos = round(melhor 1RM × 10) + 50 × recordes de carga + 20 × recordes de reps + round(soma dos 1RM das 3 melhores séries × 0,15)`. Recorde conta a partir do segundo treino com o exercício.
- **Sequência semanal:** semanas consecutivas (segunda a domingo, horário local) com pelo menos 2 treinos salvos. A semana atual só soma quando a meta já foi atingida e não quebra a sequência antes de acabar.
- **Limite conhecido:** como os treinos são gravados pelo próprio dono, um usuário mal-intencionado pode forjar números dentro dos limites do banco. Para um ranking à prova de fraude, mova o cálculo para uma função SQL ou Edge Function que leia `bunker_workouts` no servidor.

## 6b. Comparação direta e desempenho
- **Janela:** últimas 5 semanas (segunda a domingo, horário local), rotuladas `Sem 1` a `Atual`.
- **Curvas:** por semana, maior carga (`maxKg`) ou volume (soma de `kg × reps`) do exercício escolhido; semanas sem treino ficam sem ponto.
- **Anéis duplos:** carga máxima, total de séries e minutos de cardio na janela. Anel externo = amigo, interno = você; cada arco é `valor ÷ maior valor do par`; o número central é `(você − amigo) ÷ amigo`.
- **Desempenho individual:** o app grava cada série concluída na store local `sets` (`exercise_id`, `workout_id`, `date`, `kg`, `reps`) e cada sessão de rounds com `exercise_id: 'cardio-rounds'` e `minutes`. Esses dados continuam sincronizando pelo payload de `bunker_workouts` e `bunker_rounds`.
- **Modo demonstração:** o botão "Explorar com dados de demonstração" (Social, para visitantes) ativa 3 amigos fictícios (`marcus#3318`, `lucas#1042`, `bia#3306`) com 6 semanas de séries, cargas e cardio, tudo local, sem chamadas de rede. Sem dados próprios, "você" aparece como "Você (exemplo)". Entrar com uma conta real encerra o modo.

## 7. Sincronização
`sync.js` envia `POST /rest/v1/{bunker_workouts|bunker_rounds|bunker_profiles}` com `[{id, date, payload}]`, `Prefer: resolution=merge-duplicates,return=minimal` e o JWT do usuário (`BunkerAPI.getSyncToken`). Após `2xx` marca `sync_status: 'synced'`. Sem sessão, nada sai do aparelho. `user_id` é preenchido por `default auth.uid()`.

## 8. Cabeçalhos e CSP
`vercel.json` define `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` e a CSP, igual à do `<meta>` do `index.html`, mais `frame-ancestors 'none'` (que só vale como cabeçalho).
Em relação à CSP sugerida no pedido, foram adicionados: `https://accounts.spotify.com` e `https://api.spotify.com` em `connect-src` (sem eles o OAuth PKCE do Spotify é bloqueado), `frame-src https://open.spotify.com` (prévia embutida) e as diretivas restritivas `object-src 'none'`, `base-uri 'none'`, `form-action 'self'`, `media-src 'none'`, `manifest-src 'self'`, `worker-src 'self'`. Não há script, estilo ou manipulador de evento inline.
