"""Simula uma partida contra o serviço ao vivo (para testar a página sem o servidor de CS2).

Uso: python simular.py <matchzy.db> <url do serviço> <chave> [segundos entre rounds]
Ex.: python simular.py matchzy.db http://127.0.0.1:8787 teste-local 2

Usa os jogadores reais da partida 6 do matchzy.db, inventa kills e manda
eventos no mesmo formato do MatchZy (going_live, round_end, map_result)
e do BondeKills (status, kill).
"""
import json
import random
import sqlite3
import sys
import time
import urllib.request

ARMAS = ["ak47"] * 8 + ["m4a1_silencer"] * 4 + ["awp"] * 3 + ["deagle", "glock", "usp_silencer", "mp9", "knife", "taser", "hegrenade"]


def main(db, base, chave, intervalo=2.0):
    con = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
    linhas = con.execute("select steamid64, team, name from matchzy_stats_players where matchid=6 and team <> 'Spectator'").fetchall()
    times = {}
    for sid, team, nome in linhas:
        times.setdefault(team, []).append({"steamid": str(sid), "nome": nome})
    (n1, t1), (n2, t2) = list(times.items())[:2]
    lado = {n1: 3, n2: 2}  # team1 começa CT
    stats = {p["steamid"]: dict(kills=0, deaths=0, assists=0, damage=0, headshot_kills=0, knife_kills=0, rounds_played=0) for p in t1 + t2}

    def post(caminho, corpo):
        req = urllib.request.Request(base + caminho, data=json.dumps(corpo).encode(), method="POST",
                                     headers={"Content-Type": "application/json", "X-Bonde-Chave": chave})
        urllib.request.urlopen(req, timeout=10).read()

    def time_json(nome, jogs, placar):
        return {"id": None, "name": nome, "score": placar, "side": "ct" if lado[nome] == 3 else "t",
                "players": [{"steamid": p["steamid"], "name": p["nome"], "stats": stats[p["steamid"]]} for p in jogs]}

    def status():
        post("/bonde", {"tipo": "status", "mapa": "de_mirage", "aquecimento": False,
                        "jogadores": [{"steamid": p["steamid"], "nome": p["nome"], "time": lado[n]} for n, js in ((n1, t1), (n2, t2)) for p in js]})

    status()
    post("/eventos", {"event": "going_live", "matchid": 999, "map_number": 0})
    placar = {n1: 0, n2: 0}
    rnd = 0
    while max(placar.values()) < 13:
        vivos = {n1: list(t1), n2: list(t2)}
        while vivos[n1] and vivos[n2]:
            atacante_time = random.choice([n1, n2])
            outro = n2 if atacante_time == n1 else n1
            m = random.choice(vivos[atacante_time]); v = random.choice(vivos[outro])
            arma = random.choice(ARMAS); hs = random.random() < 0.45
            vivos[outro].remove(v)
            stats[m["steamid"]]["kills"] += 1; stats[v["steamid"]]["deaths"] += 1
            stats[m["steamid"]]["damage"] += random.randint(90, 140); stats[m["steamid"]]["headshot_kills"] += hs
            stats[m["steamid"]]["knife_kills"] += arma == "knife"
            post("/bonde", {"tipo": "kill", "mapa": "de_mirage", "round": rnd + 1, "arma": arma, "hs": hs,
                            "wallbang": random.random() < 0.05, "smoke": random.random() < 0.05, "noscope": False, "cego": False,
                            "matador": {**m, "time": lado[atacante_time]}, "vitima": {**v, "time": lado[outro]}, "assist": None})
            time.sleep(intervalo / 6)
        venc = n1 if vivos[n1] else n2
        placar[venc] += 1
        for p in t1 + t2: stats[p["steamid"]]["rounds_played"] += 1
        post("/eventos", {"event": "round_end", "matchid": 999, "map_number": 0, "round_number": rnd, "round_time": 60000, "reason": 1,
                          "winner": {"team": "team1" if venc == n1 else "team2", "side": "ct" if lado[venc] == 3 else "t"},
                          "team1": time_json(n1, t1, placar[n1]), "team2": time_json(n2, t2, placar[n2])})
        rnd += 1
        print(f"round {rnd}: {n1} {placar[n1]} x {placar[n2]} {n2}")
        if rnd == 12: lado[n1], lado[n2] = lado[n2], lado[n1]
        if rnd % 5 == 0: status()
        time.sleep(intervalo)
    post("/eventos", {"event": "map_result", "matchid": 999, "map_number": 0,
                      "winner": {"team": "team1" if placar[n1] > placar[n2] else "team2", "side": None},
                      "team1": time_json(n1, t1, placar[n1]), "team2": time_json(n2, t2, placar[n2])})
    print("fim")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2], sys.argv[3], float(sys.argv[4]) if len(sys.argv) > 4 else 2.0)
