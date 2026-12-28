# Matéria em células · versão 1

## Como usar

Esta capacidade experimental entra pelo contrato público existente `@travessia/engine/voxel-world`. A receita v1 comum continua atendendo ao pincel. Para optar pelo piloto, o host chama `voxelCellRecipe(terrain, structure?)` com uma receita mecânica válida. O retorno é um documento JSON com `kind="voxel-cells"`, `version=1`, `terrain` e `structure`. A receita inclui a seed, a resolução, a paleta, o perfil mecânico e, se houver, a fonte amostrada. Um contrato de células não interpreta o snapshot comum e vice-versa.

```js
import { createVoxelScene, voxelCellRecipe } from '@travessia/engine/voxel-world'
import { createVoxelEditAdmission } from '@travessia/engine/voxel-edit-admission'

const recipe = voxelCellRecipe(terrain)
const world = createVoxelScene({
  recipe, snapshot, scene, physics, pool,
  homogeneousTerrainMaterials: true,
  admitEdit: createVoxelEditAdmission({ actors, rigidWorld }),
})
const receipt = world.edit({ revision: world.revision, mode: 'dig', center: [16,8,8], workBudget: 10000 })
if (receipt.status === 'committed') {
  const { cargo, connections } = world.cells.lastChange
  const saved = JSON.stringify(world.snapshot()) // inclui a custódia
  const placement = world.edit({
    revision: world.revision, mode: 'fill', center: cargo.from, ticket: cargo.ticket, workBudget: 10000,
  })
  // O host só cobra effort.spentJ de operações confirmadas.
}
```

O exemplo usa o terreno de `examples/voxel-cells/terrain.js`. O host fornece cena, grupo de portas de terreno, pool, poses absolutas e snapshot opcional. Em modo de residência, mantenha a área de edição e os volumes varridos pelos atores e corpos nas chaves prontas, conforme o contrato voxel existente. O campo puro oferece `prepare`, `mesh` e `commit` para testes e autoria. Quando montado, somente `world.edit` publica mudanças. As consultas em `world.cells` não expõem um atalho de commit.

## Autoridade espacial e unidades

- Células duais centradas nos nós da grade original. Cada eixo inteiro interior vai de 1 a `dims[i] - 1`. O intervalo de uma célula é fechado no início e aberto no fim, de `i - 0,5` a `i + 0,5`. Os planos externos de ar são protegidos. XZ são centrados e Y tem origem em zero. `position` converte para metros e `lattice` escolhe o centro mais próximo. A edição exige inteiros, mesmo quando a seleção começa em um raio contínuo.
- Aresta `s = cellSize` em metros, de 0,5 a 2. Ocupação binária de centro positivo. Volume contabilizado `s³` ou zero. Massa em kg igual ao volume vezes `densityKgM3`. A amostra assinada `shapeQ` da origem usa 1/256 de célula por unidade. Ela caracteriza a forma e não é a densidade de massa. Perfis, origem, seed e fonte importada determinam o conteúdo canônico. Uma fonte importada requer as amostras embutidas na receita.
- Uma célula tem ID `x + (nx+1) × (y + (ny+1) × z)`. O dono lógico é único, inclusive em faces, arestas e cantos. Para particionar, use `floor(i/8)` por eixo, com o plano final reservado ao ar. Cada cubo de extração pertence ao chunk de seu canto inferior. Halos só leem os mesmos IDs. Derivadas, interpolações de aresta e bisseções usam coordenadas globais.
- Mantêm-se os limites de 8 células por eixo de chunk, 12 chunks residentes, até 512 lógicos em residência, 6.144 triângulos por chunk, 4.096 linhas entre alterações e registros, 1.000.000 de revisões. Uma retirada reserva uma linha e revisão para o depósito. Um padrão muito denso pode atingir o limite de triângulos antes do limite de linhas. A cena recusa a preparação que extrapola a capacidade. O host deve conservar o último snapshot confirmado.

## Identidade, transação e recuperação

Cada amostra originalmente positiva é a identidade imutável `home` de uma unidade. A consulta `cells.read([x,y,z])` informa identidade, posição, ocupação, material, forma original, volume e massa. `cells.sample(x,y,z)` retorna a amostra derivada para a superfície atual. A origem de nascimento `origin` permanece a mesma em todas as viagens. `from` é o local da última retirada.

O snapshot é uma extensão da serialização nativa, em uma chave privada do host. Os campos são `kind, version, recipeKey, revision, deltas, carried`. A chave é a receita normalizada completa. As linhas ordenadas `[id, home | null]` descrevem exceções à distribuição inicial. A lista `[ticket, home, fromId]` descreve a matéria em trânsito. O ticket é a revisão da retirada dentro daquela linha do tempo. A carga completa, congelada, é reconstruída de `home` e da receita. O chamador nunca informa a massa, o material ou uma nova amostra durante o depósito.

A restauração exige que cada ID positivo deslocado apareça exatamente uma vez entre destinos e registros. Ela rejeita buracos nos arrays, chaves erradas, alterações redundantes, bordas, duplicatas, registros ausentes e IDs fabricados. A gravação local valida consistência, sem autenticar o histórico de um cliente remoto. Um servidor futuro deve validar a versão da sessão e serializar as operações entre jogadores.

1. `dig` valida revisão, célula ocupada e trabalho disponível. A proposta reserva o registro e a vacância no mesmo estado provisório.
2. `fill` exige uma célula livre e um ticket ainda sob custódia. A proposta consome o ticket e posiciona a identidade. Em `home`, a linha de exceção desaparece. Se a retirada ocorreu após deslocamento, devolver a `from` recompõe a exceção anterior. Vizinhos alterados permanecem alterados. O retorno nunca restaura uma cópia antiga do entorno.
3. Cada operação usa `materialEditWork` no volume discreto, o halo conservador em metros, a admissão existente e o mesmo estágio de malhas e colisores. A cena exige ausência de tick e desenho durante a troca síncrona. Uma recusa de permissão, de residência ou de trabalho deixa o estado anterior e cobra zero. Pedidos inválidos ou vencidos lançam erro antes do commit. Falha no registro nativo desfaz os estágios. Falha irreversível ao retirar um colisor antigo exige parar o host, descartar as portas e reabrir o último snapshot, conforme o contrato nativo.
4. Só depois do commit consulte `cells.lastChange` para aquela revisão. `cells.carried()` lista os tickets em aberto inclusive após reabrir. O intervalo entre retirada e depósito é um estado persistível. Uma falha de depósito mantém a matéria nas mãos. O exemplo conduz um registro por vez. A API suporta vários.

## Reconstrução e fronteiras

A superfície virgem usa os mesmos valores e os seis tetraedros originais. O centro removido ou inserido usa sinal de ar ou sólido com magnitude 144. Um anel de 26 vizinhos limita a distância assinada sem inverter ocupações. Os pontos médios próximos de uma edição são derivados na meia grade, com alcance quadrático 6 nessa escala. O desempate usa o menor ID. A ordem de bisseção segue comprimento e IDs globais. A união ou diferença suave tem banda de 128 unidades e respeita arestas de sinal uniforme. Os valores auxiliares desaparecem ao restituir a matéria. Esse suporte geométrico de 0,5625 célula é um parâmetro de reconstrução, independente do raio do pincel antigo.

Os cubos incidentes e o anel de derivadas produzem chaves sujas quando o intervalo fechado do chunk intersecta `centro ± 2` nos três eixos. A caixa de admissão cobre o centro ± 2 células, limitada ao domínio. As alterações do gradiente influenciam normais além da mudança física. O cache por malha some ao final da chamada. Three e portas nativas recebem os mesmos buffers de posição e índices. O exemplo interpola apenas o acabamento óptico nos vértices com os três materiais PBR do pool, projetados nos eixos do mundo. Atributos ópticos não deslocam posições ou trocam IDs físicos. Grupos mistos continuam com o único colisor e coeficientes uniformes existentes.

## Propriedades e extensão estrutural

O contrato `terrain.mechanics.profiles` v1 mantém densidade em kg/m³, atrito e restituição adimensionais e trabalho de retirada e colocação em J/m³. Os perfis protótipo são calibrações de jogo. O contrato complementar `structure[material]` exige o conjunto exato da paleta e os campos a seguir.

| Campo | Significado | Validação atual |
| --- | --- | --- |
| `behavior` | Regime desta receita para esse material | Somente `stable` nesta versão |
| `hardnessPa` | Dureza expressa como pressão de indentação | Número finito não negativo ou `null` |
| `cohesionPa` | Coesão | Mesma regra |
| `compressionPa`, `tensionPa`, `shearPa` | Resistências à compressão, tração e cisalhamento | Mesma regra |

Ausência de medição é `null`. O trabalho de escavação não fornece dureza ou resistência. Nenhuma resistência opcional aciona dinâmica. Na v1 todas as receitas se normalizam para comportamento estável por material. Não há chave de gravidade do terreno. O próximo contrato poderá admitir rocha coesa, solo friável e granular após exigir seus parâmetros e um resolvedor compatível. O resolvedor lê a mesma distribuição e solicita operações validadas. Um regime desconhecido é rejeitado na entrada.

`cells.links(p)` deriva seis contatos por face, o vizinho inferior e a camada basal candidata. `lastChange.connections` enumera o centro e os vizinhos a invalidar. `cells.component(p, limite)` visita no máximo 1.024 ocupações, com padrão 128. Após uma remoção, consulte os vizinhos ainda ocupados e deduplique os conjuntos. Um resultado truncado é inconclusivo. A base geométrica é candidata a apoio. Cargas externas, orientação dos contatos, forças entre materiais e resistência permanecem fora da prova. Uma ilha isolada pode permanecer onde está.

### Passagem futura para Rapier

Proposta de extensão, sem execução nesta etapa.

1. O resolvedor genérico confirma uma falha com os contatos, cargas, resistências e condições de contorno da receita. Reserva, em uma revisão, os IDs ordenados, o conjunto de chunks e a região varrida. Uma consulta truncada não autoriza a reserva.
2. Um descritor versionado contém ID da transferência e da revisão, IDs `home`, posições locais e transformação, massas por material, centro de massa e inércia derivados, superfície fechada e formas de colisão compatíveis com o corpo dinâmico. O host prepara a malha restante, a geometria do corpo e uma licença do Rapier existente, inicialmente sem contato ou simulação.
3. Em uma barreira do passo fixo, retire a posse do terreno e seus colisores antigos e publique a nova superfície com a licença física ativa. Cada identidade pertence ao terreno, à custódia ou a um corpo, sempre a um único dono. Só um conjunto de colisões participa de cada tick. Falhas anteriores à publicação descartam os recursos provisórios. Uma falha nativa irrecuperável interrompe a simulação e exige recuperação da última revisão íntegra.
4. Um save futuro inclui a licença e o estado rígido sob a mesma revisão da distribuição. Na reintegração, valide todas as células livres, perfis, limites, contatos e conflitos antes de desativar o corpo. Consuma a licença uma vez e devolva as mesmas identidades em uma transação. Nenhum arredondamento de pose pode eliminar matéria.

## Integração posterior

O Studio poderá aceitar a variante no validador de documento voxel existente e expor perfil, seleção, inventário e comandos no painel atual. A Divina poderá optar por visita com chave própria e os mesmos controles, guardas de ocupação, KCC e rigidWorld. Os saves v1 continuam separados. A conversão de um histórico contínuo editado exige uma importação explícita e auditada de nova base com proveniência. Esta entrega testa a fonte original amostrada da Selva e não converte históricos.

Para a frente de LOD, forneça uma visão somente de leitura da revisão, grade, halo, amostras e sinais de refinamento no limite do chunk. A chave de trabalho precisa incorporar identidade da receita, revisão e geração de residência. Uma transição 2:1 exige compatibilizar também as bisseções das faces e conferir a mesma borda fina antes de publicar. Até uma prova conjunta, mantenha o modo distante separado. Nenhum worker ou scheduler foi alterado.
