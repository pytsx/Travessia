# Cinco famílias PBR distintas — acabamentos v1

`distinct-finishes-v1.json` contém cinco receitas autorais com **cinco geradores
diferentes da engine**, não cinco recolorações de pedra/terra.

| Receita | Gerador | Resposta pretendida |
| --- | --- | --- |
| Latão polido | metal | Alta metalicidade, brilho metálico quente, pouca rugosidade |
| Porcelana vitrificada | ceramic | Dielétrico liso e opaco, acabamento branco, juntas suprimidas por meso 0 |
| Lã de trama visível | fabric | Dielétrico difuso áspero, trama cruzada do gerador existente |
| Nogueira envernizada (aparência) | wood | Veios direcionais de madeira e brilho moderado |
| Vidro fumê | glass | Dielétrico de baixa rugosidade, translucidez aproximada |

São **receitas do esquema PBR v1 já existente**, não novos materiais de shader.
Nenhum asset externo, renderer, campanha, terreno, Studio ou jogo é alterado.
Não são materiais escaneados nem uma medição laboratorial. A aproximação de
verniz não tem camada clearcoat separada; a lã não simula fibras volumétricas
nem sheen; a porcelana não simula subsurface scattering. O vidro usa a
transparência aproximada do contrato atual, sem refração/cáusticas. As receitas
não inventam um material de couro ou mármore: não existem amostradores de couro
ou veios de mármore específicos no catálogo atual. Um trabalho futuro pode
adicionar esses padrões ao sampler, preservando o shader/renderer, com prova
visual própria; não é apenas mudar nomes de presets.

## Consumo

Cada `recipe` valida diretamente via `surfaceRecipe`; passe à API pública
`surfacePool` do pacote `@travessia/engine/pbr-surfaces`. Cada aquisição
retorna uma referência; remova a malha antes de liberar a última referência.
Para importar no laboratório existente, exporte apenas o objeto `recipe`
desejado como JSON e use Abrir JSON após
`node tools/surface-lab/build.mjs`. O laboratório compara a base da família
com o acabamento. Os objetos são também válidos no campo `data` de uma
entrada `studioRecipes.items` de tipo `surface`, vinculada a um objeto
geométrico numa cena Studio; o teste exercita o compilador real do host.
A seleção não substitui o conteúdo aprovado de jogo.

A 256² cinco materiais simultâneos custam 5.242.860 B em três cadeias de
mipmaps por receita (estimativa de armazenamento de mapas, não VRAM).
Gere durante a preparação, não dentro de um frame. Qualidade 128/256/512
permanece responsabilidade do consumidor.

```sh
node --test tests/pbr-distinct-finishes.test.mjs tests/pbr-surfaces.test.mjs tests/pbr-detail.test.mjs tests/pbr-study.test.mjs
CHROME_BIN=/caminho/chrome node tools/surface-lab/check-distinct-finishes.mjs
```

O teste de navegador usa a importação/exportação nativa real do laboratório
offline, compara cada material em duas iluminações e registra orçamento,
diferenças de pixels e contagens de recursos. SwiftShader não mede FPS em
hardware físico.
