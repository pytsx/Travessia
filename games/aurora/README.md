# Aurora

Abra `dist/aurora.html` no Chrome ou Edge com WebGL 2. Para gerar somente o jogo, rode `node tools/build.mjs aurora` na raiz. O HTML funciona offline.

O carro laranja está à esquerda do personagem. Entre com **E** e siga em frente na faixa da direita. Ao passar pelo círculo amarelo da Estação, alcance o carro violeta. Depois, busque a passageira de rosa e leve-a ao hospital. A contagem sobe ao completar cada serviço. O ciclo recomeça depois do resgate.

Na terceira pessoa, a encomenda aparece presa à mão do entregador. Ao alcançar a Estação, a missão usa o item e libera a mão.

**N** inicia outra partida com uma nova semente. O painel mostra o número do mapa. Para repetir uma cidade, abra o HTML com `?seed=17836` substituindo o número pela semente desejada. O relevo suave, a divisão dos lotes, as passagens internas e as alturas variam. As vias principais seguem uma grade para manter as rotas das missões acessíveis.

| Tecla | Ação |
| --- | --- |
| WASD, Shift | Andar e correr ou acelerar, dar ré e virar. Shift eleva o limite para 68 m/s |
| E, Espaço | Entrar ou sair quase parado, frear |
| Clique e mouse, Esc, ← → | Capturar o mouse e olhar, liberar o cursor ou girar pelo teclado |
| V, C | Trocar perspectiva, centralizar a vista do carro |
| G, H, T | Alternar chuva e noite, variar apenas o tráfego |
| M, P | Próxima missão, pausa |
| F3, F9 | Mostrar ou esconder métricas, baixar diagnóstico JSON |

O mapa mantém o norte no topo. A seta branca mostra o rumo, a marca laranja indica o carro estacionado e o ponto amarelo indica a direção do objetivo. A distância no alto é em linha reta.

## Ensaio de carga

A tecla de cada cenário reinicia o diagnóstico. Exporte com F9 antes de trocar de cenário. Os pedestres percorrem destinos nas calçadas mesmo fora da vista. O tráfego é contado à parte.

| Tecla | Pedestres | Trânsito | Condição |
| --- | ---: | ---: | --- |
| 1 | 20 | 8 | Dia seco |
| 2 | 100 | 32 | Dia com chuva |
| 3 | 500 | 90 | Noite com chuva |

Para repetir o ensaio com Playwright, defina `CHROME_BIN` para o executável do Chrome, rode `node tools/build.mjs --test aurora` e depois `node tools/aurora-browser.mjs`. O teste recarrega a página entre cenários, entra no carro, passa à primeira pessoa e percorre 162 m a partir de 40 m/s. A abertura é registrada separadamente. O teste exige deslocamento e descarregamento de setores. Mede o desempenho sem impor uma GPU ou taxa de quadros específica.

Com os personagens articulados, uma execução local com Intel Arc 140T, Chrome sem janela e viewport de 960 × 540 carregou os personagens e os primeiros 25 setores em 0,93 s. Três intervalos excederam 33,3 ms na abertura, com pico de 366,5 ms. Cada percurso medido descarregou 22 setores, com nenhum intervalo acima de 33,3 ms.

| Pedestres | FPS médios | Pior intervalo | CPU média das marcas de sombra |
| ---: | ---: | ---: | ---: |
| 20 | 60 | 17,8 ms | 0,16 ms |
| 100 | 60 | 16,8 ms | 0,17 ms |
| 500 | 60 | 17,0 ms | 0,36 ms |

A amostra dura cerca de 2,85 s por cenário. Uma avaliação de estabilidade precisa de sessões longas na máquina de referência. Os tempos de CPU incluem a submissão ao WebGL. A GPU executa trabalho assíncrono. A memória é o heap JavaScript que o navegador informa, sujeito a arredondamento e coleta de lixo. A construção de setores ocorre em microtarefas e tem contador acumulado próprio desde a abertura.

## Implementação e limites

O mundo vai de −500 a 500 m nos dois eixos, com quatro bairros e 100 quadras de 100 m. O motor gerencia entidades, passos fixos, movimento com deslizamento, direção dos veículos, avanço até destinos, streaming e diagnóstico. O jogo define quadras, rotas, sinais e missões. A simulação usa colisões simplificadas e rotas predefinidas. Os veículos do tráfego seguem faixas retas e retornam na borda oposta. As fachadas espelhadas simulam o reflexo no asfalto molhado. A edição pelo Studio continua disponível para Divina Comédia e Titanic.

O jogador, os pedestres e a passageira usam o corpo articulado da Travessia. Aurora escolhe os figurinos, os destinos e as reações. Os pedestres continuam andando fora da vista. Os personagens próximos recebem esqueletos reaproveitados, com ajuste dos pés no chão a curta distância.
