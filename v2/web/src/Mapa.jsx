import { useEffect, useRef, useState } from 'react'
import { api } from './api.js'

/* ============================================================================
   Mapa das unidades de saúde — Google Maps.

   Antes: Leaflet + tiles do OpenStreetMap, sem chave. O mapa aparecia cinza em
   rede com bloqueio de CDN e não tinha rota. Agora:

   - usa a Google Maps JavaScript API (a chave vem de /api/configuracoes, que a
     lê de BSFM_GOOGLE_MAPS_KEY no servidor — a chave nunca fica no bundle);
   - centraliza na sua posição e mostra a unidade mais próxima em destaque;
   - cada marcador abre um balão com "Rota no Google Maps" e telefone;
   - se a chave faltar ou o script não carregar, cai para um mapa estático do
     próprio Google Maps Embed, que também não exige a biblioteca JS.

   Nenhum caminho deixa a tela sem mapa: é a tela de emergência.
   ========================================================================== */

const CENTRO_PADRAO = { lat: -23.5505, lng: -46.6333 }
const ID_SCRIPT = 'bsfm-google-maps'

let carregando = null

/** Carrega a Maps JS API uma única vez, mesmo com vários componentes na tela. */
function carregarGoogleMaps(chave) {
  if (window.google?.maps) return Promise.resolve(window.google.maps)
  if (carregando) return carregando

  carregando = new Promise((resolver, rejeitar) => {
    const existente = document.getElementById(ID_SCRIPT)
    if (existente) {
      existente.addEventListener('load', () => resolver(window.google.maps))
      existente.addEventListener('error', () => rejeitar(new Error('google_maps_indisponivel')))
      return
    }

    const script = document.createElement('script')
    script.id = ID_SCRIPT
    script.async = true
    script.defer = true
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(chave)}&language=pt-BR&region=BR&loading=async`
    script.onload = () => (window.google?.maps ? resolver(window.google.maps) : rejeitar(new Error('google_maps_vazio')))
    script.onerror = () => {
      carregando = null
      rejeitar(new Error('google_maps_indisponivel'))
    }
    document.head.appendChild(script)
  }).catch((falha) => {
    // Permite nova tentativa no próximo remount em vez de fixar o erro.
    carregando = null
    throw falha
  })

  return carregando
}

/** URL do mapa incorporado — funciona sem a biblioteca JS, só com a chave. */
function urlIncorpado(chave, centro, zoom = 13) {
  const q = `${centro.lat},${centro.lng}`
  return `https://www.google.com/maps/embed/v1/view?key=${encodeURIComponent(chave)}&center=${q}&zoom=${zoom}&language=pt-BR`
}

/** Rota no Google Maps (link universal): abre o app no celular, o site no PC. */
export function urlRota(destino, origem = null) {
  const params = new URLSearchParams({
    api: '1',
    destination: `${destino.lat},${destino.lng}`,
    travelmode: 'driving',
    dir_action: 'navigate',
  })
  if (origem) params.set('origin', `${origem.lat},${origem.lng}`)
  return `https://www.google.com/maps/dir/?${params.toString()}`
}

/** Mapa de busca por nome — usado quando só existe o endereço. */
export function urlBusca(consulta) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(consulta)}`
}

function escapar(texto) {
  return String(texto ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function balao(ponto, posicao) {
  const rota = urlRota(ponto, posicao)
  const telefone = String(ponto.telefone ?? '').replace(/\D/g, '')
  const km = ponto.distancia != null ? `<span style="color:#1f7a54;font-weight:700">${ponto.distancia.toFixed(1)} km de você</span><br>` : ''

  return `
    <div style="font-family:Inter,system-ui,sans-serif;max-width:260px;line-height:1.45">
      <strong style="font-size:14px">${escapar(ponto.nome)}</strong>
      <div style="font-size:12px;color:#58675d;margin:4px 0 8px">${escapar(ponto.endereco ?? '')}</div>
      <div style="font-size:12px;margin-bottom:8px">${km}${escapar(ponto.tipo ?? '')}</div>
      <a href="${rota}" target="_blank" rel="noreferrer"
         style="display:inline-block;padding:7px 12px;border-radius:999px;background:#2f9e6e;color:#fff;text-decoration:none;font-size:12px;font-weight:700">
        Rota no Google Maps
      </a>
      ${telefone ? `<a href="tel:${telefone}" style="display:inline-block;margin-left:6px;padding:7px 12px;border-radius:999px;border:1px solid #d1dbca;color:#17211b;text-decoration:none;font-size:12px;font-weight:700">Ligar</a>` : ''}
    </div>`
}

export default function Mapa({ pontos = [], posicao = null, altura = 300 }) {
  const container = useRef(null)
  const mapa = useRef(null)
  const marcadores = useRef([])
  const info = useRef(null)
  const [estado, setEstado] = useState('carregando') // carregando | google | incorporado | erro
  const [chave, setChave] = useState(null)

  // 1) Descobre a chave do mapa no servidor.
  useEffect(() => {
    let ativo = true
    api
      .configuracoes()
      .then((config) => {
        if (!ativo) return
        setChave(config?.mapa?.chave ?? null)
        if (!config?.mapa?.chave) setEstado('incorporado')
      })
      .catch(() => ativo && setEstado('incorporado'))
    return () => {
      ativo = false
    }
  }, [])

  const centro = posicao ?? (pontos[0] ? { lat: pontos[0].lat, lng: pontos[0].lng } : CENTRO_PADRAO)

  // 2) Com chave, carrega a biblioteca e cria o mapa uma vez.
  useEffect(() => {
    if (!chave || !container.current || mapa.current) return
    let cancelado = false

    carregarGoogleMaps(chave)
      .then((maps) => {
        if (cancelado || !container.current || mapa.current) return

        const instancia = new maps.Map(container.current, {
          center: centro,
          zoom: 12,
          disableDefaultUI: false,
          zoomControl: true,
          streetViewControl: false,
          mapTypeControl: false,
          fullscreenControl: true,
          clickableIcons: false,
          // Estilo sóbrio, coerente com o design "soft clean".
          styles: [
            { featureType: 'poi.business', stylers: [{ visibility: 'off' }] },
            { featureType: 'transit', elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
          ],
        })

        info.current = new maps.InfoWindow()
        mapa.current = instancia
        setEstado('google')

        maps.event.addListener(instancia, 'click', () => info.current?.close())
      })
      .catch(() => {
        if (!cancelado) setEstado('incorporado')
      })

    return () => {
      cancelado = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave])

  // 3) Marcadores: recriados quando pontos/posição mudam.
  useEffect(() => {
    const maps = window.google?.maps
    const instancia = mapa.current
    if (!maps || !instancia || estado !== 'google') return

    for (const marcador of marcadores.current) marcador.setMap(null)
    marcadores.current = []

    const limites = new maps.LatLngBounds()

    // Você: ponto verde com halo.
    if (posicao) {
      const eu = new maps.Marker({
        position: posicao,
        map: instancia,
        title: 'Sua localização',
        zIndex: 999,
        icon: {
          path: maps.SymbolPath.CIRCLE,
          scale: 8,
          fillColor: '#2f9e6e',
          fillOpacity: 1,
          strokeColor: '#ffffff',
          strokeWeight: 3,
        },
      })
      marcadores.current.push(eu)
      limites.extend(posicao)
    }

    pontos.slice(0, 150).forEach((ponto, indice) => {
      const marcador = new maps.Marker({
        position: { lat: ponto.lat, lng: ponto.lng },
        map: instancia,
        title: ponto.nome,
        // A mais próxima ganha destaque (pin maior e vermelho).
        icon: {
          path: maps.SymbolPath.CIRCLE,
          scale: indice === 0 && posicao ? 10 : 6.5,
          fillColor: indice === 0 && posicao ? '#c45454' : '#1f7a54',
          fillOpacity: 0.95,
          strokeColor: '#ffffff',
          strokeWeight: 2,
        },
      })

      marcador.addListener('click', () => {
        info.current?.setContent(balao(ponto, posicao))
        info.current?.open({ map: instancia, anchor: marcador })
      })

      marcadores.current.push(marcador)
      limites.extend({ lat: ponto.lat, lng: ponto.lng })
    })

    try {
      if (!limites.isEmpty()) {
        instancia.fitBounds(limites, 40)
        // Um único ponto não deve dar zoom máximo.
        if (pontos.length + (posicao ? 1 : 0) <= 1) instancia.setZoom(14)
      }
    } catch {
      /* bounds inválidos não derrubam a tela */
    }
  }, [pontos, posicao, estado])

  // 4) Sem chave (ou falha da biblioteca): mapa incorporado do Google, com a
  //    posição do usuário como centro. Se nem isso, a lista continua na tela.
  if (estado === 'incorporado') {
    return (
      <div className="mapa-wrap">
        {chave ? (
          <iframe
            className="mapa"
            style={{ height: altura, border: 0 }}
            src={urlIncorpado(chave, centro)}
            title="Mapa das unidades de saúde"
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            allowFullScreen
          />
        ) : (
          <div className="mapa mapa-sem-chave" style={{ height: altura }}>
            <div>
              <div className="mapa-sem-chave-pin" aria-hidden="true">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 3 3 5v16l6-2 6 2 6-2V3l-6 2-6-2Zm0 0v16m6-14v16" />
                </svg>
              </div>
              <strong>Mapa do Google ainda não configurado</strong>
              <p>
                Falta a chave <code>BSFM_GOOGLE_MAPS_KEY</code> no servidor. A lista de unidades e a rota
                continuam funcionando — a rota abre no Google Maps normalmente.
              </p>
              <p className="mapa-sem-chave-dica">
                Passo a passo no repositório: <code>docs/mapa-google.md</code>.
              </p>
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="mapa-wrap">
      <div ref={container} className="mapa" style={{ height: altura }} aria-label="Mapa das unidades de saúde" />
      {estado === 'carregando' && (
        <div className="mapa-carregando" style={{ height: altura }}>
          <span className="mapa-pulso" />
          <p>Carregando o mapa…</p>
        </div>
      )}
    </div>
  )
}
