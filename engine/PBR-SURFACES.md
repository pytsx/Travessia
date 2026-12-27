# Superfícies PBR v1

Módulo opcional `@travessia/engine/pbr-surfaces`. Não registra materiais, não importa jogos e não altera o conteúdo de cenas existentes. Nenhum asset de terceiros foi adicionado. Os padrões são calculados localmente. A demonstração offline inclui a licença do Three.js que já acompanha a engine.

## Uso

```js
import { surfacePool, surfaceRecipe } from '@travessia/engine/pbr-surfaces'

const surfaces = surfacePool({ budgetBytes: 16 * 1024 * 1024 })
const recipe = surfaceRecipe(JSON.parse(text))
const handle = surfaces.acquire(recipe, 1)
mesh.material = handle.material
// Depois de remover a malha ou trocar o material
handle.release()
// No encerramento do dono do catálogo
surfaces.dispose()
```

Uma receita mínima exige `version` e `preset`. Exemplo para metal patinado:

```json
{
  "version": 1,
  "preset": "metal",
  "blend": "aged",
  "amount": 0.45,
  "seed": 369,
  "scale": 1.5,
  "wear": 0.26,
  "dirt": 0.18
}
```

| Campo | Contrato |
|---|---|
| version | 1 |
| preset, blend | wood, stone, brick, concrete, metal, glass, fabric, ceramic, soil, aged. blend opcional ou null |
| amount | peso do segundo padrão entre 0 e 1. Padrão 0,5 com blend e 0 sem blend |
| seed | inteiro de 0 a 4294967295. Padrão 1 |
| color, accent | cores sRGB #rrggbb dos dois extremos do padrão |
| roughness, metalness | bases entre 0 e 1, moduladas localmente pelas máscaras |
| scale | 0,125 a 16 repetições por UV. Use UVs não degenerados e densidade consistente entre malhas |
| relief, normal | relevo visual de 0 a 1 e força das normais tangentes de 0 a 2 |
| variation, dirt, wear | contraste do padrão, sujeira e desgaste entre 0 e 1 |
| opacity | 0,05 a 1. Valores menores que 1 usam transparência sem escrita de profundidade |

O JSON de presets fica em [src/pbr-presets.json](src/pbr-presets.json). `surfaceRecipe` interpola cores em espaço linear e valores escalares, aplica substituições explícitas e devolve uma receita completa congelada. O peso também combina os padrões de altura, cor e junta antes de gerar as normais. Para recalcular os valores padrão ao mudar o peso, forneça a receita mínima com o novo peso. O JSON exportado fixa todos os valores resolvidos. A qualidade pertence ao consumidor. A seed e as coordenadas UV definem o padrão, com amostragem mais fina nas resoluções maiores.

## Auditoria e limites

- [graphics.js](src/graphics.js) fornece `Display`, `daylight` e `alloy`. O catálogo usa MeshStandardMaterial e a implementação existente de alloy para reflexão hemisférica em metal e vidro. O gancho de [daylight.js](src/daylight.js) já encadeia os materiais Standard, inclusive sombras. A demonstração usa esse caminho e o HDR de [post.js](src/post.js) quando suportado. Não há shader adicional.
- [surface.js](src/surface.js) aplica wetFinish a materiais com shininess e specular. O módulo novo mantém rugosidade e metalicidade nos canais G e B de uma textura linear compartilhada. O mapa de cor usa sRGB e o mapa normal usa dados lineares. As três texturas RGBA8 têm repetição periódica e mipmaps.
- [terrain-textures.js](src/terrain-textures.js) oferece WebPs CC0 para terreno. O preset soil é exclusivamente visual e independente da geometria e da física do terreno. Desgaste em UV não detecta quinas da malha. O vidro aproxima brilho e transparência, sem refração, cáusticas ou sombras coloridas. O relevo não desloca vértices.
- A primeira aquisição gera mapas de modo síncrono na CPU. Prepare durante carga ou edição, fora do loop de simulação. Aquisições idênticas no mesmo pool reutilizam o material vivo. Use um pool por cena iluminada. Trate os objetos emprestados como somente leitura. Retire a malha antes de liberar a última referência. Ao usar `dispose(root, shared)` de graphics, inclua o material e seus mapas no conjunto compartilhado. A liberação do pool cobre inclusive mapas normais e de parâmetros. `dispose()` encerra o pool inteiro.
- `surfaceBytes(q)` calcula o armazenamento teórico de três cadeias completas, de N×N até 1×1. Valores por receita entre 262.140 (128), 1.048.572 (256) e 4.194.300 bytes (512). `pool.stats` relata mapas vivos e teto, por padrão 16 MiB. Uma nova aquisição acima do teto falha antes da geração. Reserve margem para manter uma receita antiga durante a troca. As estimativas excluem alocações internas do driver, buffers de CPU e alvos do renderer.

## Demonstração e reprodução

Na raiz, após `npm ci` com Node 24:

```sh
node --test tests/pbr-surfaces.test.mjs
node tools/surface-lab/build.mjs
CHROME_BIN=/caminho/para/chrome node tools/surface-lab/check.mjs
```

Abra `dist/Travessia-Materiais.html` offline com WebGL 2. O botão Restaurar iguala B à base A. O painel atualiza ao confirmar cada ajuste. Escolher outra base ou alterar a mistura recalcula B. A mesma câmera, esfera e placa são usadas em dois desenhos sucessivos com histórico temporal reiniciado. A tela coloca os dois resultados lado a lado. Os contadores de chamadas somam os dois desenhos, sombras e pós-processamento. Não há renderização contínua em repouso.

O teste de navegador grava `Travessia-Painel-PBR.png`, `Travessia-Superficies.png` e `pbr-metrics.json` em dist. Confere igualdade com parâmetros idênticos, contraste A/B, três iluminações, troca de qualidade, contadores de recursos após aquecimento, importação, exportação e rejeição de versão inválida. As medições com SwiftShader são verificações de recursos, não um benchmark de FPS em hardware físico.

Integração independente. Após revisão do módulo, um consumidor pode importar a API e decidir seu orçamento. A integração de autoria e persistência no Studio fica para uma PR coordenada separadamente.
