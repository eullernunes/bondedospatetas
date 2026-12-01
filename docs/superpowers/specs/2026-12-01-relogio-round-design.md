# Tempo do round no Ao vivo — design curto (aprovado em 2026-12-01)

**Por quê:** ver no Ao vivo quanto falta do round, como na HLTV.

**Decisões do usuário:** só o tempo do round; com a C4 plantada aparece "C4 plantada", sem contagem (anti-ghosting).

## O que muda
1. **BondeKills 2.2** (servidor, com OK do usuário): o sinal de vida ganha `fase` ("compra" | "jogando" | "c4" | "fim"), `round_inicio` (UTC ISO do fim do freezetime) e `round_tempo` (segundos, `GameRules.RoundTime`). Manda o sinal na hora no início do round, no fim do freezetime e no plant.
2. **Worker**: guarda `servidor.relogio = {fase, inicio, tempo}` (null no aquecimento).
3. **Site**: relógio que conta sozinho no navegador, corrigido pela diferença de relógio (`agora` do serviço). Textos: "Compra", "m:ss", "C4 plantada", "Fim do round".

## Abordagens
- Plugin manda o início do round (escolhida): exato, aguenta pausa e troca de lado.
- Estimar pelo fim do round anterior: sem mexer no servidor, mas erra em pausa/timeout.
