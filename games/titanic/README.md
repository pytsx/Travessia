# Titanic · Vigília no Atlântico

Missão fictícia de resgate em uma área compacta do Atlântico. O navio e os botes têm escala e disposição adaptadas à jogabilidade. Os modelos são construídos pelo jogo em [yard.js](assets/yard.js). Os sons de motor, vento e sino são sintetizados localmente.

Na raiz, execute `npm ci` e `npm run build -- titanic`. Abra `dist/titanic.html` no Chrome ou Edge.

Siga a seta relativa à proa e os pontos vermelhos no radar. A menos de dez metros do bote, reduza a velocidade a 2 m/s ou menos. Segure E por dois segundos. Após recolher as nove pessoas, repita a manobra no ponto verde. A missão dura quatro minutos. No treino, não há prazo nem danos por colisão.

| Tecla | Ação |
| --- | --- |
| W, S | Acelerar e dar ré |
| A, D | Virar |
| Espaço | Frear |
| E | Resgatar ou desembarcar |
| Tab | Mudar de alvo |
| Mouse, C | Olhar e recentralizar |
| V | Primeira ou terceira pessoa |
| P, M | Pausa e som |

[Regras de navegação](src/voyage.js) · [Cena](src/sea.js) · [Testes](tests/)

Three.js, Inter e Cinzel acompanham o HTML com os respectivos avisos de licença.
