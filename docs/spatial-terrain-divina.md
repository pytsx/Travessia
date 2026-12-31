# Material espacial · adaptação Selva / Divina

Depende da fundação espacial de materiais do Veredas. A apresentação
continua opt-in por `?matter=2`, apenas na Selva já contemplada pela
fábrica 2.0; o caminho aprovado anterior, as receitas gravadas e as
demais regiões continuam byte a byte iguais. A mudança não introduz
colapso de terreno, cultivo, edição de mundo ou outro estado meteorológico.

A cena captura sua própria região material e seu campo de clima, não
a posição atual do jogador. O mesmo mapa R8 da umidade física recebe
um canal G estático de oportunidade de formação. A umidade é atualizada
pela autoridade regional existente, inclusive nas margens da continuação
e na travessia da ponte. O canal de formação é produzido uma única vez
em coordenadas globais. Com climatologia regional, consulta a receita
global; no clima legado usa a mesma aproximação habitual determinística
(de seis referências) que já existia, sem fabricar história de tempo
ou alterar o clima atual. A sombra fixa de 0,73 e exposição fallback
0,4 continuam sendo parâmetros autorais da receita Selva anterior.
A colonização lenta dos troncos conserva seu dono.

## Amostras e samplers

Para não exceder o orçamento gráfico, os três mapas de cor já gerados
pelo pool próprio são reunidos em um array **sRGB** de 3 camadas;
as três normais empacotadas e os três campos de sinais do musgo em um
array **linear** de 6 camadas. O hardware continua filtrando a cor no
espaço correto. São duas unidades de textura no lugar das seis
unidades de cor e normal das camadas já empacotadas. O mapa RG8 usa
a unidade que já era usada para umidade. Depósitos continuam usando
suas próprias texturas de cor/normal, a máscara e o limite de
samplers preexistentes. A altura de musgo é atenuada pela máscara do
depósito, sem deformar malha nem interferir na colisão. Nenhum passe
foi adicionado. Não há geração por região ou frame.

Em 512² com o depósito real, os mapas base conservados declaram
16.777.740 bytes incluindo a projeção antiga, e os dois arrays novos
12.582.900 bytes; a projeção possui 1.080 bytes. O limite conservador
de todas as referências + arrays é 29.361.180 bytes, e a cópia CPU
dos arrays é 9.437.184 bytes. Os mapas base continuam sob a mesma
vida útil do pool e são liberados apenas no encerramento da cena.
O shader novo não usa os samplers antigos das camadas base; a
residência/upload realmente efetuado cabe ao ensaio de WebGL, não
se confunde com esta soma. Nenhuma matriz ou lease compartilhado
externamente é substituída. O caminho com pool externo permanece
inalterado. Uma receita espacial incompatível é recusada explicitamente.

Na medição CPU isolada, uma preparação síncrona 512² com depósito
passou de 1.201 para 1.625 ms; é uma única tomada, sem afirmar custo
de quadro ou FPS. Na preparação progressiva da ponte, as linhas
do sinal cedem o relógio existente.

## Evidências

Os hashes combinados dos mapas e shader dos caminhos antigos (v1
padrão, material v2 bakeado, v2 bakeado com depósito) coincidiram
exatamente. Na Game real, seed 234890, oportunidade habitual de
formação varia de aproximadamente 0,067 a 0,454. A cena usa uma
projeção e os mesmos dois arrays em ambas as variantes de luz e
nas duas continuações de margem. Salvar e reabrir reproduziu os
bytes. A preparação real da ponte confirma a mesma oportunidade
em coordenadas globais compartilhadas; trocar o coordenador altera
só o canal físico R, não o canal estático G. Os testes de areia,
estado físico regional, shader de depósito e fallback anteriores
continuam passando. A revisão de custo e aspecto no navegador
ainda é obrigatória.

```sh
node --import ./tools/test-physics.mjs --test tests/spatial-terrain-array.test.mjs tests/terrain-moisture-projection.test.mjs tests/terrain-procedural.test.mjs games/divina-comedia/tests/campaign-river-sand.test.mjs games/divina-comedia/tests/campaign-regional-wetness.test.mjs
node tools/build.mjs --test --voice-fixture divina-comedia
SNAP_DIR=dist/spatial-terrain-proof/native SPATIAL_QUALITY=1 node --import ./tools/test-physics.mjs games/divina-comedia/tests/spatial-terrain-array-browser.mjs /caminho/base/test-index.html dist/test-index.html
```

A fixture A/B usa a mesma campanha, seed, checkpoint, horário
e câmera controlada, ambos com `matter=2`. Ela observa samplers
de programas realmente linkados, textura array enviada, depósito,
chamadas/triângulos do terreno e estado físico inalterado, além de
registrar quadros do solo seco, úmido e passagem de areia. A prova
de travessia física está no teste da Game e não é inferida da
filmagem com câmera instrumental.
