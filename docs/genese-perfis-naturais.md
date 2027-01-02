# Perfis naturais da Gênese

A [biblioteca científica](../science/README.md) fornece referências numéricas às fábricas da [Gênese de mundos vivos](genese-mundos-vivos.md). As observações originais ficam no conjunto externo. Há 2.158 bytes de parâmetros botânicos no JSON e mais 1.016 bytes de referências ambientais em três arquivos opcionais. O jogo funciona offline. A biblioteca não carrega mapas, malhas de árvores ou um histórico por indivíduo.

## O que entra em cada mundo

| Etapa existente | Integração |
| --- | --- |
| Formação | `genesisSteps`, `formTerrainSteps` e `regionalGenesis` continuam responsáveis por terreno, água, reservas, clima e sucessão. A biblioteca lê o resultado de `sampleAt` quando uma árvore já foi admitida. A reserva exata e uma fração interpolada de reserva de pelo menos 0,5 desativam a adaptação. |
| Divina | `mundo.js` consulta os perfis durante a distribuição nativa. Apenas árvores procedurais do tipo `tree` recebem a referência. Os ciprestes, traços manuais e portais ficam intactos. A visita e o desenho sem visita passam a referência ao mesmo `solveCrownGrowth`. |
| Studio | `livingEnvironment` anota os carvalhos gerados. `living-landscape.js` aplica a proporção vertical à instância e à margem de visibilidade. Árvores ribeirinhas de outro catálogo e objetos narrativos mantêm as escolhas do autor. |
| Veredas | `landscape.entities` mantém a filtragem, sequência aleatória, IDs e área de partida. `veredasTreeAxes` entrega a mesma escala ao desenho e ao contato da ferramenta. As páginas, os recursos removidos e a massa do voxel permanecem sob autoridade dos sistemas existentes. |

Sem Gênese o perfil fica ausente. Não se grava o indivíduo de referência. A chave espacial deriva da seed do território e de x e z arredondados a 1/1.024 m. Uma reconstrução usa o mesmo pacote v1, mesmo com visita em ordem inversa e expulsão do cache. O perfil não entra no cache de relevo porque nenhum campo persistido depende dele. O perfil v1 é fixado na criação de novas formações: campanha da Divina (identidade /oak-1), receita Gênese do Studio e novo save regional do Veredas. A ausência do campo oakProfileVersion identifica a apresentação legada (v0) de mundos anteriores. Não há migração silenciosa da geometria ou do estado físico; versões desconhecidas são recusadas. O laboratório geológico A/B da Selva permanece v0 em todos os braços de pesquisa, para isolar a alteração mineral.

## Do dado à forma

1. A biblioteca só atua na família de carvalhos da fábrica. Os cinco táxons são referências de forma e adequação ecológica da paleta. Não afirmamos que a floresta ficcional reproduz uma comunidade geográfica real.
2. A escolha ponderada considera a umidade, a luz descontada a cobertura, a chuva e a temperatura regional. Os rankings de tolerância a sombra, seca e encharcamento e os descritores relativos de chuva e frio vêm das fontes. Os pesos e a seleção Gumbel-max são decisões autorais. O relevo já influencia a temperatura. Os índices do ambiente não recebem rótulos em °C ou mm.
3. Dos casos completos sem alertas do Tallo, o compilador calcula os quantis de diâmetro e ajusta por mínimos quadrados `ln H = a + b ln D` e `ln R = c + d ln D`. Todas as dimensões estão em metros. A matriz triangular de Cholesky codifica a covariância amostral dos resíduos das mesmas árvores. Uma amostra conjunta usa dois desvios normais com comprimento limitado a 2,5. D fica entre os percentis 5 e 95, H e R entre extremos medidos e 2R/H entre os percentis 5 e 95 da espécie. Solo, exposição e carga de vento deslocam o quantil de D em até um quinto da escala. O diâmetro de referência nunca substitui o raio do colisor.
4. Na Divina, a razão largura/altura altera a abertura inicial dos oito setores da copa. A transferência usa 75% do raio máximo como aproximação do raio médio e limita a elevação das extremidades. O solver original conserva a resposta a luz, vento e encosta, com os mesmos 12 floats por pose. A geometria procedural, as raízes e a malha de casca permanecem as mesmas. Uma envoltória de 16 faixas de altura por modelo compartilhado reduz o excesso de margem no teste de câmera. A margem de deslocamento completa continua disponível para o contato.
5. Studio e Veredas usam modelos do catálogo com outra escala. A transferência nesses dois apresentadores fica entre 0,94 e 1,18 na vertical, sem modificar o número de galhos ou a largura do tronco. É uma aproximação mais limitada do que a deformação da copa da Divina. Nenhum apresentador reestima o perfil a cada quadro.

## Consultas explícitas por domínio

```js
import {sampleOak,oakProfiles} from '@travessia/engine/natural-oaks'
import {naturalSite} from '@travessia/engine/natural-site'

const tree = sampleOak(seed, x, z, history.sampleAt(x,z))
const wood = tree && oakProfiles[tree.species]
const conditions = naturalSite(history, x, z, {
  texture:'Loam', annualRainMm:1000, minC:-20, pH:6,
  month:{meanC:19,days:30,daylightHours:13,rainMm:70}
})
```

Os números do exemplo são entradas de demonstração. A consulta aceita um frame ou o proprietário regional. `compatible` lista carvalhos cujos descritores USDA são compatíveis com as condições informadas. `soil` fornece água residual, saturação, retenção e condutividade. `demand` fornece demanda potencial e saldo mensal. A identificação opcional `lithology: 'U12e.04-F'` seleciona exclusivamente a população de tufo estudada. Se a identificação for desconhecida a consulta falha. Se estiver ausente o perfil retorna nulo. Esses dados adicionais ficam disponíveis aos autores sem converter os índices da Gênese em medições locais. Não recalibramos resistência, umidade dinâmica, erosão, fricção, dano ou cargas seguras de árvores vivas.

## Reproduzir as provas

Use Node 24 e Chrome. Gere `dist/test-index.html` na revisão de controle `0f2ff608` em outra árvore de trabalho com `node tools/build.mjs --test divina-comedia`. Indique esse HTML como primeiro argumento. O script não adiciona interruptores à versão publicada.

```powershell
npm ci
npm run build
node tools/build.mjs --test divina-comedia veredas
$env:CHROME_BIN = Join-Path $env:ProgramFiles 'Google/Chrome/Application/chrome.exe'
node studio/workspace/genesis-browser.mjs
node tools/genesis-browser.mjs
$env:AGE = '100000'
node --import ./tools/test-physics.mjs tools/genesis-crown-audit.mjs dist/oak-ground.json
node --import ./tools/test-physics.mjs tools/genesis-crown-gpu.mjs
node --import ./tools/test-physics.mjs tools/natural-oaks-audit.mjs dist/oak-cpu.json
$env:REQUIRE_30 = '1'
node tools/natural-oaks-browser.mjs ../controle/dist/test-index.html dist/test-index.html
npm run reference -- --strict
npm test
```

A campanha pode ser inspecionada em **Campanha → Formação do novo mundo → Gênese de mundos vivos**, com semente 234890 e 100 mil anos. No Studio, use **Ambiente → Gênese de mundos vivos** sobre uma floresta pintada. Em Veredas, abra `veredas.html?genesis=1&seed=4172`.

Os [resultados A/B](genese-evidencias/perfis/README.md) incluem os limites da comparação e os arquivos de medição.
