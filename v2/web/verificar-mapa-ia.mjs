// VerificaÃ§Ã£o visual: mapa (fallback sem chave), rede de saÃºde por distÃ¢ncia e
// seÃ§Ã£o de reconhecimento por IA no Perfil.
//
// Uso: node verificar-mapa-ia.mjs [url-api] [url-app] [prefixo]

import fs from 'node:fs'

const [apiUrl = 'http://127.0.0.1:5100', appUrl = 'http://127.0.0.1:5173', prefixo = 'mapa-ia'] =
  process.argv.slice(2)

const espera = (ms) => new Promise((r) => setTimeout(r, ms))

async function login() {
  const resposta = await fetch(`${apiUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'ana@bsfm.dev', senha: 'SenhaForte#2026' }),
  })
  if (!resposta.ok) throw new Error(`login falhou: ${resposta.status} ${await resposta.text()}`)
  return resposta.json()
}

function conectar(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url)
    ws.addEventListener('open', () => resolve(ws))
    ws.addEventListener('error', () => reject(new Error('CDP: falha ao conectar')))
  })
}

function clienteCdp(ws) {
  let proximo = 1
  const pendentes = new Map()
  ws.addEventListener('message', (evento) => {
    const msg = JSON.parse(evento.data)
    if (msg.id && pendentes.has(msg.id)) {
      const { resolver, rejeitar } = pendentes.get(msg.id)
      pendentes.delete(msg.id)
      msg.error ? rejeitar(new Error(msg.error.message)) : resolver(msg.result)
    }
  })
  return (metodo, params = {}) =>
    new Promise((resolver, rejeitar) => {
      const id = proximo++
      pendentes.set(id, { resolver, rejeitar })
      ws.send(JSON.stringify({ id, method: metodo, params }))
    })
}

const falhas = []
const excecoes = []
const conferir = (condicao, descricao, detalhe = '') => {
  if (condicao) console.log(`  ok   ${descricao}`)
  else {
    falhas.push(descricao)
    console.log(`  FALHA ${descricao} ${detalhe}`)
  }
}

try {
  const sessao = await login()
  console.log(`login ok: ${sessao.usuario?.nome}`)

  const alvos = await (await fetch('http://127.0.0.1:9222/json/list')).json()
  const paginas = alvos.filter((t) => t.type === 'page')
  let alvo = paginas.find((t) => t.url.startsWith(appUrl))
  if (!alvo) {
    const ws0 = await conectar(paginas[0].webSocketDebuggerUrl)
    const cdp0 = clienteCdp(ws0)
    await cdp0('Page.enable')
    await cdp0('Page.navigate', { url: appUrl })
    ws0.close()
    await espera(3000)
    alvo = (await (await fetch('http://127.0.0.1:9222/json/list')).json()).find(
      (t) => t.type === 'page' && t.url.startsWith(appUrl),
    )
  }
  if (!alvo) throw new Error(`aba ${appUrl} nÃ£o encontrada`)

  const ws = await conectar(alvo.webSocketDebuggerUrl)
  const cdp = clienteCdp(ws)
  await cdp('Page.enable')
  await cdp('Runtime.enable')

  // Erros de runtime viram falha do teste, nÃ£o silÃªncio.
  ws.addEventListener('message', (evento) => {
    const msg = JSON.parse(evento.data)
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params?.exceptionDetails
      excecoes.push(d?.exception?.description ?? d?.text ?? 'exceÃ§Ã£o sem descriÃ§Ã£o')
    }
  })

  const avaliar = async (expressao) => {
    const r = await cdp('Runtime.evaluate', { expression: expressao, returnByValue: true, awaitPromise: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text ?? 'erro de avaliaÃ§Ã£o')
    return r.result.value
  }

  // GeolocalizaÃ§Ã£o simulada: em headless a permissÃ£o nÃ£o existe e o teste nÃ£o
  // pode depender de clicar em "permitir". Coordenada na SÃ© (SP).
  await cdp('Browser.grantPermissions', {
    origin: appUrl,
    permissions: ['geolocation'],
  })
  await cdp('Emulation.setGeolocationOverride', {
    latitude: -23.5505,
    longitude: -46.6333,
    accuracy: 20,
  })

  await avaliar(`
    localStorage.setItem('bsfm.token', ${JSON.stringify(sessao.token)});
    localStorage.setItem('bsfm.refresh', ${JSON.stringify(sessao.refreshToken)});
    localStorage.setItem('bsfm.chave', ${JSON.stringify(sessao.chaveAssinatura)});
    localStorage.setItem('bsfm.tema', 'claro');
    location.reload();
  `)
  await espera(3400)

  async function capturar(nome) {
    const captura = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true })
    const arquivo = `${prefixo}-${nome}.png`
    fs.writeFileSync(arquivo, Buffer.from(captura.data, 'base64'))
    console.log(`  ${arquivo} (${fs.statSync(arquivo).size} bytes)`)
  }

  // ---- Abrir Perfil -------------------------------------------------------
  await avaliar(`
    (() => {
      const item = [...document.querySelectorAll('.nav-item')].find(b => b.textContent.includes('Perfil'));
      item?.click();
    })();
  `)
  await espera(2500)

  const topo = JSON.parse(await avaliar(`JSON.stringify({
    titulo: document.querySelector('.topo h1')?.textContent,
    temPerfil: !!document.querySelector('#perfil-emergencias'),
    temIA: !!document.querySelector('#perfil-ia')
  })`))
  console.log('tela:', topo)
  conferir(topo.titulo === 'Perfil', 'aba Perfil aberta', topo.titulo)
  conferir(topo.temIA, 'seÃ§Ã£o Reconhecimento por IA existe')
  conferir(topo.temPerfil, 'seÃ§Ã£o EmergÃªncias existe')

  // ---- Mapa e lista por distÃ¢ncia ----------------------------------------
  await avaliar(`document.querySelector('#perfil-emergencias')?.scrollIntoView()`)
  await espera(4500)

  const mapa = JSON.parse(await avaliar(`JSON.stringify({
    semChave: !!document.querySelector('.mapa-sem-chave'),
    iframe: !!document.querySelector('iframe.mapa'),
    google: !!window.google?.maps && !!document.querySelector('.mapa-wrap > div.mapa'),
    aviso: document.querySelector('.mapa-sem-chave strong')?.textContent ?? null,
    itens: document.querySelectorAll('.item-saude').length,
    primeiro: document.querySelector('.item-saude .item-titulo')?.textContent ?? null,
    distancia: document.querySelector('.item-saude .distancia-km')?.textContent ?? null,
    tempo: document.querySelector('.item-saude .distancia-tempo')?.textContent ?? null,
    destaque: document.querySelector('.destaque-perto strong')?.textContent ?? null,
    rota: document.querySelector('.item-saude a[href*="google.com/maps/dir"]')?.getAttribute('href') ?? null,
    rotaComOrigem: [...document.querySelectorAll('a[href*="google.com/maps/dir"]')].some(a => (a.getAttribute('href')||'').includes('origin=')),
    waze: [...document.querySelectorAll('a')].some(a => (a.href || '').includes('waze')),
    contagem: document.querySelector('#perfil-emergencias .rodape-cartao')?.textContent ?? null
  })`))
  console.log('mapa:', mapa)
  conferir(mapa.semChave || mapa.iframe || mapa.google, 'mapa tem um dos trÃªs modos (aviso/embed/google)')
  conferir(!mapa.waze, 'nÃ£o hÃ¡ mais link de Waze')
  conferir(!!mapa.rota && mapa.rota.includes('destination='), 'rota aponta para o Google Maps')
  conferir(mapa.rotaComOrigem, 'rota inclui a origem (sua posiÃ§Ã£o)')
  conferir(mapa.itens > 0, 'lista de unidades renderizou', String(mapa.itens))
  conferir(!!mapa.distancia, 'cards mostram distÃ¢ncia', mapa.distancia ?? 'sem posiÃ§Ã£o')
  conferir(!!mapa.tempo, 'cards mostram tempo estimado', mapa.tempo ?? '')
  conferir(!!mapa.destaque, 'destaque "mais perto de vocÃª" presente', mapa.destaque ?? '')
  await capturar('emergencias')

  // ---- SeÃ§Ã£o de IA --------------------------------------------------------
  await avaliar(`document.querySelector('#perfil-ia')?.scrollIntoView()`)
  await espera(1000)
  const ia = JSON.parse(await avaliar(`JSON.stringify({
    campo: !!document.querySelector('#chaveGemini'),
    texto: document.querySelector('#perfil-ia')?.textContent?.slice(0, 400) ?? null
  })`))
  conferir(ia.campo, 'campo de chave do Gemini presente')
  await capturar('reconhecimento-ia')

  // ---- Analisar â€º Foto ----------------------------------------------------
  await avaliar(`
    (() => {
      const item = [...document.querySelectorAll('.nav-item')].find(b => b.textContent.includes('Analisar'));
      item?.click();
    })();
  `)
  await espera(1500)
  await avaliar(`
    (() => {
      const aba = [...document.querySelectorAll('.segmento')].find(b => b.textContent.includes('Foto'));
      aba?.click();
    })();
  `)
  await espera(1800)
  const foto = JSON.parse(await avaliar(`JSON.stringify({
    texto: document.querySelector('.pagina')?.textContent?.slice(0, 400) ?? '',
    botao: document.querySelector('.cartao button')?.textContent ?? null
  })`))
  conferir(/Foto do prato/.test(foto.texto), 'aba Foto renderiza o cartÃ£o de reconhecimento')
  await capturar('analisar-foto')

  conferir(excecoes.length === 0, 'nenhuma exceÃ§Ã£o de runtime', excecoes.slice(0, 3).join(' | '))

  ws.close()

  if (falhas.length) {
    console.error(`\n${falhas.length} verificaÃ§Ã£o(Ãµes) falharam:\n- ${falhas.join('\n- ')}`)
    process.exit(1)
  }
  console.log('\nOK: mapa, rota Google com origem, distÃ¢ncia, destaque e seÃ§Ã£o de IA verificados.')
  process.exit(0)
} catch (erro) {
  console.error('FALHA:', erro.message)
  if (excecoes.length) console.error('exceÃ§Ãµes:', excecoes.slice(0, 5))
  process.exit(1)
}


