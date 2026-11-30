using System.Text.RegularExpressions;

namespace BSFM.Api.Servicos;

/// <summary>
/// Origem das chaves de IA e de mapa.
///
/// A regra é uma só: <b>o servidor nunca é a única fonte</b>. Em produção a chave
/// vem do ambiente (Render); no computador do desenvolvedor, o app pode mandar a
/// própria chave no cabeçalho <c>X-BSFM-Gemini-Key</c> — assim a visão funciona
/// sem ninguém editar arquivo de configuração, e a chave pessoal não é gravada
/// no servidor nem no repositório.
///
/// A chave do cabeçalho é aceita apenas se parecer uma chave do Google AI Studio
/// (prefixo <c>AIza</c> e 39 caracteres). Isso evita que um valor arbitrário seja
/// concatenado na URL do Gemini.
/// </summary>
public static class ChavesDeApi
{
    public const string CabecalhoGemini = "X-BSFM-Gemini-Key";

    /// <summary>Formato das chaves do Google AI Studio: AIza + 35 caracteres.</summary>
    private static readonly Regex FormatoGemini = new(
        @"^AIza[0-9A-Za-z_\-]{35}$", RegexOptions.Compiled | RegexOptions.CultureInvariant);

    public static bool PareceChaveGemini(string? valor)
        => !string.IsNullOrWhiteSpace(valor) && FormatoGemini.IsMatch(valor.Trim());

    /// <summary>Chave efetiva: a do ambiente tem prioridade sobre a do cabeçalho.</summary>
    public static string? GeminiPara(HttpContext? contexto, string? doAmbiente)
    {
        if (!string.IsNullOrWhiteSpace(doAmbiente))
            return doAmbiente.Trim();

        var doCliente = contexto?.Request.Headers[CabecalhoGemini].FirstOrDefault();
        return PareceChaveGemini(doCliente) ? doCliente!.Trim() : null;
    }

    /// <summary>
    /// Configuração pública do app. Nunca devolve segredo: só o que o navegador
    /// precisa saber para montar a tela (chave do mapa é pública por natureza,
    /// mas ainda assim pode ser restrita por domínio no Google Cloud).
    /// </summary>
    public static object Publica(IConfiguration configuracao, IWebHostEnvironment ambiente, string? chaveGemini, string? modeloGemini)
    {
        var chaveMapa = configuracao["BSFM_GOOGLE_MAPS_KEY"]
            ?? Environment.GetEnvironmentVariable("BSFM_GOOGLE_MAPS_KEY");

        return new
        {
            mapa = new
            {
                provedor = string.IsNullOrWhiteSpace(chaveMapa) ? "fallback" : "google",
                chave = string.IsNullOrWhiteSpace(chaveMapa) ? null : chaveMapa.Trim(),
                // Não é rota: o guia está no repositório (docs/mapa-google.md). O
                // app mostra o nome do arquivo na tela quando a chave falta.
                guia = "docs/mapa-google.md",
            },
            visao = new
            {
                disponivel = !string.IsNullOrWhiteSpace(chaveGemini),
                provedor = string.IsNullOrWhiteSpace(chaveGemini) ? "indisponivel" : "gemini",
                modelo = string.IsNullOrWhiteSpace(modeloGemini) ? "gemini-2.5-flash" : modeloGemini,
                // O app pode enviar a própria chave no cabeçalho.
                aceitaChaveDoCliente = true,
                cabecalho = CabecalhoGemini,
            },
            ambiente = ambiente.EnvironmentName,
        };
    }
}
