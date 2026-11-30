import { useEffect, useMemo, useRef, useState } from 'react'
import Mapa, { urlBusca, urlRota } from './Mapa.jsx'
import { Icone } from './Icones.jsx'

/* ============================================================================
   Rede de saúde da Grande São Paulo.

   A base vem do CNES (Cadastro Nacional de Estabelecimentos de Saúde), via API
   de Dados Abertos do SUS, e é servida como JSON estático em /dados/saude-sp.json.
   O arquivo é carregado só quando esta seção abre — não pesa no bundle do app.

   Campos por registro: n=nome, ti=tipo, e=endereço, b=bairro, f=telefone,
   la/lo=coordenadas, es=esfera administrativa, sus=atende pelo SUS, mu=município.

   Ordenação: quando há posição, a lista é sempre por distância crescente e cada
   card mostra km + tempo estimado. A rota abre no Google Maps (link universal,
   com origem = sua posição quando ela é conhecida).
   ========================================================================== */

const FILTROS = [
  ['todos', 'Todas'],
  ['Hospital', 'Hospitais'],
  ['UPA', 'UPA'],
  ['Pronto atendimento', 'Pronto atendimento'],
  ['UBS / Posto', 'UBS e postos'],
  ['Policlínica', 'Policlínicas'],
]

// Centro de São Paulo: usado só para o mapa abrir num lugar coerente enquanto a
// permissão de localização não chega. A distância nunca é inventada com ele.
const CENTRO_SP = { la: -23.5505, lo: -46.6333 }

function distanciaKm(a, b) {
  const raio = 6371
  const rad = (g) => (g * Math.PI) / 180
  const dLat = rad(b.la - a.lat)
  const dLng = rad(b.lo - a.lng)
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.la)) * Math.sin(dLng / 2) ** 2
  return 2 * raio * Math.asin(Math.sqrt(h))
}

const numero = (v, casas = 1) =>
  (v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas })

/** Tempo de carro estimado a 30 km/h médios — referência, não promessa. */
function tempoEstimado(km) {
  if (km == null) return ''
  const minutos = Math.max(2, Math.round((km / 30) * 60))
  if (minutos < 60) return `${minutos} min`
  return `${Math.floor(minutos / 60)} h ${minutos % 60} min`
}

/** Converte o registro curto do CNES no formato que o Mapa entende. */
function paraMapa(u, posicao) {
  return {
    lat: u.la,
    lng: u.lo,
    nome: u.n,
    endereco: [u.e, u.b, u.mu].filter(Boolean).join(' · '),
    tipo: u.ti,
    telefone: u.f,
    distancia: posicao ? u.distancia : null,
  }
}

export default function Emergencias({ posicao, localizar, buscandoLocal }) {
  const [base, setBase] = useState(null)
  const [erro, setErro] = useState('')
  const [busca, setBusca] = useState('')
  const [tipo, setTipo] = useState('todos')
  const [soSus, setSoSus] = useState(false)
  const [limite, setLimite] = useState(30)
  const jaLocalizou = useRef(false)

  // 1) Base CNES sob demanda.
  useEffect(() => {
    let ativo = true
    fetch('/dados/saude-sp.json')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d) => ativo && setBase(d))
      .catch(() => ativo && setErro('Não foi possível carregar a rede de saúde.'))
    return () => {
      ativo = false
    }
  }, [])

  // 2) Pede a localização sozinho na primeira vez que a seção aparece. Sem isso
  //    a lista abria sem distância nenhuma e o mapa ficava no centro genérico.
  //
  //    No StrictMode o React monta, desmonta e monta de novo. Se o ref fosse
  //    marcado no agendamento, o segundo mount ficaria bloqueado e nada seria
  //    pedido. Aqui o ref só vira "já localizei" quando o pedido realmente sai.
  useEffect(() => {
    if (jaLocalizou.current || posicao || buscandoLocal) return

    const t = setTimeout(() => {
      if (jaLocalizou.current) return
      jaLocalizou.current = true
      localizar?.()
    }, 400)

    return () => clearTimeout(t)
  }, [posicao, buscandoLocal, localizar])

  const filtrados = useMemo(() => {
    if (!base) return []
    const termo = busca.trim().toLowerCase()

    const lista = base.filter((u) => {
      if (tipo !== 'todos' && u.ti !== tipo) return false
      if (soSus && !u.sus) return false
      if (!termo) return true
      return (
        (u.n ?? '').toLowerCase().includes(termo) ||
        (u.b ?? '').toLowerCase().includes(termo) ||
        (u.mu ?? '').toLowerCase().includes(termo) ||
        (u.e ?? '').toLowerCase().includes(termo)
      )
    })

    if (!posicao) return lista
    return lista
      .map((u) => ({ ...u, distancia: distanciaKm(posicao, u) }))
      .sort((a, b) => a.distancia - b.distancia)
  }, [base, busca, tipo, soSus, posicao])

  const noMapa = useMemo(() => filtrados.slice(0, 150).map((u) => paraMapa(u, posicao)), [filtrados, posicao])
  const visiveis = filtrados.slice(0, limite)

  // Centro do mapa: sua posição, a unidade mais próxima ou o centro de SP.
  const centroMapa = posicao
    ? { lat: posicao.lat, lng: posicao.lng }
    : filtrados[0]
      ? { lat: filtrados[0].la, lng: filtrados[0].lo }
      : { lat: CENTRO_SP.la, lng: CENTRO_SP.lo }

  const perto = posicao && visiveis.length > 0 ? visiveis[0] : null

  return (
    <section className="cartao cartao-emergencias" id="perfil-emergencias">
      <div className="cartao-cabeca">
        <div>
          <span className="olho">Grande São Paulo</span>
          <h3>Rede de saúde</h3>
          <p className="rodape-cartao" style={{ margin: '4px 0 0' }}>
            {base ? `${base.length.toLocaleString('pt-BR')} estabelecimentos do CNES` : 'Carregando base do SUS…'}
            {posicao && filtrados.length > 0 && ` · ${filtrados.length.toLocaleString('pt-BR')} no filtro`}
          </p>
        </div>
        <button className="btn btn-fantasma btn-mini" onClick={localizar} disabled={buscandoLocal}>
          <Icone nome="mapa" tamanho={15} />{' '}
          {buscandoLocal ? 'Localizando…' : posicao ? 'Atualizar localização' : 'Usar minha localização'}
        </button>
      </div>

      {erro && <div className="erro" style={{ marginTop: 12 }}>{erro}</div>}

      {base && (
        <>
          {perto && (
            <div className="destaque-perto">
              <div className="destaque-perto-icone">
                <Icone nome="raio" tamanho={18} />
              </div>
              <div className="destaque-perto-texto">
                <span className="olho">Mais perto de você</span>
                <strong>{perto.n}</strong>
                <small>
                  {numero(perto.distancia, 1)} km · {tempoEstimado(perto.distancia)} de carro · {perto.ti}
                </small>
              </div>
              <a
                className="btn btn-mini"
                href={urlRota({ lat: perto.la, lng: perto.lo }, posicao)}
                target="_blank"
                rel="noreferrer"
              >
                <Icone nome="analisar" tamanho={14} /> Rota
              </a>
            </div>
          )}

          <div className="filtros-saude">
            <input
              type="search"
              className="campo-busca"
              placeholder="Buscar por nome, bairro ou cidade…"
              value={busca}
              onChange={(e) => {
                setBusca(e.target.value)
                setLimite(30)
              }}
              aria-label="Buscar estabelecimento de saúde"
            />
            <label className="chip-sus">
              <input type="checkbox" checked={soSus} onChange={(e) => setSoSus(e.target.checked)} />
              Só atendimento SUS
            </label>
          </div>

          <div className="chips" role="tablist" aria-label="Tipo de unidade">
            {FILTROS.map(([id, rotulo]) => (
              <button
                key={id}
                role="tab"
                aria-selected={tipo === id}
                className={`chip${tipo === id ? ' ativo' : ''}`}
                onClick={() => {
                  setTipo(id)
                  setLimite(30)
                }}
              >
                {rotulo}
              </button>
            ))}
          </div>

          <Mapa pontos={noMapa} posicao={posicao ?? centroMapa} altura={320} />

          {!posicao && (
            <p className="rodape-cartao mapa-dica">
              <Icone nome="info" tamanho={13} /> Ative a localização para ver a distância e a rota a partir de você.
            </p>
          )}

          <ul className="lista lista-compacta lista-saude">
            {visiveis.map((u, indice) => (
              <li className="item item-saude" key={`${u.n}-${u.la}-${u.lo}`}>
                <div className="item-saude-ordem">{indice + 1}</div>
                <div className="item-saude-corpo" style={{ minWidth: 0 }}>
                  <div className="item-titulo">
                    {u.n}
                    {u.sus && <span className="tag tag-sus">SUS</span>}
                  </div>
                  <div className="item-meta">{[u.ti, u.e, u.b, u.mu].filter(Boolean).join(' · ')}</div>
                  {u.distancia != null && (
                    <div className="item-saude-distancia">
                      <span className="distancia-km">{numero(u.distancia, 1)} km</span>
                      <span className="distancia-tempo">{tempoEstimado(u.distancia)}</span>
                    </div>
                  )}
                </div>
                <div className="acoes">
                  {u.f && (
                    <a className="btn btn-fantasma btn-mini" href={`tel:${String(u.f).replace(/\D/g, '')}`}>
                      <Icone nome="telefone" tamanho={13} /> Ligar
                    </a>
                  )}
                  <a
                    className="btn btn-mini"
                    href={urlRota({ lat: u.la, lng: u.lo }, posicao)}
                    target="_blank"
                    rel="noreferrer"
                    title="Abrir rota no Google Maps"
                  >
                    <Icone nome="analisar" tamanho={13} /> Rota
                  </a>
                  <a
                    className="btn btn-fantasma btn-mini btn-so-icone"
                    href={urlBusca(`${u.n}, ${u.e ?? ''}, ${u.mu ?? ''}`)}
                    target="_blank"
                    rel="noreferrer"
                    title="Ver no Google Maps"
                  >
                    <Icone nome="mapa" tamanho={13} />
                  </a>
                </div>
              </li>
            ))}
          </ul>

          {visiveis.length === 0 && (
            <div className="vazio" style={{ marginTop: 12 }}>
              <strong>Nenhum resultado</strong>
              Tente outro termo ou remova o filtro de tipo.
            </div>
          )}

          {filtrados.length > visiveis.length && (
            <button
              className="btn btn-fantasma btn-bloco"
              style={{ marginTop: 12 }}
              onClick={() => setLimite((l) => l + 40)}
            >
              Mostrar mais ({(filtrados.length - visiveis.length).toLocaleString('pt-BR')} restantes)
            </button>
          )}
        </>
      )}

      <p className="rodape-cartao" style={{ marginTop: 14 }}>
        Fonte: CNES / Ministério da Saúde (Dados Abertos do SUS). Distâncias em linha reta; a rota do Google Maps
        considera as vias. Em emergência ligue 192 (SAMU). Esta lista é referência e não substitui atendimento.
      </p>
    </section>
  )
}
