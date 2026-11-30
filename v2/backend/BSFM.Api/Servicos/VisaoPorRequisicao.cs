using BSFM.Nutricao.Visao;

namespace BSFM.Api.Servicos;

/// <summary>
/// Cria o provedor de visão para <b>uma</b> requisição.
///
/// O registro padrão do DI continua valendo (chave do ambiente). Este resolvedor
/// entra em cena quando o app manda a própria chave no cabeçalho: nesse caso a
/// instância nasce com a chave do cliente e morre no fim da requisição — nada de
/// guardar segredo de usuário em singleton.
/// </summary>
public sealed class VisaoPorRequisicao
{
    private readonly IHttpClientFactory _http;
    private readonly string? _chaveAmbiente;
    private readonly string? _modelo;

    public VisaoPorRequisicao(IHttpClientFactory http, string? chaveAmbiente, string? modelo)
    {
        _http = http;
        _chaveAmbiente = chaveAmbiente;
        _modelo = modelo;
    }

    /// <summary>Provedor efetivo, ou <c>null</c> quando não há chave nenhuma.</summary>
    public IVisaoAlimento? Resolver(HttpContext? contexto)
    {
        var chave = ChavesDeApi.GeminiPara(contexto, _chaveAmbiente);
        if (string.IsNullOrWhiteSpace(chave))
            return null;

        return new VisaoGemini(_http.CreateClient(nameof(VisaoGemini)), chave, _modelo);
    }
}
