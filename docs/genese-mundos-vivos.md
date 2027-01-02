# Gênese de mundos vivos

Veja também a [biblioteca científica de perfis naturais](genese-perfis-naturais.md), com a integração dos carvalhos, os perfis ambientais opcionais e a prova A/B.

A gênese calcula um estado de partida para o terreno, a vegetação e os materiais da Travessia. Por exemplo, em uma encosta ensolarada a chuva remove material, o escoamento o transporta para cotas mais baixas e a perda de solo reduz as oportunidades de germinação. Em um vale úmido a cobertura cresce, muda o sombreamento e favorece musgo. Troque a chuva mantendo o território e a semente para inspecionar a diferença.

Esta implementação estende a área [Ambiente](ambientes-vivos.md) da PR #486. O histórico longo termina antes dos períodos de chuva, seca ou estações que o autor programou em dias. O relógio de jogo assume a partir daí.

## Experiência no Studio

1. Abra `dist/studio.html`. Na barra da cena, escolha **Ambiente**. Use um terreno de superfície. Em um mundo vazio, os primeiros traços ativam a iluminação externa e os materiais procedurais.
2. Arraste **Elevar** para criar uma encosta, pinte **Floresta** na encosta e **Brejo** embaixo. Desenhe o **Rio** da nascente até a saída. Coloque uma **Árvore narrativa** ou marque uma **Reserva**. Uma rota inviável ou que cruze uma proteção pode ser recusada. Cada pintura pode ser desfeita.
3. Abra **Gênese de mundos vivos**. Escolha uma idade inteira entre 0 e 200.000 anos. Altere chuva, erosão ou fertilidade. Os multiplicadores admitem valores entre 0 e 200%. Use **Reproduzir**, pause e arraste a linha do tempo ou clique nas setas.
4. Selecione **Mapa** e consulte a célula com o ponteiro. Compare escoamento, desgaste, sedimento, solo, pioneiras, copa e musgo no mesmo lugar. A panorâmica desenha símbolos de densidade por célula. O número de árvores na lateral é o número de instâncias que o território realmente gerou para o jogo.
5. **Aplicar presente** grava uma operação no histórico do Studio. Navegar pela cronologia preserva o projeto original até a aplicação. **Retirar gênese** conserva a pintura. Confira a ocupação em **Paisagem 3D**, avance dias de seca ou chuva, salve o JSON e publique o HTML. Dentro do jogo, H recolhe uma pedra próxima e J a deposita em um ponto livre.

No volume voxel do Studio, a ferramenta Ambiente continua lendo as faces expostas e preservando as edições. A linha do tempo de formação e a escultura de altitude desta versão requerem superfície. Uma bacia ou travessia nativa mantém o próprio leito. O ajuste de altitude e o desenho de um rio novo ficam disponíveis no terreno livre.

## Jogos

| Destino | Como abrir | O que fica estável |
| --- | --- | --- |
| Divina Comédia | `dist/index.html` → Campanha → Formação do novo mundo → Gênese de mundos vivos → **Usar semente 234890 · 100 mil anos** → Iniciar campanha | Oito capítulos, espécie de cada bioma, pontes, itens, entradas, saídas, encontros, caminhos e fundações. Perfis existentes sem a versão de gênese mantêm o gerador original. |
| Veredas | `dist/veredas.html?genesis=1&seed=4172` ou **Mapa → Outra propriedade → Gênese de mundos vivos → Abrir vale** | Área inicial, propriedade por semente, identidade das páginas voxel, inventário, recursos removidos, lavouras, construções e escavações. A geração v4 usa armazenamento separado de v2/v3. |

Em um carregamento com trabalho de geração, a câmera ortográfica lê os estados intermediários do próprio gerador. O ângulo acompanha o avanço histórico. O navegador pode agrupar várias etapas no mesmo quadro. Não há duração mínima, reprodução adicional ao fim ou pausa na troca contínua de capítulos. Na cena inicial de Divina e em Veredas, o painel permanece visível durante a preparação final do jogo. O Studio permite rever cada etapa em ritmo próprio.

## Contrato comum de formação

A [prova na Divina](genese-evidencias/README.md) separa a correção da forma dos galhos do efeito de envelhecer o território. O piloto usa as malhas aprovadas da campanha. O Studio e Veredas compartilham campos, amostragem, receita e cronologia. As outras espécies e malhas mantêm seus próprios apresentadores.

O Studio guarda o seguinte objeto em `ecology.genesis`. A ausência da chave preserva o modo anterior.

```json
{"version":1,"age":100000,"rain":1,"erosion":1,"fertility":1}
```

A idade no Studio aceita inteiros de 0 a 200.000. Zero apresenta o relevo inicial. Os três multiplicadores aceitam valores de 0 a 2. A campanha admite 100 a 200.000 anos ou o padrão do capítulo se o campo ficar vazio. Em Veredas a receita atual é fixa em 240 anos, com identidade própria. Outra receita de jogo requer outra identidade de geração e persistência.

| Chamada em `@travessia/engine/world-genesis` | Responsabilidade |
| --- | --- |
| `genesisRecipe(raw)` | Valida a versão, chaves e intervalos. |
| `genesisSteps(options)` | Lê `seed`, `recipe`, `climate.sampleAt`, `heightAt`, `cells`, `step`, `x0` e `z0`. Aceita `solar`, `windSeed`, `waterAt`, `protectedAt`, `habitatAt` e `woodland`. O domínio inclui a vizinhança externa. |
| `generateGenesis(options)` | Consome o mesmo iterador quando basta o estado final. |
| `formTerrainSteps(field, inputs)` | Aplica o deslocamento uma vez ao campo nativo antes de colisores, desenho e seleção. Recalcula os depósitos do perfil ativo. |
| `regionalGenesis(options)` | `prepareAt` gera por etapas, `warm` antecipa a vizinhança, `sampleAt` consulta a região responsável e `resident` informa a ocupação. |
| `genesisCheckpoint(frame,identity)` | Conserva os campos finais e verificações de integridade. O consumidor grava com sua identidade versionada. |

O iterador produz `relief → water → soil → pioneers → forest → present` conforme a idade. Estados repetidos têm significado físico próprio. Em execução fatiada, passos sem valor cedem controle. Cada estado contém `stage`, `year`, `age`, `cells`, `step`, `x0`, `z0`, `grid` e `sampleAt(x,z,out?,channels?)`. Leia cada matriz pelo índice `j*(cells+1)+i`. Em coordenadas de mundo, use a amostragem bilinear. Consultas otimizadas com canais explícitos leem a grade bruta. Aplique a proteção exata do anfitrião antes de alterar a malha.

| Família | Campos do estado |
| --- | --- |
| Terreno e restrições | `height delta rock reserve slopeX slopeZ` |
| Clima, luz e água | `rain temperature exposure flow water moisture` |
| Transporte e superfície | `rainWear riverWear windWear wear sediment dust weathering` |
| Atmosfera e abrigo | `windX windZ windLoadX windLoadZ windLoad shelter` |
| Solo e sucessão | `soil pioneer canopy moss litter` |

Alturas, cortes e depósitos são expressos em metros. Os gradientes são razões de comprimento. Vazão, cargas e índices ecológicos são relativos. Um quadro de 65 × 65 amostras ocupa 507.000 bytes em 30 matrizes. O limite de seis regiões guarda 3.042.000 bytes de matrizes finais, além de objetos, buffers transitórios e geometria. O halo máximo tem 27 células. A determinância pressupõe funções puras de coordenadas globais e a mesma versão da receita.

## Crescimento e continuidade

- As normais de relevo condicionam a incidência solar e o vento regional. Drenagem pela maior descida e transporte eólico têm destinos distintos. A cobertura estabiliza o substrato e freia o vento. A deposição altera a próxima inclinação. Uma parte da matéria pode continuar em trânsito ou sair da área. A grade representa processos locais e discretos, sem resolver bacias continentais nem ventos turbulentos completos.
- `solveCrownGrowth` lê a envoltória de madeira dos três níveis de detalhe da espécie, a superfície triangular e uma margem para rajadas. Oito setores contínuos compartilham luz livre e carga de vento acumulada. O crescimento ocorre no espaço local antes da pose instantânea. Raízes, ponto de implantação e versão da malha ficam intactos. A campanha aplica os coeficientes a madeira, folhagem, passe de sombra e contato. Verifique `deficit` ao experimentar topografias novas. O processo é limitado e usa uma aproximação espacial.
- O material regional recebe a umidade histórica na primeira admissão. O desgaste altera a exposição da casca aprovada. Umidade, abrigo e oclusão da superfície modulam a colonização existente. O depósito de solo usa a grade do terreno. No presente, o agendador mantém clima, solo e musgo. A copa estrutural fica formada e responde a vento e contato. Não há recálculo contínuo de toda a estrutura lenhosa nem erosão geológica durante a partida.
- Na Divina, `campaignFormation` deriva sementes de capítulo e mantém a origem atmosférica. O perfil guarda `genesis`, `genesisAge` quando informada, `genesisWindSeed`, `seeds` e `formed` por capítulo. O armazenamento local do navegador guarda o progresso e o IndexedDB guarda os campos finais por versão, capítulo, semente, idade e vento. Um cache ausente ou danificado exige reconstrução determinística da parte imutável sem reapresentar a cronologia. Dados do jogador e relógios continuam no perfil. Mantenha o mesmo navegador, origem e caminho do HTML. Não há avanço pelo relógio civil enquanto o jogo está fechado.

## Dados e execução

- `engine/src/world-genesis.js` exporta a receita v1, a sucessão ecológica, o iterador de formação, a aplicação a uma malha nativa e o cache regional. A receita serializável do Studio está em `ecology.genesis`. A seed, o bioma, o histórico em dias e os traços continuam em `ecology`. A gravação armazena parâmetros e intervenções em vez de copiar a série inteira de malhas.
- O terreno original, suas fundações, a escultura de altitude e os leitos autorais antecedem a passagem de erosão. A primeira amostra já contém esses condicionantes. Um passo hidráulico escolhe a maior descida dos oito vizinhos ponderada pela distância. Material desgastado fica no solo ou segue para jusante. Os fluxos são relativos. A rede de rios navegável ou atravessável continua sob a autoridade de cada jogo e da drenagem do Studio.
- A retenção usa o substrato e a climatologia regional existentes. Temperatura, orientação, escoamento, umidade e rocha condicionam a fertilidade. Os passos biológicos leem o dossel anterior para dispersar sementes. Recrutamento em clareiras, mortalidade, competição com ervas e retorno de matéria ao solo variam com o intervalo de tempo. A colonização depende de água e sombra. O modelo trabalha com populações locais. Os coeficientes de crescimento e as idades são parâmetros de direção ambiental, sem calibração paleoclimática.
- Em 240 anos há 16 estados. Em 100.000 anos são 17, com seis transferências iniciais, nove épocas de vida e mais duas passagens de transporte durante a sucessão. Os campos residem em matrizes Float32. O runtime dispensa as cópias intermediárias quando não há observador. As duas vistas usam `engine/src/genesis-view.js`.
- `livingEnvironment` recebe o resultado antes de semear os ocupantes. A posição, a colisão, a projeção de materiais, o clima, as 16 parcelas, as retiradas e o ponto de retomada seguem o contrato de Ambiente. A idade participa da identidade da gravação. Objetos manuais ficam fora da lista de ocupantes gerados.
- Em Divina, `campaign-genesis.js` define idade, limites de cobertura e normais climáticas por capítulo. A preparação de uma ponte confere também a versão de geração. O sombreamento e o musgo da Selva e do Jardim continuam no agendador da campanha com prioridade do estado salvo.
- Em Veredas, a região de baixa resolução ocupa 96 × 96 m com passo de 1,5 m. Cada malha fina continua sob controle do streaming voxel em páginas de 6 × 6 m. O cache retém até seis regiões concluídas e prepara a próxima por etapas. Em uma consulta fria fora da antecipação o gerador pode precisar concluir uma região de maneira síncrona.
- Um halo de `2 × transferências iniciais + épocas + 6` amostras cobre as dependências de fluxo, declive e dispersão. As condições de fronteira vêm das coordenadas globais. A circulação é local e limitada. O teste compara todos os valores de quatro regiões geradas separadamente com um domínio maior, inclusive cantos e diagonais.
- O identificador `veredas-regional-genesis-v1` vincula o gerador de matéria à receita fixa de Veredas. A evolução da cobertura rasteira visita no máximo duas páginas próximas a cada 30 ticks. Ao regressar, a cobertura recompõe até seis observações do solo a intervalos de 600 ticks, no relógio da simulação. Isso dá uma memória climática finita de até um minuto. A agricultura e a matéria continuam nos respectivos registros persistentes. Nenhum ciclo de vegetação cria uma árvore coletável durante a partida.

## Verificação

Execute a partir da raiz. Para os ensaios de navegador, defina `CHROME_BIN` com o executável do Chromium disponível no ambiente. Os testes locais usam WebGL por software.

```sh
npm ci
npm run build
node --import ./tools/test-physics.mjs --test tests/world-genesis.test.mjs tests/studio-genesis.test.mjs tests/living-environment.test.mjs games/veredas/tests/genesis.test.mjs games/divina-comedia/tests/genesis.test.mjs
node studio/workspace/genesis-browser.mjs
node tools/build.mjs --test veredas divina-comedia
node tools/genesis-browser.mjs
node tools/genesis-divina-browser.mjs
node --import ./tools/test-physics.mjs tools/genesis-crown-gpu.mjs
node --import ./tools/test-physics.mjs tools/genesis-crown-benchmark.mjs
node tools/genesis-benchmark.mjs dist/genesis/Vale.json
npm test
```

O teste do Studio gera o vale por gestos reais e exercita o histórico de edição, a publicação e a reabertura sem rede. O teste dos jogos lê a sequência apresentada e a versão efetiva da partida. A medição alterna idades e compara a montagem do mesmo projeto com e sem a etapa de gênese, após cinco aquecimentos. Ela exclui o carregamento dos recursos gráficos e os quadros da GPU. A taxa de quadros no hardware de destino ainda precisa de medição.
