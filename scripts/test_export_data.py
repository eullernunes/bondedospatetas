"""Testes do exportador: round da faca e lista de facadas. Rodar: python3 -m unittest scripts/test_export_data.py"""
import json, os, sys, tempfile, unittest

os.environ["BONDE_SALT"] = "sal-de-teste"
sys.path.insert(0, os.path.dirname(__file__))
import export_data as ex  # noqa: E402

SAL = b"sal-de-teste"
A, B, C, D, E_, F = (f"7656119800000000{i}" for i in range(1, 7))  # A,B,C no time 2; D,E,F no time 3
TIME = {A: 2, B: 2, C: 2, D: 3, E_: 3, F: 3}


def kill(seg, rnd, arma, mat, vit):
    return {"t": f"2026-12-01T01:{seg // 60:02d}:{seg % 60:02d}Z", "mapa": "de_inferno", "round": rnd, "arma": arma,
            "matador": {"steamid": mat, "nome": mat[-1], "time": TIME[mat]}, "vitima": {"steamid": vit, "nome": vit[-1], "time": TIME[vit]}}


def rodar(kills):
    dados = {"partidas": [{"matchid": 10, "mapnumber": 0, "mapa": "de_inferno", "inicio": "2026-12-01T01:00:00Z", "fim": "2026-12-01T01:59:00Z",
                           "jogadores": [{"id": ex.codigo(s, SAL), "nome": s[-1]} for s in TIME]}]}
    with tempfile.NamedTemporaryFile("w", suffix=".jsonl", delete=False) as fh:
        fh.write("\n".join(json.dumps(k) for k in kills))
    try:
        ex.aplicar_kills(dados, fh.name)
    finally:
        os.unlink(fh.name)
    p = dados["partidas"][0]
    return p, {j["nome"]: j for j in p["jogadores"]}


ROUND_FACA = [kill(10, 1, "knife_butterfly", A, D), kill(11, 1, "knife_karambit", E_, B), kill(12, 1, "knife", A, E_),
              kill(13, 1, "knife_m9_bayonet", F, C), kill(14, 1, "bayonet", A, F)]
PISTOLA = [kill(80, 1, "glock", D, A), kill(85, 1, "usp_silencer", B, D)]


class RoundDaFaca(unittest.TestCase):
    def test_descarta_round_da_faca(self):
        p, js = rodar(ROUND_FACA + PISTOLA + [kill(200, 2, "ak47", A, D)])
        self.assertEqual(sum(j["facadas"] for j in js.values()), 0)
        self.assertEqual(sum(j["morreu_faca"] for j in js.values()), 0)
        self.assertEqual(p["facadas_lista"], [])
        self.assertEqual(js["1"]["armas"], {"ak47": 1})

    def test_queda_antes_do_round_da_faca_nao_atrapalha(self):
        # Partida #17: alguém morreu de queda (arma "world", matador = vítima) antes das facadas.
        queda = kill(5, 1, "world", D, D)
        p, js = rodar([queda] + ROUND_FACA + PISTOLA)
        self.assertEqual(sum(j["facadas"] for j in js.values()), 0)
        self.assertEqual(sum(j["morreu_faca"] for j in js.values()), 0)
        self.assertEqual(p["facadas_lista"], [])

    def test_facada_real_no_round1_conta(self):
        p, js = rodar([kill(10, 1, "knife", A, D)] + PISTOLA)
        self.assertEqual(js["1"]["facadas"], 1)
        self.assertEqual(js["4"]["morreu_faca"], 1)
        self.assertEqual(p["facadas_lista"], [{"matador": ex.codigo(A, SAL), "vitima": ex.codigo(D, SAL), "round": 1}])

    def test_sem_round_da_faca(self):
        p, js = rodar(PISTOLA + [kill(300, 3, "knife", B, F)])
        self.assertEqual(js["2"]["facadas"], 1)
        self.assertEqual(len(p["facadas_lista"]), 1)

    def test_lista_sem_tk(self):
        p, js = rodar(PISTOLA + [kill(300, 3, "knife", B, A)])
        self.assertEqual(p["facadas_lista"], [])
        self.assertEqual(js["2"]["tks"], 1)

    def test_lista_usa_codigos(self):
        p, _ = rodar(PISTOLA + [kill(300, 3, "knife", B, F)])
        self.assertNotIn("7656119", json.dumps(p["facadas_lista"]))

    def test_round_da_faca_em_outro_mapa_nao_conta(self):
        k = kill(5, 1, "knife", A, D); k["mapa"] = "de_dust2"
        p, js = rodar(ROUND_FACA + [k] + PISTOLA)
        self.assertEqual(js["1"]["facadas"], 0)


def mapa_e_jogadores(por_time, placar1, placar2):
    mapa = {"matchid": 1, "mapnumber": 0, "mapname": "de_inferno", "winner": "team_A", "team1_name": "team_A", "team2_name": "team_B",
            "team1_score": placar1, "team2_score": placar2}
    linhas = [{"steamid64": f"{t}{i}", "team": f"team_{t}", "name": f"{t}{i}"} for t in "AB" for i in range(por_time)]
    return [mapa], {(1, 0): linhas}


class Wingman(unittest.TestCase):
    """O 2x2 usa o mesmo banco do mix e não pode entrar nas estatísticas."""

    def partidas(self, *args):
        return len(ex.montar(*mapa_e_jogadores(*args), "teste")["partidas"])

    def test_2x2_fica_fora(self):
        self.assertEqual(self.partidas(2, 9, 4), 0)

    def test_2x2_com_prorrogacao_longa_fica_fora(self):
        self.assertEqual(self.partidas(2, 13, 11), 0)

    def test_2x2_com_reservas_fica_fora(self):
        self.assertEqual(self.partidas(3, 9, 7), 0)

    def test_mix_5x5_continua(self):
        self.assertEqual(self.partidas(5, 13, 6), 1)

    def test_3x3_em_formato_de_mix_continua(self):
        self.assertEqual(self.partidas(3, 13, 6), 1)

    def test_csv_sem_placar_continua(self):
        self.assertEqual(self.partidas(5, None, None), 1)



class ModoComPoderes(unittest.TestCase):
    """O modo com poderes usa o MatchZy, mas não conta no site: o BondeKills grava o modo em cada kill."""

    PODERES = "Competitivo com poderes"

    def exportar(self, modo, ja_publicadas=0):
        """Roda o main com uma partida 5x5 e devolve (código de saída, partidas no data.json)."""
        mapas, jog = mapa_e_jogadores(5, 13, 6)
        mapas[0].update(start_time="2026-12-01T01:00:00", end_time="2026-12-01T01:59:00")
        k = kill(80, 2, "ak47", A, D)
        if modo is not None:
            k["modo"] = modo
        original = ex.de_mysql
        ex.de_mysql = lambda: ex.montar(mapas, jog, "mysql")
        try:
            with tempfile.TemporaryDirectory() as d:
                arq, saida = os.path.join(d, "kills.jsonl"), os.path.join(d, "data.json")
                with open(arq, "w") as fh:
                    fh.write(json.dumps(k) + "\n")
                with open(saida, "w") as fh:
                    json.dump({"fonte": "mysql", "partidas": [{"matchid": i} for i in range(ja_publicadas)]}, fh)
                codigo = ex.main(["--mysql", saida, "--kills", arq])
                with open(saida) as fh:
                    return codigo, json.load(fh)["partidas"]
        finally:
            ex.de_mysql = original

    def test_com_poderes_fica_fora(self):
        self.assertEqual(self.exportar(self.PODERES), (0, []))

    def test_competitivo_continua(self):
        self.assertEqual(len(self.exportar("Competitivo")[1]), 1)

    def test_kill_antiga_sem_modo_continua(self):
        self.assertEqual(len(self.exportar(None)[1]), 1)

    def test_tira_do_ar_se_ja_tinha_sido_publicada(self):
        self.assertEqual(self.exportar(self.PODERES, ja_publicadas=1), (0, []))

    def test_protecao_contra_sumico_continua(self):
        codigo, partidas = self.exportar(self.PODERES, ja_publicadas=5)
        self.assertEqual((codigo, len(partidas)), (1, 5))



if __name__ == "__main__":
    unittest.main()
