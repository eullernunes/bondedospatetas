# Zoeira das mortes na faca — design curto (aprovado em 2026-12-01)

**Por quê:** morrer na faca é o que há de mais humilhante no mix; o bonde quer isso em destaque, com piada.

**Achado:** o round da faca do MatchZy (todo mundo só de faca) entra como kill de faca. Não é humilhação; não conta.

## O que muda
1. **Exportador (`scripts/export_data.py`)**: ignora o round da faca — a sequência inicial de kills do round 1, todas de faca, com 3 ou mais kills, antes da primeira kill com outra arma. Cada partida ganha `facadas_lista: [{matador, vitima, round}]` com os códigos de jogador do site (nunca SteamID), só kills de faca entre times diferentes.
2. **Plantão**: uma manchete por facada das partidas recentes (piada sorteada de forma estável) e uma para quem lidera "morreu na faca" no geral.
3. **Estatísticas**: bloco "Mural da vergonha" com pódios "Morreu na faca" e "Morreu de Zeus".
4. **Página da partida**: cartão "Picadinho da partida" e lista de quem esfaqueou quem.

## Abordagens
- Filtrar o round da faca no exportador (escolhida): não mexe no servidor, recalcula o histórico.
- Marcar o round da faca no plugin BondeKills: exato, mas exige mudar o servidor e não corrige as partidas já jogadas.

## Fora do escopo
Login, mudanças no servidor, novos prêmios.
