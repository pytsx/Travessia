# Controle do jogador em mundo aberto

A primeira referência de qualidade na Travessia é conseguir olhar para trás durante uma corrida, voltar ao rumo inicial e continuar no caminho esperado. GTA VI é uma referência de experiência de mundo aberto. Os comportamentos e limites aqui são escolhas de projeto da Travessia.

## Contrato das versões 1.6 e 1.7

| Intenção do jogador | Resposta esperada | Quem decide |
| --- | --- | --- |
| Olhar ao redor | Movimento relativo imediato, sem segurar um botão. Parar o mouse interrompe o giro. | O motor lê os deslocamentos. O jogo define a sensibilidade. |
| Completar uma ou várias voltas | A direção horizontal acumula voltas. Olhar acima ou abaixo limita apenas a inclinação. | O motor mantém o rumo em radianos e o jogo escolhe os limites verticais. |
| Correr e mudar de direção | W segue o rumo horizontal. A diagonal não aumenta a velocidade. A animação pode acompanhar o giro com atraso limitado. | O motor calcula a velocidade. O jogo define corrida, guarda, gelo, salto e peso. |
| Olhar para trás ao pilotar | O leme continua no comando do barco. A câmera acompanha seu rumo com um desvio livre. | Titanic soma o rumo do barco ao desvio. C zera apenas esse desvio. |
| Trocar de perspectiva | V conserva a direção escolhida. A posição da câmera e o enquadramento podem mudar. | O jogo escolhe o ponto de vista. O motor preserva o giro. |
| Passar perto de uma árvore ou encosta | A câmera externa encurta a distância e volta gradualmente ao ombro. Isso não altera a direção dos comandos. | A varredura de colisão é compartilhada e a Divina Comédia determina os obstáculos. |
| Atacar, esquivar ou interagir | A direção de jogo continua válida durante o balanço visual e a animação do corpo. | A Divina Comédia usa o rumo do jogador para combate e a velocidade para a esquiva em movimento. |
| Pausar, mudar de janela ou retomar | Limpar teclas e amostras anteriores. Sem giro residual ao voltar. | O motor limpa o mouse. Cada jogo controla pausa e retomada. |

## Fluxo de controle

1. A captura solicita movimento do mouse sem aceleração do sistema quando disponível. Se a plataforma rejeitar essa opção, a Travessia tenta a captura comum. Sem captura, o mouse funciona dentro da janela e as setas permitem continuar o giro.
2. O motor lê cada amostra uma vez. O mouse já entrega deslocamento. Apenas entradas contínuas como as setas usam o tempo do passo de simulação.
3. O rumo horizontal é contínuo. A orientação do corpo acompanha esse valor com atraso máximo de 45° em relação à pose desejada. O caminho mais curto continua útil para um NPC virar em direção a um alvo independente.
4. A câmera pode recuar, inclinar-se, balançar ou mudar de perspectiva. Nenhum desses efeitos devolve um ângulo à simulação. Em terceira pessoa, o deslocamento sobre o ombro diminui ao olhar quase na vertical.

## Critérios de aceitação

- Movendo o mouse sempre para o mesmo lado em terreno livre, cada incremento da direção da câmera deve ter o mesmo sinal, inclusive em ±180°. Uma volta de 2.732 unidades com sensibilidade 1 deve terminar a menos de 0,06° do rumo inicial.
- No teste de regressão, depois de 90 movimentos de 25 unidades, insira um deslocamento horizontal contrário de 960 unidades e um vertical de 540. Em uma janela de 960 × 540, esse evento isolado deve produzir zero rotação. A próxima amostra normal deve ser aplicada de imediato.
- Inverter o movimento real, olhar na vertical, trocar a vista e pausar não devem gerar uma rotação compensatória. Testar nos dois sentidos, a pé e no barco.
- Depois de três voltas completas, W deve continuar alinhado ao rumo. Na simulação de um segundo, as velocidades devem coincidir a 30, 60 e 144 atualizações por segundo.
- Em hardware real, repetir com mouse de alta sensibilidade, escala do Windows diferente de 100%, janela e tela cheia. Verificar movimentos rápidos em baixa taxa de quadros. A filtragem é heurística e um único evento muito grande pode ser confundido com um salto do cursor.

Execute `npm test` e `npm run e2e`. O teste de navegador percorre as duas perspectivas e mede a direção da câmera 3D a cada deslocamento.

## API de jogabilidade 1.7

- `PlayerView` mantém a órbita independente, a aproximação da mira e o ombro. A aplicação chama `update(dt, free, aim)` e envia deslocamentos angulares a `look`. O retorno usa o menor arco. O corpo mantém o rumo original durante o olhar livre.
- `locomotion` resolve aceleração, reversão, frenagem, peso, resposta aérea e gelo. `terrainPace` amostra a inclinação. `supportHeight` considera obstáculos com altura de degrau. A Divina Comédia admite até 42 cm e usa os oito degraus laterais de cada acesso à ponte.
- `focus` combina distância, ângulo, condição de interação e prioridade de missão. `Mount` verifica alcance, ocupação e pontos livres para desembarque. A aplicação controla o percurso e as ações permitidas.
- `controller().sample()` lê o primeiro gamepad padrão disponível. `down` consulta o estado e `pressed` detecta a borda. `pulse` solicita vibração opcional. O menu de ajustes grava zona morta radial, curva, sensibilidade, inversão vertical e vibração no armazenamento local do navegador.

Consulte [os comandos e mapeamentos](../README.md#novos-comandos-da-travessia-17).

### Gestos de teclado

`keyboardDoubleTap` interpreta uma ligação declarativa do jogo com janela em
milissegundos do relógio monotônico dos eventos DOM: duas pressões reais
separadas por soltura, mesma direção, sem repetição automática. Foco/UI
reiniciam o gesto. Ctrl/Meta/Alt continuam destinados ao navegador. Em
Divina Comédia a configuração padrão é W,W / A,A / S,S / D,D em até 250ms;
Shift permanece corrida, B do controle continua esquiva. A direção local
explícita é convertida pelo rumo do ator para acionar a mesma ação de esquiva,
com o cooldown, energia e colisão existentes. O gamepad continua a direção
por velocidade existente. Nenhuma tentativa de bloquear Ctrl+W do Chrome.
