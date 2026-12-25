# Setores e renderização • #31 e #32

O núcleo não importa Three nem jogos. O build impede dependências em stream e resolution e verifica a presença dos dois módulos nas duas aplicações.

```js
import { worldStream } from '@travessia/engine'
import { Display } from '@travessia/engine/graphics'

const stream = worldStream({
  size: 8, radius: 3, budget: 4, seed: 42,
  state: save.sectors, sampleTerrain: ground.height,
  loadSector: (key, cell) => assets.decode(key, cell.seed, cell.lod, cell.state, cell.signal),
  unloadSector: (key, descriptor) => assets.release(descriptor)
})
const display = new Display(canvas)
display.setQuality(1)
function frame(observer) {
  stream.update(observer)
  scenery.sync(stream.values(), stream.revision)
  display.render(scene, camera)
}
// Ao redimensionar, display.resize(). Ao sair, stream.dispose() e display.dispose().
```

O jogo fornece coordenadas em metros, função de altura independente da residência e descritores de CPU. Chaves x,z usam piso inclusive em coordenadas negativas. Cada update prioriza o centro e inicia até budget cargas, descontando as pendentes. O anel externo usa LOD 1. O anterior continua ativo até a conclusão da troca. O carregador pode retornar valor ou Promise, deve respeitar AbortSignal e liberar recursos parciais em caso de erro. O stream descarta respostas tardias, repete falhas no próximo update e chama unloadSector por valor, inclusive nas trocas. O jogo mantém as edições em state (Map por mundo, persistida pelo dono do save), nunca em uma cópia do descritor.

Divina Comédia mantém as posições compactadas, instancia a grama em células de 8 m e reutiliza lotes de GPU. Titanic distribui fragmentos de gelo em células de 24 m e consulta a altura das ondas a cada quadro. Ambos liberam o stream junto da malha. A base contínua e as colisões permanecem residentes. O agendamento em microtarefas reparte o trabalho entre quadros, sem worker ou rede.

Display aceita cena Three e câmera, perfis 0 a 2 e present com sobreposição. resolution reduz a escala em 1/16 após 60 quadros acima de 25 ms em média e recupera após duas janelas abaixo de 18 ms. Limites de 75% a 100% por eixo, com reinício do histórico temporal ao mudar. O sinal mede cadência total, incluindo CPU. alloy usa PBR apenas nos metais selecionados. O reflexo hemisférico aproxima céu e chão e a luz indireta acompanha a neblina e a chuva. A água mantém o reflexo planar de objetos.

WebGPU foi avaliado por compatibilidade. Os materiais GLSL com onBeforeCompile, os alvos de profundidade e o pós-processamento dependem do WebGLRenderer. A versão usa WebGL2 mesmo em aparelhos com WebGPU. Sem suporte ao pós-processamento HDR continua disponível a renderização direta. Não há caminho WebGPU nativo nesta entrega.

## Comparação offline

Executar node tools/build.mjs --test e CHROME_BIN=/caminho/chrome node tools/benchmark-world.mjs prefixo em cada revisão, copiando o script para a base 08e9d36. Chromium SwiftShader, 480 × 270, rota em movimento, 4 quadros de aquecimento e 24 medidos com readPixels, percentis por posto mais próximo. A janela é menor que a primeira adaptação. Limites definidos antes da alteração de +20% p50, +35% p95 e +10% por contagem de recursos gráficos.

| Cena | p50 ms | p95 ms | Geometrias / texturas | Heap JS aproximado MB | RMSE visual normalizado |
|---|---|---|---|---|---|
| Éden | 346,1 → 282,1 | 552,3 → 476,6 | 73 / 37 → 73 / 37 | 81,4 → 64 | 0,0019 |
| Titanic | 134,8 → 102,6 | 233,7 → 216,1 | 40 / 24 → 41 / 24 | 37,3 → 26 | 0,0242 |

Amostra de desenvolvimento antes do ajuste final da capacidade dos lotes. Os PNGs do último quadro mostram a margem e o reflexo do navio preservados. RMSE mede diferença, não preferência. O heap varia com a coleta de lixo e a contagem de recursos não mede VRAM. Os tempos de software não estimam FPS em placa dedicada. Os testes simulam ida e volta por 100 setores, troca de LOD e descarte tardio.
