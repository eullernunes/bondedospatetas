"""Gera o data.json do site Bonde dos Patetas.

Uso:
  python export_data.py --csv <pasta_com_csvs> <saida/data.json>
  python export_data.py --sqlite <matchzy.db> <saida/data.json>
  python export_data.py --mysql <saida/data.json>

Em qualquer modo, acrescente --kills <kills.jsonl> para juntar as armas das
kills (arquivo do plugin BondeKills, em game/csgo/cfg/BondeKills/).

No modo --mysql, a conexão vem destas variáveis de ambiente:
  DB_HOST, DB_PORT, DB_USER, DB_PASS, DB_NAME e, opcionalmente, DB_CA_PEM
  (o texto do certificado CA do Aiven) ou DB_CA_FILE (o caminho para ele).

As SteamIDs nunca vão para o data.json: cada jogador recebe um código fixo
(ex.: "j3f9a1c2b"), gerado com HMAC-SHA256 da SteamID e de um segredo
(variável BONDE_SALT, ou o arquivo ~/.bonde-salt). O código não muda quando
o jogador troca de nick e serve de nome para a foto: fotos/<codigo>.jpg.
O mesmo segredo precisa estar no GitHub (secret BONDE_SALT).
"""
import csv
import hashlib
import hmac
import datetime as dt
import glob
import json
import os
import ssl
import sys
import tempfile

CAMPOS = [
    "kills", "deaths", "damage", "assists", "enemy5ks", "enemy4ks", "enemy3ks", "enemy2ks",
    "utility_count", "utility_damage", "utility_successes", "utility_enemies",
    "flash_count", "flash_successes", "health_points_removed_total", "health_points_dealt_total",
    "shots_fired_total", "shots_on_target_total", "v1_count", "v1_wins", "v2_count", "v2_wins",
    "entry_count", "entry_wins", "equipment_value", "money_saved", "kill_reward", "live_time",
    "head_shot_kills", "cash_earned", "enemies_flashed",
]


def nome_time(t):
    t = (t or "").strip()
    if t.startswith("team_"):
        t = t[5:]
    return t.replace("_", " ").strip()


def iso(v):
    """DATETIME do MySQL (sem fuso) -> ISO em UTC. O MatchZy grava no horário do servidor (UTC no container)."""
    if v is None:
        return None
    if isinstance(v, str):
        v = dt.datetime.fromisoformat(v)
    if v.tzinfo is None:
        v = v.replace(tzinfo=dt.timezone.utc)
    return v.astimezone(dt.timezone.utc).isoformat().replace("+00:00", "Z")


def segredo():
    s = os.environ.get("BONDE_SALT")
    if not s:
        caminho = os.path.expanduser("~/.bonde-salt")
        if os.path.exists(caminho):
            s = open(caminho, encoding="utf-8").read().strip()
    if not s:
        raise SystemExit("Falta o segredo BONDE_SALT (variável de ambiente ou ~/.bonde-salt).")
    return s.encode()


def codigo(steamid, chave):
    return "j" + hmac.new(chave, str(steamid).encode(), hashlib.sha256).hexdigest()[:8]


def eh_wingman(mapa, linhas):
    """Partida 2x2 (modo Wingman), que usa o mesmo banco do mix mas não conta no site.

    O banco não guarda o modo. No 2x2 são até 4 jogadores; com reservas pode passar disso, mas aí o
    vencedor fecha com menos de 13 rounds, o que não acontece no mix.
    """
    if len(linhas) <= 4:
        return True
    placares = [mapa.get("team1_score"), mapa.get("team2_score")]
    return len(linhas) <= 6 and None not in placares and max(map(int, placares)) < 13


def montar(mapas, jogadores_por_mapa, fonte):
    segredo_bonde = segredo()
    partidas = []
    for m in sorted(mapas, key=lambda x: (x["matchid"], x["mapnumber"])):
        chave = (m["matchid"], m["mapnumber"])
        linhas = [j for j in jogadores_por_mapa.get(chave, []) if j["team"] != "Spectator"]
        if not linhas or eh_wingman(m, linhas):
            continue
        times_vistos = []
        for j in linhas:
            if j["team"] not in times_vistos:
                times_vistos.append(j["team"])
        # time1/time2 do banco quando houver; senão, a ordem em que aparecem
        t1 = m.get("team1_name") or (times_vistos[0] if times_vistos else "")
        t2 = m.get("team2_name") or (times_vistos[1] if len(times_vistos) > 1 else "")
        n1, n2 = nome_time(t1), nome_time(t2)
        jogadores = []
        for j in linhas:
            pid = codigo(j["steamid64"], segredo_bonde)
            nt = nome_time(j["team"])
            lado = 1 if nt == n1 else 2 if nt == n2 else 0
            item = {"id": pid, "nome": j["name"], "time": nt, "lado": lado}
            for c in CAMPOS:
                item[c] = int(j.get(c) or 0)
            jogadores.append(item)
        jogadores.sort(key=lambda x: (x["lado"], x["id"]))  # ordem fixa: evita publicar mudança à toa
        vencedor = nome_time(m.get("winner")) or None
        partidas.append({
            "matchid": int(m["matchid"]),
            "mapnumber": int(m["mapnumber"]),
            "mapa": m.get("mapname") or None,
            "inicio": iso(m.get("start_time")),
            "fim": iso(m.get("end_time")),
            "time1": n1,
            "time2": n2,
            "placar1": m.get("team1_score"),
            "placar2": m.get("team2_score"),
            "vencedor": vencedor,
            "jogadores": jogadores,
        })
    return {
        "gerado_em": dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "fonte": fonte,
        "fuso": "America/Sao_Paulo",
        "partidas": partidas,
    }


# Modos que usam o MatchZy (e por isso caem no banco), mas não contam no site.
MODOS_FORA = {"competitivo com poderes"}


def ler_kills(caminho):
    kills = []
    with open(caminho, encoding="utf-8") as fh:
        for linha in fh:
            linha = linha.strip()
            if linha:
                try:
                    kills.append(json.loads(linha))
                except json.JSONDecodeError:
                    pass
    return kills


def kills_da_partida(p, kills):
    """Kills no mapa e entre o início e o fim da partida, em ordem de tempo."""
    if not (p["inicio"] and p["fim"] and p["mapa"]):
        return []
    ini = dt.datetime.fromisoformat(p["inicio"].replace("Z", "+00:00"))
    fim = dt.datetime.fromisoformat(p["fim"].replace("Z", "+00:00"))
    return sorted(
        (k for k in kills
         if k.get("mapa") == p["mapa"] and ini <= dt.datetime.fromisoformat(k["t"].replace("Z", "+00:00")) <= fim),
        key=lambda k: k["t"])


def tirar_modos_fora(dados, caminho):
    """Tira as partidas dos MODOS_FORA, pelo modo que o BondeKills 2.4+ grava em cada kill. Devolve quantas."""
    kills = ler_kills(caminho)

    def fora(p):
        modos = [(k.get("modo") or "").lower() in MODOS_FORA for k in kills_da_partida(p, kills)]
        return sum(modos) * 2 > len(modos)

    ficam = [p for p in dados["partidas"] if not fora(p)]
    tiradas = len(dados["partidas"]) - len(ficam)
    dados["partidas"] = ficam
    return tiradas


def eh_faca(arma):
    return "knife" in arma or "bayonet" in arma


def round_da_faca(kills):
    """Índices das kills do round da faca (MatchZy) numa lista de kills da partida já em ordem de tempo.

    É a sequência inicial de kills do round 1, todas de faca, com 3 ou mais kills, antes da primeira
    kill com outra arma. Ali todo mundo só tem faca: não é humilhação e não conta.
    Mortes sem outro jogador (queda, suicídio, morte pelo mapa) são puladas: não quebram a sequência.
    """
    seq = []
    for i, k in enumerate(kills):
        mat, vit = k.get("matador") or {}, k.get("vitima") or {}
        if not mat.get("steamid") or mat.get("steamid") == vit.get("steamid"):
            continue
        if k.get("round") != 1 or not eh_faca((k.get("arma") or "").lower()):
            break
        seq.append(i)
    return set(seq) if len(seq) >= 3 else set()


def aplicar_kills(dados, caminho):
    """Junta as kills do plugin BondeKills a cada jogador de cada partida.

    Cada kill entra na partida cujo mapa bate e cujo intervalo início-fim contém o horário dela.
    """
    segredo_bonde = segredo()
    kills = ler_kills(caminho)
    usadas = 0
    for p in dados["partidas"]:
        if not (p["inicio"] and p["fim"] and p["mapa"]):
            continue
        por_id = {j["id"]: j for j in p["jogadores"]}
        for j in p["jogadores"]:
            j.update(armas={}, facadas=0, zeus=0, morreu_faca=0, morreu_zeus=0,
                     wallbangs=0, noscopes=0, kills_smoke=0, kills_cego=0, tks=0)
        p["facadas_lista"] = []
        da_partida = kills_da_partida(p, kills)
        faca_round = round_da_faca(da_partida)
        achou = len(da_partida)
        for i, k in enumerate(da_partida):
            if i in faca_round:
                continue
            mat, vit = k.get("matador") or {}, k.get("vitima") or {}
            arma = (k.get("arma") or "").lower()
            jm = por_id.get(codigo(mat["steamid"], segredo_bonde)) if mat.get("steamid", "BOT") != "BOT" else None
            jv = por_id.get(codigo(vit["steamid"], segredo_bonde)) if vit.get("steamid", "BOT") != "BOT" else None
            if jm is not None and mat.get("steamid") != vit.get("steamid"):
                usadas += 1
                if mat.get("time") == vit.get("time"):
                    jm["tks"] += 1
                    continue
                chave_arma = "knife" if eh_faca(arma) else arma
                jm["armas"][chave_arma] = jm["armas"].get(chave_arma, 0) + 1
                jm["facadas"] += eh_faca(arma)
                jm["zeus"] += arma == "taser"
                jm["wallbangs"] += bool(k.get("wallbang"))
                jm["noscopes"] += bool(k.get("noscope"))
                jm["kills_smoke"] += bool(k.get("smoke"))
                jm["kills_cego"] += bool(k.get("cego"))
            if jm is not None and jv is not None and mat.get("time") != vit.get("time") and eh_faca(arma):
                p["facadas_lista"].append({"matador": jm["id"], "vitima": jv["id"], "round": k.get("round")})
            if jv is not None and mat.get("time") != vit.get("time"):
                jv["morreu_faca"] += eh_faca(arma)
                jv["morreu_zeus"] += arma == "taser"
        if achou:
            p["com_armas"] = True
        else:  # partida de antes do plugin: sem dados de arma
            p.pop("facadas_lista")
            for j in p["jogadores"]:
                for c in ("armas", "facadas", "zeus", "morreu_faca", "morreu_zeus",
                          "wallbangs", "noscopes", "kills_smoke", "kills_cego", "tks"):
                    j.pop(c)
    print(f"Kills do BondeKills: {len(kills)} no arquivo, {usadas} dentro de partidas registradas.")
    return dados


def de_csv(pasta):
    mapas = {}
    jog = {}
    for f in sorted(glob.glob(os.path.join(pasta, "**", "match_data_map*.csv"), recursive=True)):
        with open(f, encoding="utf-8-sig", newline="") as fh:
            for r in csv.DictReader(fh):
                chave = (int(r["matchid"]), int(r["mapnumber"]))
                mapas.setdefault(chave, {"matchid": chave[0], "mapnumber": chave[1]})
                jog.setdefault(chave, []).append(r)
    # CSV não tem mapa, placar, vencedor nem data: ficam nulos
    return montar(list(mapas.values()), jog, "csv")


# Só mapas que terminaram (winner preenchido): ignora partidas abandonadas,
# reiniciadas ou de teste, que ficam com winner vazio.
SQL_MAPAS = """
    SELECT mp.matchid, mp.mapnumber, mp.mapname, mp.start_time, mp.end_time, mp.winner,
           mp.team1_score, mp.team2_score, m.team1_name, m.team2_name
    FROM matchzy_stats_maps mp
    JOIN matchzy_stats_matches m ON m.matchid = mp.matchid
    WHERE mp.winner <> ''
"""
SQL_JOGADORES = "SELECT * FROM matchzy_stats_players"


def de_sqlite(caminho):
    import sqlite3
    conn = sqlite3.connect(f"file:{caminho}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    try:
        mapas = [dict(r) for r in conn.execute(SQL_MAPAS)]
        jog = {}
        for r in conn.execute(SQL_JOGADORES):
            r = dict(r)
            jog.setdefault((r["matchid"], r["mapnumber"]), []).append(r)
    finally:
        conn.close()
    return montar(mapas, jog, "sqlite")


def de_mysql():
    import pymysql
    ca_file = os.environ.get("DB_CA_FILE")
    tmp = None
    if not ca_file and os.environ.get("DB_CA_PEM"):
        tmp = tempfile.NamedTemporaryFile("w", suffix=".pem", delete=False)
        tmp.write(os.environ["DB_CA_PEM"])
        tmp.close()
        ca_file = tmp.name
    ctx = ssl.create_default_context(cafile=ca_file) if ca_file else ssl.create_default_context()
    conn = pymysql.connect(
        host=os.environ["DB_HOST"], port=int(os.environ["DB_PORT"]), user=os.environ["DB_USER"],
        password=os.environ["DB_PASS"], database=os.environ["DB_NAME"], ssl=ctx,
        connect_timeout=20, cursorclass=pymysql.cursors.DictCursor,
    )
    try:
        with conn.cursor() as c:
            c.execute(SQL_MAPAS)
            mapas = c.fetchall()
            c.execute(SQL_JOGADORES)
            jog = {}
            for r in c.fetchall():
                jog.setdefault((r["matchid"], r["mapnumber"]), []).append(r)
    finally:
        conn.close()
        if tmp:
            os.unlink(tmp.name)
    return montar(mapas, jog, "mysql")


def main(argv):
    kills = None
    if "--kills" in argv:
        i = argv.index("--kills")
        kills = argv[i + 1]
        argv = argv[:i] + argv[i + 2:]
    if len(argv) == 3 and argv[0] == "--csv":
        dados, saida = de_csv(argv[1]), argv[2]
    elif len(argv) == 3 and argv[0] == "--sqlite":
        dados, saida = de_sqlite(argv[1]), argv[2]
    elif len(argv) == 2 and argv[0] == "--mysql":
        dados, saida = de_mysql(), argv[1]
    else:
        print(__doc__)
        return 2
    tiradas = 0
    if kills:
        tiradas = tirar_modos_fora(dados, kills)
        aplicar_kills(dados, kills)
    novo = json.dumps(dados, ensure_ascii=False, separators=(",", ":"))
    # Só reescreve se as partidas mudaram (evita commit à toa a cada 15 min)
    try:
        antigo = json.load(open(saida, encoding="utf-8"))
        if antigo.get("partidas") == dados["partidas"] and antigo.get("fonte") == dados["fonte"]:
            print("Sem partidas novas; data.json mantido.")
            return 0
        # Proteção: nunca publicar menos partidas do que o site já tem
        # (ex.: banco novo ainda sem o histórico importado). As tiradas de propósito não contam como sumiço.
        if len(dados["partidas"]) + tiradas < len(antigo.get("partidas", [])) and os.environ.get("FORCAR") != "1":
            print(f"ERRO: o banco tem {len(dados['partidas'])} mapas e o site já tem "
                  f"{len(antigo['partidas'])}. Nada foi alterado. Importe o histórico ou use FORCAR=1.")
            return 1
    except (FileNotFoundError, json.JSONDecodeError):
        pass
    with open(saida, "w", encoding="utf-8") as fh:
        fh.write(novo)
    jogadores = {j["id"] for p in dados["partidas"] for j in p["jogadores"]}
    print(f"data.json gerado: {len(dados['partidas'])} mapas, {len(jogadores)} jogadores (fonte: {dados['fonte']}).")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
