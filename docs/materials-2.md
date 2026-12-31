# Matéria 2.0 · revisão de integração

Base sincronizada em `269e0a9c64903f35818f155be3444b1f87a0681f`. O laboratório #471 é independente deste código. A biblioteca ganhou sete receitas. Use o parâmetro de URL `matter=2` na Selva e no Veredas para avaliar os terrenos e a casca candidata. Salvar o mundo preserva sua identidade. Para retornar à apresentação anterior retire o parâmetro. A troca das fibras periódicas no detalhe Ultra é compartilhada. Nenhuma referência fotográfica ou captura de terceiros faz parte dos assets.

## Contrato público

```js
import {surfaceRecipe,surfacePool} from '@travessia/engine/pbr-surfaces'
const surface=surfaceRecipe({
  version:1,preset:'stone',seed:514,
  detail:{version:1,meters:1},
  morphology:{
    version:2,substrate:'stone',widthMm:211,depthMm:29,density:1.1,
    fissility:.79,strata:.76,coarse:.57,porosity:.48,compaction:.09,
    coat:{kind:'moss',coverage:.72,thicknessMm:11,
      habitat:{humidity:.8,precipitation:.66,exposure:.3,shade:.7}}
  }
})
const pool=surfacePool()
const lease=await pool.acquireAsync(surface,2)
// Utilizar lease.material enquanto a referência estiver viva.
lease.release()
pool.dispose()
```

A versão externa continua em 1. O perfil opcional normaliza todas as chaves da versão 2 antes do cache e rejeita propriedades desconhecidas, misturas opacas incompatíveis e metal na matéria orgânica ou mineral. Os pares são wood/bark, stone/stone e soil/soil. Largura e profundidade são parâmetros nominais em milímetros, sujeitos a compactação, erosão, relevo e escala UV. Para escala física use scale 1 com UV em metros. Densidade de 0,25 a 3, largura de 4 a 600 mm, profundidade de 1 a 60 mm, espessura da cobertura de 0,25 a 30 mm. Os demais fatores variam entre zero e um. As camadas disponíveis são musgo e silte, uma por receita.

1. `pbr-structure.js` avalia células com pesos, vizinhança e distância à fronteira no toro. A localização das estruturas independe da resolução. `pbr-substrates.js` combina placas da malha canônica, fibras desviadas por nós e lascas de casca, estratos interrompidos por falhas de rocha ou partículas angulares parcialmente enterradas em matrizes de compactação variável.
2. A erosão lê exposição e fratura. `pbr-coating.js` usa abrigo local, umidade habitual e o atlas de folhas da colonização existente. O perfil da região é amostrado na origem ao criar o chão. Ele representa uma predisposição por região, sem simulação climática por texel. A casca de campanha preserva o mecanismo de colonização vivo. Mudanças locais de chuva, sombra e umidade continuam com os sistemas existentes.
3. A altura composta alimenta normais métricas e uma aproximação de oclusão por concavidade em quatro raios. Simetria cancela a contribuição de uma rampa plana. A cor recebe pigmento, composição e desgaste. A iluminação indireta recebe a oclusão. São dielétricos com o Fresnel do material padrão de Three, F0 0,04. A variação especular vem da rugosidade e da normal.
4. Três texturas RGBA8 com mipmaps. A terceira contém AO, rugosidade, metal zero e altura normalizada. A altura em metros é (alfa − 0,5) × material.userData.heightRangeM. No caminho empacotado de terreno, alfa da cor e da normal também carregam respectivamente AO e rugosidade. A leitura do terreno mistura as normais das três camadas. A prova de WebGL detectou e eliminou uma leitura extra do normalMap tangencial que sobrevivia à primeira substituição no shader.
5. Cada lease mantém o item no cache até a última liberação. Um trabalho em progresso é compartilhado por identidade. Os jogos podem usar o worker embutido e há fallback cooperativo na aquisição assíncrona. A casca que participa da construção síncrona da cena ainda usa acquire por receita, compartilhado entre árvores. As resoluções 128, 256 e 512 seguem o orçamento existente. 1024 está disponível apenas para receitas v2 e exige 16.777.212 bytes em mapas, sem temporários. O laboratório usa uma receita por vez. A geometria de deslocamento fica na bancada. O seletor de detalhe próximo, a malha canônica e as colisões dos jogos continuam com seus donos originais.

## Evidência e limites

- Com 512², paleta e seed fixas, a fração da energia horizontal em 58 ciclos na altura Ultra passou de 19,4218% para 0,3870%. O sinal antigo reaparecia 8 vezes em UV. A nova textura conserva repetição de tile no limite. A medida detecta o portador específico e não demonstra ausência universal de repetição.
- A casca apresentou desvio de altura equivalente de 4,49 para 4,43 mm, rugosidade de 0,053 para 0,090 e AO média de 1,000 para 0,776. No solo o desvio de altura caiu de 1,93 para 1,45 mm, o de rugosidade foi de 0,042 para 0,089 e a AO média foi de 1,000 para 0,867. Abrir poros, interromper o brilho e variar as bordas mudou a leitura mesmo sem aumentar o relevo global. A altura v1 é reconstruída pela escala da normal e a v2 é lida no canal A.
- O deslocamento no ensaio de 480 px mudou o contorno horizontal absoluto médio em 3,95 px na casca, 2,43 px na pedra e 0,84 px na terra. A esfera de ambas as variantes já tem 101.760 triângulos. Isso demonstra efeito na silhueta. Não justifica aplicar essa tesselação, recalcular colisão ou prometer ganho de desempenho. O ensaio mantém a normal analítica para evitar aplicar a inclinação duas vezes.
- Os vídeos registram quadros WebGL2 de cenas nativas em câmera controlada. Não medem fluidez interativa. Abertura, leitura de um pixel para sincronização, verificação de programas ativos e contagem de recursos estão separadas dos PNGs e da codificação. O custo de desenho inclui a sincronização. O ambiente local usa SwiftShader em CPU compartilhada. A validação de GPU física, análise de cintilação em movimento e aprovação artística continuam necessárias. A série de catálogo muda paleta, perfil e resolução. A decisão causal usa a série pareada A/B.

## Reproduzir

Na raiz da candidata, com Node 24 e CHROME_BIN apontando para Chrome. O diretório de trabalho A deve permanecer no commit base. Obtenha o código do laboratório de #471 nas duas árvores, sem misturar o runtime. Uma árvore limpa pode usar os comandos abaixo.

```sh
git fetch origin codex/materials-2-lab
git worktree add --detach ../base-materia 269e0a9c64903f35818f155be3444b1f87a0681f
git archive cc7aa313345eb16db2fafabe7ad8a7f15f0e56c5 tools/material-bench | tar -x
cp -R tools/material-bench ../base-materia/tools/
npm ci
(cd ../base-materia && npm ci && node tools/build.mjs --test divina-comedia veredas)
node tools/build.mjs --test divina-comedia veredas
P="$PWD/dist/material-proof"
mkdir -p "$P"
for name in baseline compare catalogue displace
do
  node tools/material-cases.mjs "$name" > "$P/$name.json"
done
(cd ../base-materia && node tools/material-bench/run.mjs "$P/A" "$P/baseline.json")
node tools/material-bench/run.mjs "$P/B" "$P/compare.json"
node tools/material-bench/run.mjs "$P/C" "$P/catalogue.json"
node tools/material-bench/run.mjs "$P/D" "$P/displace.json"
node tools/material-compare.mjs "$P"
node tools/material-cost.mjs "$P"
node tools/material-native.mjs selva AB ../base-materia/dist/test-index.html "$P/paired" 100 dist/test-index.html
node tools/material-native.mjs veredas AB ../base-materia/dist/test-veredas.html "$P/paired" 100 dist/test-veredas.html
npm test
npm run build
node studio/workspace/material-catalogue-browser.mjs
VEREDAS_FINISH_ID=moss-schist node games/veredas/tests/material-factory-browser.mjs
```

Em cada jogo a ordem alterna AB e BA, com oito aquecimentos por revisão. O validador compara seed, ambiente, posição inicial e todos os pares de câmera, luz, alvo próximo, chamadas e triângulos. A bancada usa a distância até a superfície nominal da esfera ou plano. A câmera do jogo tem sua própria trajetória. As contagens de samplers são uniforms ativos por programa, não a soma das texturas residentes.
