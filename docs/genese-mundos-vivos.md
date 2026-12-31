# Gênese de mundos vivos

A gênese calcula um estado de partida para o terreno, a vegetação e os materiais da Travessia. Por exemplo, em uma encosta ensolarada a chuva remove material, o escoamento o transporta para cotas mais baixas e a perda de solo reduz as oportunidades de germinação. Em um vale úmido a cobertura cresce, muda o sombreamento e favorece musgo. Troque a chuva mantendo o território e a semente para inspecionar a diferença.

Esta implementação estende a área [Ambiente](ambientes-vivos.md) da PR #486. O histórico longo termina antes dos períodos de chuva, seca ou estações que o autor programou em dias. O relógio de jogo assume a partir daí.

## Experiência no Studio

1. Abra `dist/studio.html`. Na barra da cena, escolha **Ambiente**. Use um terreno de superfície. Em um mundo vazio, os primeiros traços ativam a iluminação externa e os materiais procedurais.
2. Arraste **Elevar** para criar uma encosta, pinte **Floresta** na encosta e **Brejo** embaixo. Desenhe o **Rio** da nascente até a saída. Coloque uma **Árvore narrativa** ou marque uma **Reserva**. Uma rota inviável ou que cruze uma proteção pode ser recusada. Cada pintura pode ser desfeita.
3. Abra **Gênese de mundos vivos**. Teste uma idade de 0, 240 ou 100.000 anos. Altere chuva, erosão ou fertilidade. Os multiplicadores admitem valores entre 0 e 200%. Use **Reproduzir**, pause e arraste a linha do tempo ou clique nas setas.
4. Selecione **Mapa** e consulte a célula com o ponteiro. Compare escoamento, desgaste, sedimento, solo, pioneiras, copa e musgo no mesmo lugar. A panorâmica desenha símbolos de densidade por célula. O número de árvores na lateral é o número de instâncias que o território realmente gerou para o jogo.
5. **Aplicar presente** grava uma operação no histórico do Studio. Navegar pela cronologia preserva o projeto original até a aplicação. **Retirar gênese** conserva a pintura. Confira a ocupação em **Paisagem 3D**, avance dias de seca ou chuva, salve o JSON e publique o HTML. Dentro do jogo, H recolhe uma pedra próxima e J a deposita em um ponto livre.

No volume voxel do Studio, a ferramenta Ambiente continua lendo as faces expostas e preservando as edições. A linha do tempo de formação e a escultura de altitude desta versão requerem superfície. Uma bacia ou travessia nativa mantém o próprio leito. O ajuste de altitude e o desenho de um rio novo ficam disponíveis no terreno livre.

## Jogos

| Destino | Como abrir | O que fica estável |
| --- | --- | --- |
| Divina Comédia | `dist/index.html` → Campanha → Formação do novo mundo → Gênese de mundos vivos | Oito capítulos, espécie de cada bioma, pontes, itens, entradas, saídas, encontros, caminhos e fundações. Perfis existentes sem a versão de gênese mantêm o gerador original. |
| Veredas | `dist/veredas.html?genesis=1&seed=4172` ou **Mapa → Outra propriedade → Gênese de mundos vivos → Abrir vale** | Área inicial, propriedade por semente, identidade das páginas voxel, inventário, recursos removidos, lavouras, construções e escavações. A geração v4 usa armazenamento separado de v2/v3. |

Em um carregamento com trabalho de geração, a câmera ortográfica lê os estados intermediários do próprio gerador. O ângulo acompanha o avanço histórico. O navegador pode agrupar várias etapas no mesmo quadro. Não há duração mínima, reprodução adicional ao fim ou pausa na troca contínua de capítulos. Na cena inicial de Divina e em Veredas, o painel permanece visível durante a preparação final do jogo. O Studio permite rever cada etapa em ritmo próprio.

## Dados e execução

- `engine/src/world-genesis.js` exporta a receita v1, a sucessão ecológica, o iterador de formação, a aplicação a uma malha nativa e o cache regional. A receita serializável do Studio está em `ecology.genesis`. A seed, o bioma, o histórico em dias e os traços continuam em `ecology`. A gravação armazena parâmetros e intervenções em vez de copiar a série inteira de malhas.
- O terreno original, suas fundações, a escultura de altitude e os leitos autorais antecedem a passagem de erosão. A primeira amostra já contém esses condicionantes. Um passo hidráulico escolhe a maior descida dos oito vizinhos ponderada pela distância. Material desgastado fica no solo ou segue para jusante. Os fluxos são relativos. A rede de rios navegável ou atravessável continua sob a autoridade de cada jogo e da drenagem do Studio.
- A retenção usa o substrato e a climatologia regional existentes. Temperatura, orientação, escoamento, umidade e rocha condicionam a fertilidade. Os passos biológicos leem o dossel anterior para dispersar sementes. Recrutamento em clareiras, mortalidade, competição com ervas e retorno de matéria ao solo variam com o intervalo de tempo. A colonização depende de água e sombra. O modelo trabalha com populações locais. Os coeficientes de crescimento e as idades são parâmetros de direção ambiental, sem calibração paleoclimática.
- Em 240 anos há 16 estados. Em 100.000 anos são 17, com até seis transferências hidráulicas e nove épocas de vida. Os campos residem em matrizes Float32. O runtime dispensa as cópias intermediárias quando não há observador. As duas vistas usam `engine/src/genesis-view.js`.
- `livingEnvironment` recebe o resultado antes de semear os ocupantes. A posição, a colisão, a projeção de materiais, o clima, as 16 parcelas, as retiradas e o ponto de retomada seguem o contrato de Ambiente. A idade participa da identidade da gravação. Objetos manuais ficam fora da lista de ocupantes gerados.
- Em Divina, `campaign-genesis.js` define idade, limites de cobertura e normais climáticas por capítulo. A preparação de uma ponte confere também a versão de geração. O sombreamento e o musgo da Selva e do Jardim continuam no agendador da campanha com prioridade do estado salvo.
- Em Veredas, a região de baixa resolução ocupa 96 × 96 m com passo de 1,5 m. Cada malha fina continua sob controle do streaming voxel em páginas de 6 × 6 m. O cache retém até seis regiões concluídas e prepara a próxima por etapas. Em uma consulta fria fora da antecipação o gerador pode precisar concluir uma região de maneira síncrona.
- Um halo de `2 × transferências + épocas + 2` amostras cobre as dependências de fluxo, declive e dispersão. As condições de fronteira vêm das coordenadas globais. A circulação é local e limitada. O teste compara todos os valores de quatro regiões geradas separadamente com um domínio maior, inclusive cantos e diagonais.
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
node tools/genesis-benchmark.mjs dist/genesis/Vale.json
npm test
```

O teste do Studio gera o vale por gestos reais e exercita o histórico de edição, a publicação e a reabertura sem rede. O teste dos jogos lê a sequência apresentada e a versão efetiva da partida. A medição alterna idades e compara a montagem do mesmo projeto com e sem a etapa de gênese, após cinco aquecimentos. Ela exclui o carregamento dos recursos gráficos e os quadros da GPU. A taxa de quadros no hardware de destino ainda precisa de medição.
