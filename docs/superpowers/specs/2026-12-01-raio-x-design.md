# Raio-X da semana — design (aprovado em 2026-12-01)

**Por quê:** as estatísticas viraram disputa de ego no grupo. O Raio-X equilibra: quem está bem aparece pelo ponto paia, quem está mais atrás aparece pelo ponto forte. Convive com rankings, pódios e Rating (que não mudam).

**Anti-objetivo:** deixar só os menos habilidosos com coisa ruim.

## Regras
- **Semana:** a atual se tiver pelo menos 1 partida; senão, a mais recente com partidas (Pré-temporada fora).
- **Quem ganha cartão:** todo mundo que jogou 1+ partida na semana. Ordena pelo Rating da semana: metade de cima (floor(n/2)) ganha **paia**; o resto (inclui o do meio se ímpar, e quem jogou sozinho) ganha **forte**.
- **Escolha do item:** para cada item, compara o valor *por partida* da pessoa com o de todo mundo da semana (percentil: fração dos outros com valor estritamente menor no sentido "mais disso"). Paia = item em que ela está mais para o lado ruim; forte = mais para o lado bom. Só entram itens cuja condição a pessoa cumpre. Empate: sorteio estável (hash da semana + item + jogador). O item da semana anterior da mesma pessoa e do mesmo tipo não se repete se houver alternativa.
- **Itens paia:** entregou a first kill (entry_count − entry_wins), clutch que virou pó (1v1+1v2 perdidos, se > 0), flash que não cegou ninguém (flash_count − flash_successes, se > 0), mira de estagiário (precisão baixa, se atirou), HS baixo (se 5+ kills), mais mortes, morreu na faca/Zeus (se > 0), fogo amigo (se > 0).
- **Itens fortes:** assistências, inimigos cegados, dano de granada (se > 0), entries vencidos, clutches vencidos (se > 0), HS % (se 5+ kills), precisão (se atirou), rounds com 3+ kills (se > 0), dano por partida.
- **Texto:** número real (total da semana) + piada sorteada estável.
- **Onde:** seção nova na página inicial (abaixo dos troféus), a semana completa na página de Prêmios, e o cartão da semana no perfil do jogador.

## Abordagem
Calculado no navegador a partir do data.json (como os prêmios). Alternativa descartada: calcular no exportador Python — duplicaria o Rating e a lógica de semana que já vivem no bonde.js.
