# Bunker: contrato de backend

O frontend roda 100% offline com mocks em `api.js`. Este documento define o que o backend (sugestão: Supabase) precisa expor para substituir cada mock sem mexer na UI. Todos os endpoints exigem HTTPS, JWT do usuário em `Authorization: Bearer <jwt>` e **Row Level Security** ativa.

Regras gerais
- Nenhum `client_secret`, `service_role` ou chave privada no frontend. Só a `anon key` (pública) e o `client_id` do Spotify (público em PKCE).
- O frontend nunca grava senha, e-mail ou token em `localStorage`/IndexedDB. O JWT vive em memória (`getToken` do `sync.js`).
- Erros devem ser genéricos (`{"error":"invalid"}`), sem revelar se um e-mail ou tag existe.
- IDs de registros locais são UUID gerados no aparelho. `POST` deve ser idempotente (upsert por `id`).

## 1. Autenticação
Supabase Auth.
| Ação | Chamada |
|---|---|
| Criar conta / entrar (e-mail) | `POST /auth/v1/signup`, `POST /auth/v1/token?grant_type=password` |
| Google | `GET /auth/v1/authorize?provider=google&redirect_to=<origin>` (OAuth no servidor) |
| Sair | `POST /auth/v1/logout` |

Mapeamento no front: `BunkerAPI.signInEmail`, `signInGoogle`, `signOut`, `getSyncToken` (deve devolver o `access_token` atual).
Exigir: senha mínima 8, rate limit por IP/e-mail, confirmação de e-mail, CAPTCHA se o campo honeypot (`website`) vier preenchido em qualquer rota de cadastro.

## 2. Perfil
Tabela `bunker_profiles` (`id text pk` = uid do usuário, `date timestamptz`, `payload jsonb`) ou colunas explícitas:

| Campo | Regra |
|---|---|
| `display_name` | 1 a 24 caracteres |
| `user_tag` | `^[a-z0-9]{1,12}#\d{4}$`, **único e imutável** (gerado no primeiro salvamento; rejeitar `UPDATE` que mude a tag) |
| `bio` | até 140 caracteres |
| `focus` | enum: `Hipertrofia`, `Força`, `Boxe`, `Condicionamento` |
| `avatar_path` | caminho no Storage (seção 3) |
| `playlist` | `{kind, id, url, title, cover}` validado (seção 4) |
| `top_tracks` | até 3 itens `{name, artist, cover, url}` |

- `PUT /rest/v1/bunker_profiles` com `Prefer: resolution=merge-duplicates` (é o que o `sync.js` já faz).
- RLS: dono lê/escreve; amigos aceitos leem apenas campos públicos (view `public_profiles`).
- O backend **revalida tudo**: tamanhos, enum, URL do Spotify e `cover` (somente `https` em `*.scdn.co` / `*.spotifycdn.com`).

## 3. Avatar (Storage)
O frontend entrega uma imagem já sanitizada: recortada em 256×256, reexportada via canvas em WebP/JPEG qualidade 0,82 (sem EXIF/GPS), máximo 5 MB de origem.

- Bucket privado `avatars`, caminho `avatars/<uid>/avatar.webp`, `upsert=true`.
- `POST /storage/v1/object/avatars/<uid>/avatar.webp` com `Content-Type: image/webp` (ou `image/jpeg`).
- Policies: `INSERT/UPDATE` somente onde `(storage.foldername(name))[1] = auth.uid()::text`; leitura para o dono e amigos aceitos via URL assinada (`POST /storage/v1/object/sign/avatars/...`, expiração curta).
- Validar no servidor: tamanho máximo 100 KB, MIME real por magic bytes, dimensão 256×256. Nunca confiar no que o cliente declarou.
- O `sync.js` remove `avatar` do payload; o upload é uma chamada separada.

## 4. Spotify
**Vínculo por URL (já funciona sem backend).** O front valida `https://open.spotify.com/(playlist|track|album)/<22 alfanuméricos>` e consulta `GET https://open.spotify.com/oembed?url=<url canônica>` para título e capa. O backend deve repetir a validação ao receber `playlist`.

**Conta (OAuth 2.0 Authorization Code + PKCE, sem `client_secret`).**
1. Front: preencher `SPOTIFY.clientId` em `api.js` e registrar no Spotify Dashboard a Redirect URI exata (`https://<dominio>/index.html`).
2. `GET https://accounts.spotify.com/authorize` com `response_type=code`, `client_id`, `scope=user-top-read`, `redirect_uri`, `code_challenge_method=S256`, `code_challenge`, `state`.
3. Callback `?code=&state=`: front confere `state` e troca em `POST https://accounts.spotify.com/api/token` (`grant_type=authorization_code`, `code`, `redirect_uri`, `client_id`, `code_verifier`).
4. O `access_token` fica **só em memória**. `GET https://api.spotify.com/v1/me/top/tracks?limit=3&time_range=short_term` preenche `top_tracks`.

Observação de produto: a API do Spotify não separa "ouvidas durante o treino". Para isso o backend deve agregar `GET /v1/me/player/recently-played` (scope `user-read-recently-played`) cruzando com os horários de `bunker_workouts`/`bunker_rounds`, e expor:

`GET /functions/v1/spotify-workout-top` → `200 {"tracks":[{"name","artist","cover","url"}]}` (máx. 3).

Se o app for movido para refresh token, a troca deve acontecer numa Edge Function (`POST /functions/v1/spotify-token`), mantendo qualquer segredo apenas no servidor.

## 5. Amigos
Tabelas: `friendships (requester uuid, addressee uuid, status text check in ('pending','accepted'), created_at)` com par único e `requester <> addressee`.

| Endpoint | Corpo / resposta |
|---|---|
| `GET /functions/v1/users/search?tag=nome#1234` | `200 {"user":{"tag","name","focus"}\|null,"status":"none\|friend\|outgoing\|incoming"}`. Rate limit; só correspondência exata de tag. |
| `POST /functions/v1/friends/request` | `{"tag"}` → `201`/`409` |
| `POST /functions/v1/friends/respond` | `{"tag","accept":true\|false}` |
| `DELETE /functions/v1/friends/{tag}` | remove a amizade |
| `GET /functions/v1/friends` | `{"friends":[…],"incoming":[…],"outgoing":[…]}` (campos `tag,name,focus`) |
| `GET /functions/v1/friends/{tag}/profile` | perfil público: `name,bio,focus,avatar_url,playlist,top_tracks,lifts`. `403` se não forem amigos aceitos. |

`lifts` é `{ "<exercício>": [ [ {"kg":100,"reps":5}, … ], … ] }`, uma lista de sessões em ordem cronológica, que é o formato que `BunkerRank.statsFromSessions` consome.

## 6. Ranking por exercício
O cálculo é determinístico e está em `ranking-engine.js`. O backend deve reproduzi-lo para impedir fraude:

- `1RM = carga × (1 + reps ÷ 30)`
- `Pontos = round(melhor_1RM × 10) + 50 × recordes_de_carga + 20 × recordes_de_reps + round(soma_dos_1RM_das_3_melhores_séries × 0,15)`
- Recorde de carga/reps: a maior carga (ou nº de reps) de um treino supera todos os anteriores. O primeiro treino é só base.

`GET /functions/v1/ranking?exercise=<nome>&mode=points|rm` → `200 {"entries":[{"tag","name","avatar_url","best1RM","bestSet":{"kg","reps"},"points"}]}`, contendo o usuário e seus amigos aceitos, ordenado de forma decrescente. Recalcular no servidor a partir de `bunker_workouts`; ignorar valores calculados pelo cliente. Aplicar teto de plausibilidade (por exemplo carga ≤ 1000 kg, reps ≤ 100).

## 7. Sincronização
`sync.js` envia `POST /rest/v1/{bunker_workouts|bunker_rounds|bunker_profiles}` com corpo `[{id, date, payload}]`, `Prefer: resolution=merge-duplicates,return=minimal` e `apikey` + `Authorization: Bearer <jwt>`. Após `2xx`, marca `sync_status: 'synced'` localmente. RLS: `id`/dono = `auth.uid()`. Ativação: `BunkerSync.configure({url, anonKey, getToken})` em `app.js` (boot).

## 8. Cabeçalhos e CSP
`vercel.json` já define `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` e uma CSP completa (inclui `frame-ancestors 'none'`). Ao trocar o host do Supabase, ajustar `connect-src` tanto no `vercel.json` quanto no `<meta>` do `index.html`.

## 9. Mapeamento REST direto (implementado em `api.js`)
O frontend fala direto com Supabase Auth e PostgREST (sem Edge Functions), com `apikey` + `Authorization: Bearer <access_token>`. Tokens só em memória; ao recarregar é preciso entrar de novo. O retorno do Google chega no `#access_token` e é validado em `GET /auth/v1/user`. Cadastre `https://<dominio>/index.html` em Authentication, URL Configuration, Redirect URLs.

| Função do front | Chamada |
|---|---|
| `signInEmail` (login / cadastro) | `POST /auth/v1/token?grant_type=password` / `POST /auth/v1/signup` |
| `signInGoogle` | `GET /auth/v1/authorize?provider=google&redirect_to=<origin>` |
| refresh | `POST /auth/v1/token?grant_type=refresh_token` |
| `searchUser` | `GET /rest/v1/bunker_profiles?select=id,payload&payload->>tag=eq.<tag em minúsculas>&limit=1` |
| `listSocial` | `GET /rest/v1/friendships?or=(requester.eq.<uid>,addressee.eq.<uid>)` e `GET bunker_profiles?id=in.(…)` |
| `sendRequest` | `POST /rest/v1/friendships {requester, addressee, status:'pending'}` |
| `respond` | aceitar: `PATCH friendships?requester=eq.<outro>&addressee=eq.<eu>&status=eq.pending {status:'accepted'}`; recusar: `DELETE` no mesmo filtro |
| `removeFriend` | `DELETE friendships?or=(and(requester.eq.A,addressee.eq.B),and(requester.eq.B,addressee.eq.A))` |
| `getPublicProfile` / `friendProfiles` | `bunker_profiles`, `GET bunker_workouts?user_id=in.(…)&order=date.asc` e avatar em `GET /storage/v1/object/authenticated/avatars/<uid>/avatar.webp` |

As tags são gravadas em minúsculas (`makeTag`), e a busca normaliza a entrada para minúsculas.

### Esquema e RLS mínimos
```sql
create table bunker_profiles (id text primary key, date timestamptz, payload jsonb not null);
create table bunker_workouts (id text primary key, user_id uuid not null default auth.uid(), date timestamptz, payload jsonb not null);
create table bunker_rounds   (id text primary key, user_id uuid not null default auth.uid(), date timestamptz, payload jsonb not null);
create table friendships (
  requester uuid not null default auth.uid(), addressee uuid not null,
  status text not null check (status in ('pending','accepted')), created_at timestamptz default now(),
  check (requester <> addressee));
create unique index friendships_pair on friendships (least(requester, addressee), greatest(requester, addressee));
create unique index bunker_profiles_tag on bunker_profiles ((payload->>'tag'));
alter table bunker_profiles enable row level security;
alter table bunker_workouts enable row level security;
alter table bunker_rounds enable row level security;
alter table friendships enable row level security;

create policy prof_read  on bunker_profiles for select to authenticated using (true);
create policy prof_write on bunker_profiles for insert to authenticated with check (id = auth.uid()::text);
create policy prof_upd   on bunker_profiles for update to authenticated using (id = auth.uid()::text) with check (id = auth.uid()::text);

create policy wk_own   on bunker_workouts for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy wk_friend on bunker_workouts for select to authenticated using (exists (
  select 1 from friendships f where f.status = 'accepted' and
  ((f.requester = auth.uid() and f.addressee = user_id) or (f.addressee = auth.uid() and f.requester = user_id))));
create policy rd_own   on bunker_rounds for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy fr_read on friendships for select to authenticated using (requester = auth.uid() or addressee = auth.uid());
create policy fr_send on friendships for insert to authenticated with check (requester = auth.uid() and status = 'pending');
create policy fr_acc  on friendships for update to authenticated using (addressee = auth.uid()) with check (status = 'accepted');
create policy fr_del  on friendships for delete to authenticated using (requester = auth.uid() or addressee = auth.uid());
```
Limitações conhecidas: `bunker_profiles` fica legível para qualquer usuário autenticado (necessário para buscar por tag; exponha só campos públicos se quiser restringir, via view). O ranking dos amigos é calculado no cliente a partir de `bunker_workouts`, e esses dados são editáveis pelo próprio dono. Para ranking à prova de fraude, mova o cálculo para uma função SQL ou Edge Function, como descrito na seção 6.
