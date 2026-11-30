// Chaves de API que pertencem ao usuário, não ao código.
//
// A chave do Google AI Studio fica no navegador de quem usa o app e é enviada
// no cabeçalho X-BSFM-Gemini-Key a cada chamada de visão. Nada disso é gravado
// no servidor nem no repositório: o que vaza em repositório é chave commitada.
//
// O servidor continua funcionando com a chave dele (BSFM_GEMINI_API_KEY); esta
// é a alternativa para quem quer usar a própria cota sem esperar deploy.

const CHAVE_GEMINI = 'bsfm.gemini.chave'

export const FORMATO_GEMINI = /^AIza[0-9A-Za-z_-]{35}$/

function armazem() {
  try {
    return window.localStorage
  } catch {
    return null
  }
}

export const chaves = {
  get gemini() {
    const a = armazem()
    if (!a) return null
    try {
      return a.getItem(CHAVE_GEMINI)
    } catch {
      return null
    }
  },

  /** @returns {{ ok: boolean, motivo?: string }} */
  definirGemini(valor) {
    const limpo = String(valor ?? '').trim()
    const a = armazem()
    if (!a) return { ok: false, motivo: 'Este navegador não permite armazenamento local.' }

    if (!limpo) {
      a.removeItem(CHAVE_GEMINI)
      return { ok: true }
    }

    if (!FORMATO_GEMINI.test(limpo)) {
      return { ok: false, motivo: 'A chave deve começar com AIza e ter 39 caracteres.' }
    }

    a.setItem(CHAVE_GEMINI, limpo)
    return { ok: true }
  },

  limparGemini() {
    try {
      armazem()?.removeItem(CHAVE_GEMINI)
    } catch {
      /* ignora */
    }
  },
}

/** Mascara para exibir sem revelar: AIza…AbC3. */
export function mascarar(chave) {
  if (!chave || chave.length < 12) return ''
  return `${chave.slice(0, 6)}…${chave.slice(-4)}`
}
