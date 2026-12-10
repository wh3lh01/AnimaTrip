# Segurança

## Como reportar uma falha

Não abra uma issue pública. Use **Security → Report a vulnerability** no GitHub
(reporte privado). Responderemos assim que possível.

## O que o projeto faz para se proteger

**Dados de fora são sempre validados** (`src/lib/sanitize.ts`, com testes):
link `#r=`, viagem pública da nuvem e o próprio `localStorage` passam por um validador que

- aceita só os campos conhecidos, com tipo e tamanho máximo (200 paradas, 12 viajantes, textos cortados);
- descarta coordenadas fora do mapa, datas inválidas e cores que não sejam `#hex`;
- aceita imagens remotas só de `upload.wikimedia.org` e do Storage do próprio Supabase (evita rastreamento por pixel);
- aceita fotos locais só como `data:image/jpeg|png|webp` (nada de SVG ou HTML);
- aceita links de passeio só `https://` da Wikipédia/Wikidata (bloqueia `javascript:`).

Textos aparecem sempre como texto (React escapa); não há `innerHTML`, `eval` nem scripts inline.

**Navegador**
- CSP gerada no build (`csp.config.ts`): scripts só do próprio site; conexões e imagens só para os serviços listados.
- `public/_headers`: `frame-ancestors 'none'`/`X-Frame-Options` (sem clickjacking), `nosniff`, HSTS,
  `Referrer-Policy`, `Permissions-Policy` e `COOP`.
- Sem source maps em produção.

**Supabase** (`supabase/migrations/`)
- RLS em tudo: cada pessoa só lê, altera e apaga as próprias viagens.
- Viagem pública só abre pelo id exato, via função `get_public_trip` (não dá para listar as viagens públicas nem ver o dono).
- Dono, id e data de criação não podem ser trocados; limite de 200 viagens e 1 MB por viagem.
- Fotos: só JPEG até 3 MB, só na pasta do próprio usuário; sem sobrescrever arquivos de outros.
- A chave usada no app é a **anon** (pública por design). **Nunca** coloque a `service_role` em `.env` do front.

**Android** (`android/`)
- Só HTTPS (`usesCleartextTraffic=false` + network security config); CAs instaladas pelo usuário não valem em release.
- Sem backup do app (`allowBackup=false`, regras de extração vazias): viagens e sessão não saem do aparelho.
- O código web vai dentro do APK assinado (nada é carregado de servidor remoto); WebView sem depuração remota.
- Release com R8 (`minifyEnabled`/`shrinkResources`), `debuggable false`; a chave de assinatura fica fora do git.

**Repositório**
- `.env`, chaves (`*.jks`, `*.keystore`, `keystore.properties`) e builds no `.gitignore`.
- CI com `npm audit --audit-level=high`, lint, testes e build; Dependabot semanal (npm, Gradle e Actions).
- Workflows com permissão só de leitura.

## Checklist ao publicar

1. No Supabase: rode as migrations; em **Authentication → URL Configuration** coloque só o endereço do site
   em *Site URL* e *Redirect URLs*; ative *CAPTCHA* e confirme os limites de envio de e-mail.
2. No template de e-mail *Magic Link*, inclua `{{ .Token }}` (o app usa o código de 6 dígitos).
3. Habilite no GitHub: *Secret scanning*, *Push protection*, *Dependabot alerts* e proteção da branch `main`.
4. Guarde a keystore do Android em lugar seguro (perdeu = não atualiza mais o app na Play Store).
