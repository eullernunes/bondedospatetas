// Bonde Kills: registra cada kill (com a arma) para o site do Bonde dos Patetas.
//
// 1) Arquivo: game/csgo/cfg/BondeKills/kills.jsonl, uma kill por linha (JSON).
//    Kills do aquecimento não são gravadas, nem (desde a 2.3) as dos modos listados em
//    "ModosSemArquivo" no config (padrão: DeathMatch, Retake, Arena e Wingman). As do modo com
//    poderes são gravadas: é por elas que o exportador tira a partida do site. O exportador do site só usa as kills
//    que caem dentro de um mapa que o MatchZy registrou (início/fim e nome do mapa).
// 2) Ao vivo (opcional, desde a 2.0): se "AoVivoUrl" e "AoVivoChave" estiverem no config
//    (addons/counterstrikesharp/configs/plugins/BondeKills/BondeKills.json), manda para o
//    serviço ao vivo cada kill e, a cada 10 s (e no fim de cada round), um "sinal de vida" com o
//    modo, o mapa, o placar e o placar de cada jogador (o mesmo do TAB). Nada que ajude ghosting:
//    sem dinheiro, armas, vida ou posição.
//    Desde a 2.2 o sinal de vida tem o relógio do round: fase (compra, jogando, c4, fim), a hora em
//    que o freezetime acabou e quanto o round dura. Com a C4 plantada não vai contagem nenhuma.
// 3) !anticheat (desde a 2.6): mostra, só para quem pediu, se o CS2FOW e o CS2AC estão ligados no
//    modo atual. Só para admin com @css/root. Licença e detectores: cs2fow_status/cs2ac_status no painel.
//    O envio do item 2 é feito fora da thread do jogo e nunca trava a partida: se falhar, só ignora.
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using CounterStrikeSharp.API;
using CounterStrikeSharp.API.Core;
using CounterStrikeSharp.API.Modules.Admin;
using CounterStrikeSharp.API.Modules.Commands;
using CounterStrikeSharp.API.Modules.Cvars;
using CounterStrikeSharp.API.Modules.Timers;

namespace BondeKills;

public class BondeKillsConfig : BasePluginConfig
{
    [JsonPropertyName("AoVivoUrl")] public string AoVivoUrl { get; set; } = "";
    [JsonPropertyName("AoVivoChave")] public string AoVivoChave { get; set; } = "";
    [JsonPropertyName("ModosSemArquivo")] public List<string> ModosSemArquivo { get; set; } = new() { "DeathMatch", "Retake", "Arena", "Wingman" };
}

public class BondeKills : BasePlugin, IPluginConfig<BondeKillsConfig>
{
    public override string ModuleName => "Bonde Kills";
    public override string ModuleVersion => "2.6.1";
    public override string ModuleAuthor => "Bonde dos Patetas";
    public override string ModuleDescription => "Registra kills com a arma usada e manda para o ao vivo";

    public BondeKillsConfig Config { get; set; } = new();
    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(5) };
    private string _arquivo = "";
    private string _modo = "";
    private string? _fase;          // compra | jogando | c4 | fim
    private DateTime? _roundInicio; // UTC do fim do freezetime
    private int _roundTempo;        // segundos do round (GameRules.RoundTime)

    public void OnConfigParsed(BondeKillsConfig config) => Config = config;

    private bool AoVivoLigado => !string.IsNullOrWhiteSpace(Config.AoVivoUrl) && !string.IsNullOrWhiteSpace(Config.AoVivoChave);

    public override void Load(bool hotReload)
    {
        var pasta = Path.Join(Server.GameDirectory, "csgo", "cfg", "BondeKills");
        Directory.CreateDirectory(pasta);
        _arquivo = Path.Join(pasta, "kills.jsonl");
        RegisterEventHandler<EventPlayerDeath>(AoMorrer);
        RegisterEventHandler<EventRoundEnd>((ev, info) => { _fase = "fim"; AddTimer(1f, SinalDeVida); return HookResult.Continue; });
        RegisterEventHandler<EventRoundStart>((ev, info) =>
        {
            _fase = "compra"; _roundInicio = null;
            AddTimer(0.5f, SinalDeVida);
            return HookResult.Continue;
        });
        RegisterEventHandler<EventRoundFreezeEnd>((ev, info) =>
        {
            _fase = "jogando"; _roundInicio = DateTime.UtcNow; _roundTempo = Regras()?.RoundTime ?? 0;
            SinalDeVida();
            return HookResult.Continue;
        });
        RegisterEventHandler<EventBombPlanted>((ev, info) => { _fase = "c4"; SinalDeVida(); return HookResult.Continue; });
        // Cada cfg de modo roda css_gamemode "Nome" (GameModeManager): guarda o nome do modo.
        AddCommandListener("css_gamemode", (player, info) =>
        {
            if (info.ArgCount > 1) _modo = info.ArgString.Trim().Trim('"');
            return HookResult.Continue;
        });
        AddCommand("css_anticheat", "Mostra se o CS2FOW e o CS2AC estão ligados", AoPedirAnticheat);
        AddTimer(10f, SinalDeVida, TimerFlags.REPEAT);
        Console.WriteLine($"[BondeKills] gravando em {_arquivo}; ao vivo {(AoVivoLigado ? "ligado" : "desligado")}");
    }

    private void AoPedirAnticheat(CCSPlayerController? player, CommandInfo info)
    {
        // player nulo = console do servidor
        if (player != null && !AdminManager.PlayerHasPermissions(player, "@css/root"))
        {
            info.ReplyToCommand("[Bonde] Só admin pode usar esse comando.");
            return;
        }
        info.ReplyToCommand($"[Bonde] Modo: {(_modo == "" ? "desconhecido" : _modo)}");
        info.ReplyToCommand($"[Bonde] CS2FOW (anti-wallhack): {TextoEstado(LerChave("cs2fow_enable"))}");
        info.ReplyToCommand($"[Bonde] CS2AC (anticheat): {TextoEstado(LerChave("cs2ac_enabled"))}");
    }

    public static string TextoEstado(bool? ligado) =>
        ligado switch { true => "LIGADO", false => "DESLIGADO", null => "não consegui ler (veja no painel)" };

    /// <summary>Valor de uma chave 0/1 de outro plugin; null se ela não existe ou não dá para ler.</summary>
    /// <remarks>Usa só ConVar.Find e StringValue: são iguais na API 1.0.305 (compilação) e 1.0.381 (servidor).
    /// ConVar.Type mudou entre as duas e quebrava o comando.</remarks>
    private static bool? LerChave(string nome)
    {
        try { return InterpretarTexto(TextoDaChave(nome)); }
        catch (Exception e)
        {
            Console.WriteLine($"[BondeKills] erro ao ler {nome}: {e.Message}");
            return null;
        }
    }

    private static string? TextoDaChave(string nome) => ConVar.Find(nome)?.StringValue;

    public static bool? InterpretarTexto(string? texto) =>
        texto?.Trim().ToLowerInvariant() switch { "0" or "false" => false, "1" or "true" => true, _ => null };

    private static CCSGameRules? Regras() =>
        Utilities.FindAllEntitiesByDesignerName<CCSGameRulesProxy>("cs_gamerules").FirstOrDefault()?.GameRules;

    private static object? Jogador(CCSPlayerController? p) =>
        p is { IsValid: true }
            ? new { steamid = p.IsBot ? "BOT" : p.SteamID.ToString(), nome = p.PlayerName, time = (int)p.TeamNum }
            : null;

    /// <summary>As kills deste modo vão para o kills.jsonl? Modo desconhecido grava, para não perder partida.</summary>
    public static bool GravaModo(string modo, IEnumerable<string> semArquivo) =>
        !semArquivo.Any(m => string.Equals(m.Trim(), modo.Trim(), StringComparison.OrdinalIgnoreCase));

    private HookResult AoMorrer(EventPlayerDeath ev, GameEventInfo info)
    {
        try
        {
            var regras = Regras();
            if (regras == null || regras.WarmupPeriod) return HookResult.Continue;

            var linha = new
            {
                t = DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ"),
                mapa = Server.MapName,
                modo = _modo, // 2.4: o exportador usa para deixar o modo com poderes fora do site
                round = regras.TotalRoundsPlayed + 1,
                matador = Jogador(ev.Attacker),
                vitima = Jogador(ev.Userid),
                assist = Jogador(ev.Assister),
                arma = ev.Weapon,
                hs = ev.Headshot,
                wallbang = ev.Penetrated > 0,
                noscope = ev.Noscope,
                smoke = ev.Thrusmoke,
                cego = ev.Attackerblind,
                flash_assist = ev.Assistedflash,
                distancia = Math.Round(ev.Distance, 1),
            };
            var json = JsonSerializer.Serialize(linha);
            if (GravaModo(_modo, Config.ModosSemArquivo)) File.AppendAllText(_arquivo, json + "\n");
            if (AoVivoLigado) Enviar(json.Insert(1, "\"tipo\":\"kill\","));
        }
        catch (Exception e)
        {
            Console.WriteLine($"[BondeKills] erro ao gravar kill: {e.Message}");
        }
        return HookResult.Continue;
    }

    private void SinalDeVida()
    {
        if (!AoVivoLigado) return;
        try
        {
            var regras = Regras();
            var jogadores = Utilities.GetPlayers()
                .Where(p => p is { IsValid: true, IsHLTV: false } && p.Connected == PlayerConnectedState.PlayerConnected)
                .Select(p =>
                {
                    var st = p.ActionTrackingServices?.MatchStats;
                    return new
                    {
                        steamid = p.IsBot ? "BOT" : p.SteamID.ToString(), nome = p.PlayerName, time = (int)p.TeamNum,
                        k = st?.Kills ?? 0, d = st?.Deaths ?? 0, a = st?.Assists ?? 0, dano = st?.Damage ?? 0,
                        hs = st?.HeadShotKills ?? 0, mvp = p.MVPs, vivo = p.PawnIsAlive,
                    };
                }).ToList();
            var times = Utilities.FindAllEntitiesByDesignerName<CTeam>("cs_team_manager")
                .Where(t => t.TeamNum == 2 || t.TeamNum == 3)
                .ToDictionary(t => t.TeamNum == 3 ? "ct" : "t", t => t.Score);
            var status = new
            {
                tipo = "status", modo = _modo, mapa = Server.MapName, aquecimento = regras?.WarmupPeriod ?? false,
                round = (regras?.TotalRoundsPlayed ?? 0) + 1, placar = times, jogadores,
                fase = regras is { WarmupPeriod: false } ? _fase : null,
                round_inicio = _roundInicio?.ToString("yyyy-MM-ddTHH:mm:ss.fffZ"),
                round_tempo = _roundTempo,
            };
            Enviar(JsonSerializer.Serialize(status));
        }
        catch (Exception e)
        {
            Console.WriteLine($"[BondeKills] erro no sinal de vida: {e.Message}");
        }
    }

    /// <summary>POST para o serviço ao vivo, fora da thread do jogo. Falhas são ignoradas.</summary>
    private void Enviar(string json)
    {
        var url = Config.AoVivoUrl.TrimEnd('/') + "/bonde";
        var chave = Config.AoVivoChave;
        Task.Run(async () =>
        {
            try
            {
                using var req = new HttpRequestMessage(HttpMethod.Post, url) { Content = new StringContent(json, Encoding.UTF8, "application/json") };
                req.Headers.TryAddWithoutValidation("X-Bonde-Chave", chave);
                using var resp = await Http.SendAsync(req);
            }
            catch { /* sem internet ou serviço fora do ar: a partida segue normal */ }
        });
    }
}
