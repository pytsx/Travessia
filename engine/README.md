# Travessia · API 1

O pacote usa versionamento semântico. Mudanças compatíveis acrescentam capacidades opcionais. Uma mudança que quebra chamadas existentes exige uma nova versão principal, migração dos consumidores e atualização dos testes. O campo `apiVersion` identifica a versão principal do ciclo de execução.

Os únicos pontos públicos são `@travessia/engine`, `@travessia/engine/graphics` e `@travessia/engine/three`. Este último expõe Three.js e mergeGeometries para extensões visuais. As aplicações podem construir malhas e materiais próprios sobre a versão de Three.js adotada pelo motor. A simulação básica não importa WebGL nem requer DOM.

## Execução

```js
import { mount } from '@travessia/engine'

const stop = mount({
  apiVersion: 1,
  prepare(dt, now) { return !paused },
  step(dt) { simulation.advance(dt) },
  render(dt, now) { view.draw(simulation) },
  resize() { view.resize() },
  dispose() { view.dispose() }
})
```

- `prepare` recebe segundos desde o quadro anterior, limitados a 0,12 s, e o instante do navegador em milissegundos. Retornar falso suspende a simulação e zera o saldo.
- `step` recebe 1/60 de segundo. Retornar falso interrompe os passos restantes do quadro. O jogo escolhe as regras e o estado.
- `render` roda uma vez por quadro, inclusive em menus. `resize` e `dispose` são opcionais. A função de parada cancela o próximo quadro e chama a limpeza uma única vez.
- `createLoop` devolve a função de quadro para testes sem navegador. `capture` solicita captura do mouse. `lookInput(canvas, active, rotate)` entrega deltas em radianos, eixos nas bordas, `reset` e `dispose`.

## Espaço e física

Metros, segundos e radianos. O plano de movimento é XZ, a altura é Y e o rumo zero aponta para −Z. Rumo positivo gira para +X.

- `moveBody(obstacles, body, dx, dz, bounds)` altera a posição de um corpo circular `{x,z,r}`. Os limites `{x,z}` representam meias extensões em torno da origem. O jogo determina o deslocamento e interpreta o resultado.
- `indexObstacles(array, extent)` cria uma grade para obstáculos estáticos. Reindexe após mutações. Fora da área coberta, as consultas usam a lista completa. `blocked` testa segmentos e `sweepCamera` aceita uma função de altura do cenário.
- `waves(components)` aceita até quatro tuplas `[kx,kz,frequência angular,amplitude]`. A elevação soma termos `A sen(kx·x + kz·z − ω·t)`. `at(x,z,t)` amostra a altura. `float({x,z,yaw},t,comprimento,largura)` estima altura, arfagem e balanço com quatro amostras. É uma aproximação de superfície, sem simulação volumétrica de fluidos.

## Gráficos

`Display` cria a câmera e o renderizador WebGL. `resize` aplica o orçamento de pixels. `present(scene,overlay,overlayCam)` admite uma segunda cena opcional com profundidade separada. `instance` agrupa malhas estáticas repetidas sob uma raiz sem transformação. `sectors` filtra grades trianguladas por visibilidade.

`atmosphereDome` recebe cores, direção de luz e volume de ruído do céu. Passe os mesmos uniformes para `waterSurface(scene, options)`.

| Opção | Contrato |
| --- | --- |
| geometry | BufferGeometry horizontal em coordenadas de mundo com posição e atributo escalar depth em metros |
| sky, ripples | Uniformes do céu e textura de pequenas ondulações |
| deep, shallow | Cores de fundo e superfície rasa |
| field, frozen | Campo opcional de ondas e chave para congelamento |
| current, roughness | Vetor de deslocamento da textura e intensidade das pequenas ondulações |
| lights | Até oito pares de posição Vector3 e cor Color, lidos por referência |

A geometria contém a altura de repouso. O shader reduz a amplitude na margem e zera o movimento no gelo. A malha interpola os vértices deslocados e pode diferir levemente da amostra analítica. `update(t, {x,z,strength,dx,dz})` recebe o tempo em segundos, uma intensidade de 0 a 1 e a direção opcional da esteira. `dispose()` remove a superfície e libera geometria e material. As texturas de entrada continuam sob responsabilidade do chamador.
