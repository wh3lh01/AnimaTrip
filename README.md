# Rota Animada

Monte uma viagem com várias paradas, escolha o transporte de cada trecho, anime o
trajeto no mapa e grave um vídeo (MP4/WebM) — tudo no navegador.

- Paradas por busca ou clique no mapa; 8 modos por trecho (carro, moto, ônibus, bike, a pé, trem, barco, avião)
- Viajantes com avatar (emoji ou foto) que descem do veículo em cada parada e sobem de novo — inclusive em outro veículo
- Comboio: mais de um veículo no mesmo trecho (ex.: carro + moto), cada um com seus viajantes
- Passeios por parada: escolha entre os famosos da região (Wikidata, ordenado pelo nº de Wikipédias) ou busque pelo nome (Wikipédia, perto da parada primeiro) ou digite só o nome; no vídeo, a chegada mostra os escolhidos, na ordem da lista (sem escolha, os famosos automáticos, se ligados)
- Rotas reais nas ruas (carro/ônibus/bike/a pé); voo em arco geodésico; trem/barco em linha reta
- Animação com câmera que segue o veículo e enquadra cada trecho (mapa sempre plano, norte para cima)
- Datas espertas: o calendário abre no mês da parada anterior (ou da última data usada), atalhos "mesmo dia / +1 dia / +2 dias / +1 semana" e, ao mudar uma data, opção de mover junto as paradas seguintes
- Diário: data, nota e foto por parada; título, estatísticas e legenda por modo
- Vídeo de 6 s a 10 min (atalhos 20 s, 1, 2, 5 e 10 min), 720p/1080p em 16:9, 9:16 ou 1:1, com título, cartões das paradas e atribuição gravados no vídeo
- Várias rotas independentes na mesma viagem (cada uma com cor, paradas e transportes; viajantes compartilhados); rotas vinculadas animam juntas no vídeo numa linha do tempo por dias (a data da parada é o dia de chegada; dias sem viagem passam mais rápido)
- Paradas podem ser ocultadas (saem do mapa, da rota e do vídeo) e a lista de paradas de cada rota pode ser minimizada
- Busca: cidades (Open-Meteo/GeoNames) + lugares (Photon) em paralelo; Enter procura o endereço (Nominatim, Brasil primeiro); CEP (BrasilAPI/ViaCEP) e coordenadas
- Interface em português ou inglês (PT | EN)
- Imagem PNG, link compartilhável sem servidor (`#r=…`) e, com Supabase, conta + viagens na nuvem + link público com fotos

## Rodando

Requer Node 20+.

```bash
npm install
npm run dev        # http://localhost:5174
npm test           # testes unitários (vitest)
npm run build      # typecheck + build de produção em dist/
npm run lint       # oxlint
```

Sem configuração nenhuma a app funciona 100% local (estado salvo no `localStorage`).

## Nuvem (Supabase) — opcional

1. Crie um projeto em <https://supabase.com>.
2. No **SQL Editor**, rode `supabase/migrations/20261209000000_trips.sql`
   (cria a tabela `trips` com RLS e o bucket público `photos`).
3. Em **Authentication → URL Configuration**, adicione `http://localhost:5174` (e o domínio de produção) às URLs de redirecionamento.
4. Copie `.env.example` para `.env` e preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` (Project Settings → API).
5. Reinicie `npm run dev`. O painel **Conta e nuvem** passa a permitir login por link mágico,
   salvar/abrir/apagar viagens e **Publicar link** (`?viagem=<id>`, inclui fotos).

As fotos são reduzidas para 1024 px no navegador e enviadas ao Storage em `photos/<user_id>/…`.

## Publicar o site

Qualquer hospedagem de site estático serve. Recomendado: **Cloudflare Pages** ou **Netlify**, que leem
`public/_headers` (cabeçalhos de segurança) automaticamente.

- Comando de build: `npm run build` · pasta publicada: `dist` · Node 22
- Variáveis de ambiente: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (opcionais) e `VITE_SITE_URL` (endereço final, https)
- A CSP é gerada no build a partir dessas variáveis (`csp.config.ts`): se trocar de serviço de mapa/busca, inclua o host lá.

Antes de publicar, siga o checklist de [SECURITY.md](SECURITY.md).

## App Android

Veja [ANDROID.md](ANDROID.md): `npm run android:debug` gera um APK de teste; o release assinado usa uma chave que fica fora do git.

## Arquitetura

```
src/
  App.tsx                 layout + abertura de links (#r= / ?viagem=)
  store.ts                estado (zustand + persist no localStorage)
  hooks/useRouting.ts     recalcula trechos quando paradas/modos mudam
  components/             UI (painel, busca, paradas+diário, ajustes, conta, palco do mapa)
  map/
    MapController.ts      dono do MapLibre: camadas, câmera, animação, gravação, imagem
    timeline.ts           roteiro da animação (puro, testado)
    overlay.ts            desenho de título/legenda/cartões/atribuição em canvas 2D
  lib/
    config.ts             modos, estilos de mapa, formatos, exemplo
    geo.ts                haversine, grande círculo, interpolação (puro, testado)
    services.ts           Valhalla + OSRM de reserva (rotas), Photon/Nominatim (busca)
    share.ts              link compartilhável (puro, testado)
    cloud.ts, supabase.ts persistência na nuvem
supabase/migrations/      schema + RLS + storage
```

O vídeo é gerado num canvas 2D que compõe, a cada quadro, o canvas WebGL do mapa
(`preserveDrawingBuffer`) e o canvas da sobreposição; esse canvas alimenta
`captureStream()` + `MediaRecorder`. A gravação é em tempo real — a aba precisa ficar visível.

## Serviços externos e limites

| Uso | Serviço | Observação |
|---|---|---|
| Mapa vetorial | [OpenFreeMap](https://openfreemap.org) | gratuito, sem chave |
| Satélite | Esri World Imagery | gratuito com atribuição; **revise os termos antes de uso comercial** (alternativa: MapTiler) |
| Rotas | Valhalla da FOSSGIS (`valhalla1.openstreetmap.de`); reserva: OSRM (`routing.openstreetmap.de`) | servidores comunitários, sem SLA (no máx. 2 pedidos simultâneos) — para produção use instância própria ou um provedor pago |
| Busca | Photon (komoot) → fallback Nominatim | Nominatim: máx. 1 req/s; para produção, Photon próprio ou provedor pago |
| Passeios | Wikidata Query Service → Wikipédia | consultas levam alguns segundos; resultado fica em cache por 30 dias no navegador |

Dados © OpenStreetMap (ODbL). A atribuição é desenhada no mapa e no vídeo.

## Próximos passos sugeridos

- Traçado real de trem/barco (dados OSM/GTFS, como faz o lenamaps com PMTiles por modo)
- Render no servidor (headless + ffmpeg) para 4K e vídeos que não dependem da aba aberta
- GIF, trilha sonora, importação de GPX, linha do tempo de posts por parada
