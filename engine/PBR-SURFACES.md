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

## Detalhe multiescala opcional

Sem `detail` a receita v1 segue o cálculo anterior, inclusive a transformação UV. Um teste compara o JSON normalizado e os bytes de três mapas dos dez presets com a revisão ae049e7. Este exemplo solicita explicitamente o acabamento de rocha.

```json
{
  "version": 1, "preset": "stone", "seed": 78145,
  "color": "#101115", "accent": "#807972", "roughness": 0.77,
  "normal": 1.08, "relief": 0.51,
  "detail": {
    "version": 1, "meters": 3.8, "direction": 33,
    "macro": 0.75, "meso": 1.2, "micro": 1.04, "contrast": 1.07,
    "chips": 0.25, "deposits": 0.23, "stains": 0.1
  }
}
```

| Campo de detail v1 | Intervalo e efeito |
|---|---|
| meters | 0,25 a 12. Lado do padrão em metros quando 1 UV equivale a 1 m e scale é 1. Repetições por UV = scale / meters. Padrão 3 |
| direction | −360 a 360 graus no plano UV, em torno da origem. Padrão 0. Os três mapas usam a mesma matriz |
| macro, meso, micro | 0 a 2. Pesos das manchas amplas, estrutura intermediária e grão fino. Padrão 1 |
| contrast | 0 a 2. Contraste com compressão dos extremos. Padrão 1 |
| cut | 0 a 1. Na pedra, interpola fraturas naturais e oito fiadas de quatro blocos |
| bark (opcional) | 0 a 1. Em madeira opaca não metálica, mistura a fibra de madeira existente com casca longitudinal irregular. Omitir preserva a identidade e bytes da receita v1; 0 preserva seus mapas. |
| barkDensity (opcional) | 0,5 a 2, quando bark > 0. Densidade da mesma morfologia compartilhada, arredondando 15 × densidade por 5 × densidade células periódicas. O valor 1 preserva os mapas aprovados; omitir preserva a identidade da receita v1. |
| chips, stains, deposits, oxidation | 0 a 1. Lascas, manchas, depósitos e óxido de ferro. Padrão 0. Use oxidação em metais ferrosos |

A mistura usa os mesmos controles de detalhe nas duas bases. Veios, juntas, corrosão e desgaste alimentam cor, altura e acabamento. O albedo é sRGB. Normal tangente e parâmetros são lineares. R fica branco, G guarda rugosidade e B metalicidade. Não há oclusão pintada como iluminação, deslocamento geométrico ou nova física. Grão subpixel se perde com mipmaps e resoluções menores. O padrão é periódico, portanto grandes paredes podem repetir. Escolha o período e a direção pela área e varie a seed entre lotes independentes. Evite mudar a seed entre faces contínuas.

Adquira durante a preparação, conserve o handle e só então instale o material. Reserve no orçamento o conjunto residente mais o custo da próxima aquisição ou lote. Uma falha por orçamento deixa as referências anteriores válidas. Desanexe antes de release. Os testes cobrem troca, rejeição, compartilhamento e descarte dos quatro objetos por material.

### Casca de madeira

Use `materialCatalogue['forest-bark'].recipe` da API `@travessia/engine/material-catalogue`
como acabamento reutilizável. O motivo periódico orienta fibras e fissuras em V,
com placas ópticas quebradas, largura e continuidade irregulares e grão multiescala.
A mesma estrutura influencia albedo, altura (normal tangente) e rugosidade: as
fissuras mais escuras são mais rugosas. Não é fotografia, não inclui iluminação
pintada e não acrescenta passes. No tronco procedural, U é uma volta completa e
V acompanha o comprimento da madeira; preserve UVs contínuos para a emenda
periódica. Uma aquisição 256² custa 1.048.572 bytes teóricos nas três cadeias de
mipmaps, compartilháveis pelo pool. A colisão da casca exige placas geométricas
com seus próprios limites e espessuras: a textura nunca é a autoridade física.

A geometria e os mapas podem compartilhar o mesmo contrato, sem consultar pixels:

```js
import {barkMorphology} from '@travessia/engine/bark-morphology'
const field = barkMorphology({seed: recipe.seed, macro: recipe.detail.macro,
  meso: recipe.detail.meso, micro: recipe.detail.micro, density: recipe.detail.barkDensity ?? 1})
const plate = field.sample(u, v)  // ID, distância da fissura, largura e relevo óptico
const outlines = field.outlines({resolution:256,maxPoints:10,gap:1})
```

A função é periódica em U/V e independente de câmera, renderizador ou física.
Cada contorno vem da mesma fronteira que o albedo/normal/rugosidade, não de
outra distribuição aleatória. Os vértices são aproximados pela tesselação de
um contorno medido, limitados pelo orçamento explícito; a parte interna da
fissura pode não receber placa. Cada ID pode ter componentes desconectados.
O contorno tem orientação anti-horária, centro na placa e coordenadas
desenroladas em relação ao centro, inclusive nas emendas. Repita/escale/
rotacione o domínio de UV conforme a matriz da receita; `forest-bark` usa
1 repetição por UV e direção 0. O gerador geométrico continua responsável pela
espessura física, escala, colisão e recorte pela superfície real do objeto.

### Sessão de worker para material multicamada

`createBrowserPbrWorkerFactory(...)` mantém o comportamento de uma requisição
por worker quando chamada diretamente. Um consumidor que possui um lote finito
pode abrir `factory.beginBatch()`, que devolve uma função com o mesmo contrato
de requisição, as mesmas estatísticas e um `close()` idempotente (ou `null` se a
fábrica estiver ocupada/indisponível). Apenas uma requisição está ativa e um
worker físico pode existir por vez. Cada resposta continua validada pelo ID,
versão e tamanho/independência dos três buffers transferidos. Cancelamento e
erro aposentam o worker; uma sessão fechada não aceita novas requisições.

A aquisição cooperativa dos materiais de terreno em pool próprio abre esse
lote apenas para as camadas (solo, trilha, rocha e depósito opcional). Encerra
o worker tão logo elas estejam em leases na thread principal, e sempre
encerra o lote no `finally` (inclusive cancelamento, geração interrompida ou
falha). Não há worker vivo durante a residência do material; não muda os
mapas, a fábrica PBR, o cache, a qualidade, a textura ou a apresentação. As
contagens de workers criados/reutilizados/encerrados distinguem chamadas
lógicas de inicializações reais; tempos de CPU/worker não são FPS nem VRAM.
