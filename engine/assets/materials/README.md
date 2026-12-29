# Superfícies ambientais v1

`biomes-v1.json` é uma coleção de cinco receitas autorais para a API pública existente
`@travessia/engine/pbr-surfaces`. Cada entrada contém um identificador estável, nome
de apresentação e uma receita PBR v1 (`recipe`). Não são novas famílias, shaders,
biomas renderizados ou texturas externas. São acabamentos UV; nenhum altera
automaticamente terreno, vegetação, água, colisão, clima ou conteúdo de jogos.

| Receita | Família | Uso representativo | Período UV (m*) | Roughness base |
|---|---|---|---:|---:|
| dry-loam | soil | terra seca/caminho | 1,40 | 0,86 |
| wet-loam | soil | barro úmido/margem | 1,40 | 0,37 |
| river-sand | soil | areia fina de margem | 0,80 | 0,82 |
| fractured-scree | stone | solo rochoso fragmentado | 0,85 | 0,79 |
| weathered-rock | stone | pedra intemperizada esverdeada | 2,25 | 0,88 |

* Metros somente se 1 UV corresponde a 1 m da superfície. A malha é responsável
pela densidade UV. Não há deslocamento de vértices, grama, musgo volumétrico, poças
ou seixos geométricos. Terra seca e úmida compartilham seed e período para
permitir comparação; o barro tem albedo mais escuro e rugosidade menor, não
metalicidade. Todos os materiais são dielétricos opacos. Nenhuma alegação de
medição física ou de material escaneado.

## Uso

- No laboratório existente: `node tools/surface-lab/build.mjs`, abra
  `dist/Travessia-Materiais.html` offline e escolha **Coleção ambiental**. A usa
  a família original/tipo; B usa a receita selecionada. **Salvar JSON** exporta
  a receita normalizada, não o catálogo ou metadados.
- Em código, copie o objeto `recipe` para `surfaceRecipe` e adquira com
  `surfacePool`, sem criar um segundo gerador. Remova a malha antes de liberar
  a última referência. A mesma receita e qualidade compartilham um material sob o mesmo pool, com referências de aquisição independentes.
- No documento de cena do Studio, uma entrada
  `{kind:"surface",key:"dry-loam",data:recipe}` em `studioRecipes.items` usa
  o mesmo esquema que o editor Material. Vincule-a a uma entidade suportada
  com `{key:"dry-loam",target:"id-do-bloco",anchor:"root",loop:false}` em
  `studioRecipes.links`. O teste verifica a compilação pelo host existente.
  O laboratório não é o Studio; esta entrega não adiciona seleção de catálogo
  ao shell do Studio nem modifica o shader de terreno.

A qualidade pertence ao consumidor. A 256², cada receita usa três mapas RGBA8
com mipmaps e um custo teórico de 1.048.572 B; cinco receitas residentes somam
5.242.860 B (~5 MiB), 15 texturas e cinco materiais. Isso não mede VRAM, heap
ou FPS físico. A/B usa dois materiais (~2 MiB) e libera os anteriores via pool.
Não gere mapas no loop de simulação.

```sh
node --test tests/pbr-biome-catalog.test.mjs tests/pbr-surfaces.test.mjs tests/pbr-detail.test.mjs tests/pbr-study.test.mjs
CHROME_BIN=/caminho/chrome node tools/surface-lab/check-biomes.mjs
```

O teste nativo usa o HTML real offline, verifica dez capturas A/B (cinco
receitas × duas iluminações), custo de mapas, estabilidade dos recursos,
exportação/reabertura e qualidade 128/256/512. SwiftShader valida a rasterização
WebGL, não o desempenho em hardware físico.

## Madeira natural

`wood-bark-v1.json` adiciona a coleção Vegetais e a receita `forest-bark` de
madeira com casca. É uma receita da mesma família `wood` e da fábrica PBR v1,
com `detail.bark: 1`, mapeamento longitudinal V e período de 1 UV. Mantém
a coleção ambiental original e o acabamento de nogueira existentes intactos.
Fissuras, fibra, normal e rugosidade são gerados deterministicamente; novas
sementes não requerem imagens externas. O Studio preserva esse campo opcional
ao aplicar e salvar material. `detail.barkDensity` opcional (0,5–2) controla
a quantidade de placas identificáveis no campo puro `barkMorphology`. A geometria
pode traçar os mesmos contornos em UV; o relevo do mapa por si só não cria
colisão.
