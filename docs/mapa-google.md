# Mapa do Google — por que não aparecia e como ativar

## O que estava errado

A tela de emergências usava **Leaflet com tiles públicos do OpenStreetMap**. Três
problemas apareciam como "mapa não carrega":

1. o tile vinha de CDN externa e, em rede com bloqueio/proxy, o container ficava
   cinza — sem erro visível;
2. o mapa não tinha a sua posição até você clicar em "Usar minha localização",
   então abria no centro genérico de São Paulo;
3. a única ação de navegação era **Waze**. Não existia rota no Google Maps.

## O que mudou

- O mapa agora é a **Google Maps JavaScript API** (biblioteca oficial).
- A chave vem do servidor em `GET /api/configuracoes`, lida da variável
  `BSFM_GOOGLE_MAPS_KEY` — a chave **não** entra no bundle do JavaScript.
- Cada unidade tem o botão **Rota** que abre
  `https://www.google.com/maps/dir/?api=1&origin=<você>&destination=<unidade>&travelmode=driving`.
  No celular esse link abre o app do Google Maps; no computador, o site.
- A unidade mais próxima ganha um cartão de destaque com km e tempo estimado.
- Sem chave configurada, a tela **não fica sem mapa**: usa o Google Maps
  incorporado (`/maps/embed/v1/view`), que só precisa da chave. Se nem a chave
  existir, aparece um aviso explicando o que falta — a lista e as rotas continuam.

## Passo a passo para criar a chave

1. Abra <https://console.cloud.google.com/> e crie um projeto (ex.: `bsfm-app`).
2. Ative o faturamento. **O Google Maps exige cartão**, mesmo no nível gratuito.
   O crédito mensal de US$ 200 cobre com folga o uso de um app pequeno.
3. Em **APIs & Services › Library**, ative:
   - **Maps JavaScript API** (obrigatória — é a que desenha o mapa)
   - **Maps Embed API** (para o modo reserva sem JS)
   - opcional: **Geocoding API** (se um dia buscar por endereço)
4. Em **APIs & Services › Credentials › Create credentials › API key**, copie a
   chave (começa com `AIza`).
5. **Restrinja a chave** (passo que quase todo mundo pula):
   - *Application restrictions* → **Websites**
   - sites: `https://bsfm-v2.onrender.com/*`, `http://localhost:5173/*`,
     `http://127.0.0.1:5173/*`
   - *API restrictions* → só **Maps JavaScript API** e **Maps Embed API**
6. Guarde a chave. Ela é pública por natureza (o navegador precisa dela), mas a
   restrição por site impede que outra pessoa use a sua cota.

## Onde colocar a chave

### No computador

O servidor lê a variável de ambiente. No PowerShell, antes de subir a API:

```powershell
$env:BSFM_GOOGLE_MAPS_KEY = "AIza...sua-chave..."
$env:BSFM_GEMINI_API_KEY  = "AIza...sua-chave-de-ia..."
```

Ou crie `v2/backend/BSFM.Api/.env.local` (já ignorado pelo git) e carregue com:

```powershell
Get-Content .env.local | ForEach-Object {
  if ($_ -match '^\s*([^#=]+)=(.*)$') { Set-Item "env:$($matches[1].Trim())" $matches[2].Trim() }
}
```

### No Render (produção)

Serviço **bsfm-v2** → **Environment** → adicione:

```dotenv
BSFM_GOOGLE_MAPS_KEY=AIza...sua-chave...
```

O `render.yaml` já declara a variável com `sync: false`, então o valor é
preenchido no painel e nunca vai para o repositório.

## Como conferir que funcionou

```bash
curl https://bsfm-v2.onrender.com/api/configuracoes
```

```json
{
  "mapa": { "provedor": "google", "chave": "AIza...", "guia": "docs/mapa-google.md" },
  "visao": { "disponivel": true, "provedor": "gemini", "modelo": "gemini-2.5-flash" }
}
```

Se `provedor` vier `"fallback"`, a variável não chegou ao processo — confira o
nome exato e faça um novo deploy (variável de ambiente só é lida na inicialização).

## Custo

O Maps JS API cobra por *map load*. Com o crédito mensal de US$ 200, um app de
uso pessoal/institucional pequeno fica dentro do gratuito. Para acompanhar:
**Google Cloud › Billing › Budgets & alerts** — crie um alerta em US$ 1 para
saber de qualquer surpresa.

## Segurança da chave

- A chave do mapa **é** visível no navegador. Isso é esperado; o que protege é a
  restrição por domínio e por API.
- Já a chave do Gemini **não** deve ser exposta: ela fica no servidor ou, no modo
  local, no `localStorage` de quem usa. Ver `docs/ia-reconhecimento.md`.
