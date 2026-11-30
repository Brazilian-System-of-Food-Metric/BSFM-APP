# IA de reconhecimento de alimentos — qual usar e como criar a chave

> Resumo: o melhor serviço **gratuito** para reconhecer comida em foto, hoje, é o
> **Google Gemini** (`gemini-2.5-flash`). Ele é multimodal (entende imagem +
> texto), nomeia alimentos em português, não precisa de treino e tem cota
> gratuita diária. O BSFM já fala com ele — o que falta é a chave.

---

## 1. Por que Gemini e não YOLO

| Critério | YOLO (o que o app v1 usava) | Gemini 2.5 Flash |
|---|---|---|
| Precisa treinar | **Sim** — centenas de fotos por alimento | Não |
| Precisa de GPU | Sim (ou ONNX lento em CPU) | Não, roda na nuvem |
| Prato com vários itens | Um rótulo só ("prato") | Separa arroz, feijão, bife |
| Nome em português | Dicionário fixo de 452 itens | Direto, linguagem natural |
| Alimento fora do treino | Falha / chute | Tenta identificar e diz "não sei" |
| Custo no nível gratuito | Servidor com CPU/GPU | Requisições/dia gratuitas |
| Manutenção | Re-treinar a cada cardápio novo | Nenhuma |

O YOLO da v1 tem um limiar de confiança de 0,16 — baixo o bastante para "acertar"
quase sempre, à custa de falso positivo. Um modelo multimodal não precisa desse
disfarce: ele responde "não identifiquei" quando não sabe.

## 2. Comparativo dos serviços gratuitos de visão

| Serviço | Modelo grátis | Cota gratuita (ordem de grandeza) | Cartão de crédito | Observação |
|---|---|---|---|---|
| **Google Gemini** (AI Studio) | 2.5 Flash | ~250 req/dia no nível gratuito | Não | **Recomendado**: melhor visão + português |
| Groq | Llama 4 Scout/Maverick (visão) | ~1.000 req/dia, muito rápido | Não | Ótimo para texto; visão mais fraca em comida |
| OpenRouter | vários `:free` | limitado por modelo | Não | Bom para testar vários modelos |
| Hugging Face Inference | modelos abertos | limitado, fila | Não | Alternativa experimental |
| Azure AI Vision / Google Vision | OCR/classificação | US$ 300 iniciais | Sim | Não identifica *comida* pronta |

Para o BSFM, o Gemini resolve o caso real: "o que tem neste prato e quanto disso
eu posso comer". O Groq continua sendo usado no feedback nutricional em texto.

## 3. Passo a passo para criar a chave do Gemini

1. Abra <https://aistudio.google.com/apikey> e entre com uma conta Google.
2. Aceite os termos de uso da API (é gratuito no nível de uso atual).
3. Clique em **Create API key** (ou "Criar chave de API").
4. Escolha **Create API key in new project** se ainda não tiver um projeto no
   Google Cloud. Isso isola o consumo do BSFM.
5. Copie a chave. Ela começa com `AIza` e tem 39 caracteres.
6. **Não cole a chave em arquivo versionado** (`.js`, `.cs`, `README.md`).

### 3.1 Usar no computador (sem deploy)

O app aceita a chave **pelo navegador**, em **Perfil › Reconhecimento IA**:

1. Abra o BSFM, vá em **Perfil** e depois em **Reconhecimento IA**.
2. Cole a chave no campo e clique em **Salvar chave**.
3. O selo muda para **ativo** e a aba **Analisar › Foto** passa a reconhecer.

A chave fica no `localStorage` do seu navegador e é enviada no cabeçalho
`X-BSFM-Gemini-Key`. O servidor usa a chave **só naquela requisição**, não grava
nada. É a forma mais rápida de ligar a visão sem esperar deploy.

### 3.2 Usar no servidor (produção, vale para todos os usuários)

No Render, no serviço **bsfm-v2** → **Environment**:

```dotenv
BSFM_GEMINI_API_KEY=AIza...sua-chave...
BSFM_GEMINI_MODEL=gemini-2.5-flash
```

Salve e faça o deploy. Em `render.yaml` o campo já existe como `sync: false`
(preenchido no painel, nunca no repositório).

### 3.3 Testar sem abrir o app

```bash
curl -X POST https://bsfm-v2.onrender.com/api/nutricao/por-imagem \
  -H "Content-Type: application/json" \
  -H "X-BSFM-Gemini-Key: AIza...sua-chave..." \
  -d '{"imagemBase64":"<foto em base64>","gramas":150}'
```

Resposta esperada (recortada):

```json
{
  "identificado": true,
  "nomeReconhecido": "arroz branco",
  "origem": "gemini",
  "confianca": 0.93,
  "alimento": { "nome": "Arroz, tipo 1, cozido", "grupo": "Cereais" },
  "porcao": { "kcal": 192, "proteina": 3.7, "carboidrato": 42.2, "gordura": 0.3 }
}
```

Rota de diagnóstico (não precisa de imagem):

```bash
curl https://bsfm-v2.onrender.com/api/nutricao/provedor \
  -H "X-BSFM-Gemini-Key: AIza...sua-chave..."
# {"id":"gemini","disponivel":true,...}
```

## 4. Limites e cuidado com a chave

- A cota gratuita é **por projeto**, não por pessoa. Se estourar, o Gemini
  responde `429` e o app mostra "não foi possível analisar agora".
- Restrinja a chave em **Google Cloud Console › APIs & Services › Credentials**:
  em *Application restrictions*, escolha **Websites** e liste só os domínios do
  BSFM (`bsfm-v2.onrender.com`, `localhost`).
- Se a chave vazar, revogue em <https://aistudio.google.com/apikey> e crie outra.
  Chave em repositório público é vazamento — mesmo que o commit seja apagado.
- A imagem sai do seu aparelho e vai para o Google. Não fotografe documento,
  receita médica nominal nem nada que identifique alguém.

## 5. Onde isso está no código

| Peça | Arquivo |
|---|---|
| Chamada ao Gemini | `v2/backend/BSFM.Nutricao/Visao/VisaoGemini.cs` |
| Escolha do provedor por requisição | `v2/backend/BSFM.Api/Servicos/VisaoPorRequisicao.cs` |
| Validação do formato da chave | `v2/backend/BSFM.Api/Servicos/ChavesDeApi.cs` |
| Tela para informar a chave | `v2/web/src/Perfil.jsx` (seção Reconhecimento IA) |
| Envio do cabeçalho | `v2/web/src/api.js` |
