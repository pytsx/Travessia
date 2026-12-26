# Câmera de impacto e locomoção

A direção da câmera usa o vetor no mundo do golpe aceito, não uma vibração
periódica. Melee usa atacante→jogador; projétil usa a velocidade real; área
usa centro da onda→jogador. Dano efetivamente retirado (não uma estimativa de
massa/força física) define intensidade; bloqueio/aparo usa escala reduzida.
Dano aceito também desloca temporariamente a mira efetiva na direção do
impacto (até 0,20 rad = 11,5°), no mesmo relógio fixo do jogo. O yaw/pitch base
do jogador continuam livres: o input compensa o desvio e a recuperação volta
à orientação ajustada. A mira da câmera e ataques direcionados usam esse mesmo
offset temporário; não muda hitboxes, dano, recursos, movimento ou duração.
O sprite aditivo vermelho do jogador foi removido; a vida no HUD e os
avisos dos inimigos permanecem. A vinheta CSS tem centro totalmente transparente,
periferia escura e breve, intensidade por HP realmente perdido e sem efeito
quando balanço da câmera/reduced motion está desligado.
Os respingos pequenos e não emissivos aproveitam a mesma reserva de centelhas
(desenho alpha com limite de 48 instâncias), só por dano efetivo. Sem emissão
em bloqueio/aparo ou reduced motion; não existe iluminação vermelha nem gore.

A engine integra dois polos reais: reação rápida, recuperação amortecida
sem oscilar, novos impulsos somam velocidade à posição já deslocada.
O perfil de dano tem recuo visual máximo de 34cm (aprox. 24cm para 24 HP
aceitos); os casts/bloqueios/aparos mantêm exatamente o antigo perfil de
23cm/0,06rad. As duas faixas usam o mesmo solver, compõem-se vetorialmente
e têm saturação suave perto do limite total; sweep contra terreno e obstáculos
restringe o deslocamento, e o centro do retículo converge para a direção efetiva.
A primeira pessoa usa a mesma fase de contato que dispara som e pegadas,
mais a velocidade resolvida; marcha por distância é fallback genérico,
não um relógio independente ou teclas: bob vertical de ±3cm andando / ±6cm correndo;
lateral cresce na corrida, com inércia ao acelerar, frear ou virar.
A terceira pessoa conserva a marcha anterior. Balanço da câmera desligado
(reduced motion) remove recuo visual, roll, vinheta, gotas e marcha cinematográfica,
mas mantém a breve condição de mira do combate para o retículo não mentir
nem mudar a dificuldade por uma preferência de movimento. As queries
cameraImpact=0&cameraWalk=0 desligam efeitos cosméticos; não desativam a mira
afetada por dano. Para comparar com o jogo anterior, use o HTML exato anterior.

Prova local offline:

    node tools/build.mjs --test divina-comedia
    CHROME_BIN=/path/to/chromium node games/divina-comedia/tests/player-impact-browser.mjs
    BASELINE_HTML=/path/to/previous/test-index.html CHROME_BIN=/path/to/chromium node games/divina-comedia/tests/strong-hit-browser.mjs

Usa o Game e renderer reais, seed fixa, dano aceito pela rotina normal,
passos fixos e duas câmeras. A fixture posiciona o atacante conhecido;
não é benchmark de FPS nem inferência a partir de vídeo sintético.
