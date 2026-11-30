namespace BSFM.Dados;

/// <summary>
/// Datas em UTC para o Postgres.
///
/// O Npgsql recusa <c>DateTime</c> com <see cref="DateTimeKind.Unspecified"/> em
/// coluna <c>timestamp with time zone</c> — lança <c>ArgumentException</c>, que o
/// middleware traduz para 400 "Requisição inválida". Isso passava despercebido no
/// SQLite (que ignora o Kind) e reaparecia só em produção.
///
/// Caso real: <c>DateOnly.ToDateTime(...)</c> devolve Unspecified, enquanto
/// <c>DateTime.UtcNow.Date</c> preserva Utc. As consultas "do dia" usavam o
/// primeiro e quebravam no Postgres.
/// </summary>
public static class DatasUtc
{
    /// <summary>Meia-noite UTC do dia informado — para comparar com colunas timestamptz.</summary>
    public static DateTime InicioDoDia(DateOnly dia)
        => DateTime.SpecifyKind(dia.ToDateTime(TimeOnly.MinValue), DateTimeKind.Utc);

    /// <summary>Converte para UTC sem mudar o valor de quem já está em UTC.</summary>
    public static DateTime ParaUtc(DateTime valor) => valor.Kind switch
    {
        DateTimeKind.Utc => valor,
        DateTimeKind.Local => valor.ToUniversalTime(),
        // Sem Kind, o contrato do app é "já é UTC" (JSON sem offset, datas de calendário).
        _ => DateTime.SpecifyKind(valor, DateTimeKind.Utc),
    };
}
