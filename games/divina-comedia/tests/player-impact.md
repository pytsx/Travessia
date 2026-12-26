# Câmera de impacto e locomoção

A direção da câmera usa o vetor no mundo do golpe aceito, não uma vibração
periódica. Melee usa atacante→jogador; projétil usa a velocidade real; área
usa centro da onda→jogador. Dano efetivamente retirado (não uma estimativa de
massa/força física) define intensidade; bloqueio/aparo usa escala reduzida.
Não altera mira, alvo, hitbox, HP, energia, movimento nem duração de ações.
O sprite aditivo vermelho do jogador foi removido; a vida no HUD e os
avisos dos inimigos permanecem. A vinheta CSS tem centro totalmente transparente,
periferia escura e breve, intensidade por HP realmente perdido e sem efeito
quando balanço da câmera/reduced motion está desligado.
Os respingos pequenos e não emissivos aproveitam a mesma reserva de centelhas
(desenho alpha com limite de 48 instâncias), só por dano efetivo. Sem emissão
em bloqueio/aparo ou reduced motion; não existe iluminação vermelha nem gore.

A engine integra dois polos reais: reação rápida, recuperação amortecida
sem oscilar, novos impulsos somam velocidade à posição já deslocada.
A saturação radial suave limita o deslocamento total a 23cm e a rotação
a 0,06 rad; sweep contra terreno e obstáculos restringe o deslocamento.
A primeira pessoa usa a mesma fase de contato que dispara som e pegadas,
mais a velocidade resolvida; marcha por distância é fallback genérico,
não um relógio independente ou teclas: bob vertical de ±3cm andando / ±6cm correndo;
lateral cresce na corrida, com inércia ao acelerar, frear ou virar.
A terceira pessoa conserva a marcha anterior. Balanço da câmera desligado
(reduced motion) desabilita as duas camadas. A query cameraImpact=0&cameraWalk=0
na URL permite comparar com a apresentação anterior, sem mudar gameplay.

Prova local offline:

    node tools/build.mjs --test divina-comedia
    CHROME_BIN=/path/to/chromium node games/divina-comedia/tests/player-impact-browser.mjs

Usa o Game e renderer reais, seed fixa, dano aceito pela rotina normal,
passos fixos e duas câmeras. A fixture posiciona o atacante conhecido;
não é benchmark de FPS nem inferência a partir de vídeo sintético.
