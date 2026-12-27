# Receitas de ambiente e contato · VFX v2

Quatro documentos originais de conteúdo, sem textura externa, malha externa,
áudio, código de jogo ou dependência de Divina Comédia. A mesma fábrica pública
compila e apresenta as receitas; este diretório não instala nem ativa efeitos
em qualquer campanha automaticamente.

| Receita | Aplicação | Identidade visual | Janela máxima do plano |
| --- | --- | --- | --- |
| [stone-impact.json](stone-impact.json) | Contato com pedra/alvenaria | Lascas minerais facetadas, grãos pequenos e pó baixo | 0,89 s |
| [metal-contact.json](metal-contact.json) | Contato metálico | Flash curto, leque de faíscas quentes com resfriamento | 0,61 s |
| [water-splash.json](water-splash.json) | Contato com superfície líquida | Gotas e dois pulsos de ondulação de baixa opacidade | 0,81 s |
| [steam-vent.json](steam-vent.json) | Saída de vapor/condensação | Jato vertical finito, expansão e dissipação suave | 2,77 s |

A fonte é a posição XYZ aceita pelo host em metros; nenhuma receita tem
socket externo obrigatório, textura emprestada, biblioteca de materiais ou
serviço de superfície. Para água, a posição deve estar **na superfície
líquida** que o host já calculou, não no leito. A ondulação é visual: não
altera altura, corrente, colisão ou dinâmica do fluido. Pedra/metal são
efeitos de contato e não detectam material ou aplicam dano. A versão metálica
tem direção de emissão autorada; o host pode adaptar o documento para outra
orientação pela propriedade `direction`, usando o mesmo contrato de validação.
O vapor é finito; um host que queira uma emissão recorrente deve repetir a
receita em sua própria agenda, respeitando o orçamento e o encerramento do
efeito. Não há loop implícito ou timer do navegador no conteúdo.

## Uso

```js
import {compileVfx, createVfx} from '@travessia/engine/vfx'
// O arquivo JSON é lido/importado pelo host, não baixado em reprodução.
const plan = compileVfx(documentoJSON)
const fx = createVfx(scene, {particles:128,effects:8,segments:256,
  spheres:4,instances:48,near:8,far:32})
fx.prepare([plan]) // opcional, antes de qualquer play
// Apenas depois do evento aceito pelo host:
const handle = fx.play(plan, {position:contatoReal})
fx.update(1/60, camera.position)
// O host controla o relógio, pausa, cancelamento e descarte.
fx.dispose()
```

As cores/parametrizações expostas são valores de autoria normais da versão 2;
a semente pode ser fornecida pelo host para uma variação reproduzível.
No Studio, importe os arquivos na ferramenta de Efeitos, salve a receita
no projeto e vincule a **Impactos** ou **Solo**, conforme o caso. Todos
os planos passam pelo mesmo compilador e são portáveis no documento do
projeto; não precisam do registro de texturas ainda indisponível.

## Provas

```sh
node --import ./tools/test-physics.mjs --test tests/vfx-content.test.mjs
node tools/vfx-content-preview.mjs
# Opcional: captura nativa, somente com Chromium disponível.
CHROME_BIN=/caminho/chrome node tools/vfx-content-preview.mjs --capture
```

O último comando gera um HTML de prova offline independente em
`dist/vfx-content-preview/preview.html`, usando o renderer Three nativo e
a própria fábrica de VFX. O cenário usa apenas suportes geométricos simples
para contextualizar o contato, não água/física simulada ou imagens compostas.
A captura é feita em frames fixos, com contadores do motor, GL e rede.

O teste Node executa todos os quatro planos simultaneamente na mesma fábrica
com os limites acima, verificando reprodução determinística dos buffers reais,
saída de todos os handles, pausa, cancelamento, rebase, LOD distante e zero
descartes. Picos observados nesse fixture: 83 partículas, 117 segmentos,
14 instâncias e 3 lotes de VFX visíveis. Isto não é medição de FPS ou VRAM
do jogo. A mesma suíte prova o documento de Studio por salvar/reabrir e
consumir os vínculos na apresentação nativa compartilhada.

A prova WebGL inicial reproduziu 12 quadros, três por receita, em Chromium
offline, sem descartes, erros GL/JS ou requisição HTTP. Os picos visíveis
nas amostras individuais foram de 39 partículas/18 instâncias (pedra),
32 partículas/33 segmentos (metal), 28 partículas/92 segmentos (água) e
22 partículas/22 segmentos (vapor); a fábrica usou até dois lotes VFX
visíveis em um quadro individual. São capturas do cenário isolado e não
um benchmark de gameplay. O HTML permite repetir cada receita em movimento.
