# Camada de pose secundária

A engine cria uma instância por esqueleto humano no controlador compartilhado (`humanMotion`). Os estilos terrestres e aquático compõem a camada após o mixer; o aplicativo fornece intenção e apoio. O controlador altera apenas rotações locais. A aplicação continua dona da posição física, do estado de locomoção e do início de cada transição. Nenhum corpo físico é movido pela animação.

```js
import { poseLayer } from '@travessia/engine/humans'
const pose = poseLayer(bones)
// Após restaurar a pose, amostrar o mixer e ajustar os apoios
pose.climb(dt, rise, gait)
```

- Em `climb(dt, rise, gait)`, rise representa a subida à frente em metros do modelo. A camada aumenta gradualmente a inclinação do tórax e a altura da perna em balanço. Na Divina Comédia cobre rampas e escalada de degraus ou pedras transitáveis de até 42 cm. Não habilita subida de paredes. Ataque e salto mantêm prioridade.
- Em `swim(dt, gain, slope)`, slope é o ângulo lateral da superfície em radianos. O Titanic atenua o balanço do tronco e pescoço, reduzindo o ganho até zero no embarque. O apoio no barco usa a matriz do casco e continua independente.
- `fall(dt, floor, gain, scale)` mistura o clipe de queda com ragdoll parcial. O clipe guia o tronco. Punhos e tornozelos integram gravidade, amortecimento, alcance e piso em coordenadas mundiais. O alcance anatômico pode impedir contato em desníveis extremos. Não há colisão entre membros nem queda física da raiz.
- Restaure a pose com os controladores de pés e tronco antes do próximo mixer. Chame `reset()` ao reposicionar ou trocar de ação. Descarte o controlador com o ator. A camada importa somente Three.js e o solucionador do próprio módulo de animação. Sem a camada, os clipes existentes continuam funcionando.

O acervo empacotado contém quinze clipes terrestres (sete de locomoção CMU e oito de contexto Quaternius) e três aquáticos. Não há uma base densa de poses e trajetórias para Motion Matching. A implementação atual conserva a mistura por fase e usa os contatos disponíveis, sem acrescentar downloads de movimento. O comando `node tools/benchmark-motion.mjs` mede CPU por personagem com os esqueletos reais, sem GPU.
