# O que os ensaios permitem concluir

O perfil F libera a perna numa transferência sentada quando ambas as solas têm reação e existe contato entre os dois pés. Ele superou o controle da #396 nesta tomada. A vantagem de uma recuperação sobre a #420 ficou restrita à calibração. A recomendação é manter a opção desligada por padrão.

## Mesmo impulso, mesma tomada, seis políticas

Cada célula conta estados físicos estáveis alcançados na primeira tentativa. A adoção pelo KCC e a marcha exigem provas separadas no jogo. A calibração reproduz os 120 ensaios de A a E e acrescenta 24 de F. A reserva tem 16 pares espelhados. A réplica tem 24 pares, com novas combinações de fase e direção. As 480 linhas em [ensaios.csv](ensaios.csv) incluem todos os fracassos.

| Política no mesmo controlador | Calibração | Reserva | Réplica |
|---|---:|---:|---:|
| A · transferência da #396 | 3/24 | 1/32 | 0/48 |
| B · menor carga da #420 | 18/24 | 12/32 | 6/48 |
| C · maior carga | 3/24 | 1/32 | — |
| D · esquerda | 2/24 | 6/32 | — |
| E · direita | 19/24 | 7/32 | — |
| F · arco de abertura, captura, reação e deslizamento | 19/24 | 12/32 | 6/48 |

Os controles de lado fixo ficam fora do jogo. Em F, o custo de cada escolha combina distâncias em metros. Uma aproximação do momento angular ajusta a captura prevista. O contato precisa ter carga positiva, atrito suficiente, superfície fixa e arco viável. Uma previsão nunca cria uma reação de apoio.

Na reserva, F ganhou 11 casos e perdeu zero diante de A, diferença de 34,4 pontos percentuais. O intervalo descritivo de 95% por reamostragem dos pares vai de 15,6 a 56,3 pontos. Na réplica, a diferença foi 12,5 pontos, de 2,1 a 25,0. F e B tiveram os mesmos desfechos individuais nas duas séries. O intervalo degenerado desse empate descreve a amostra. Todos os pares vêm do mesmo guarda e da mesma aquisição. A variação de cenário continua limitada.

## Falhas e custos físicos

- Dos 20 fracassos de F na reserva, 15 terminaram na transferência, quatro na estabilização e um na pressão. Na réplica, 36 de 42 terminaram na transferência. Não há fundamento para classificar todas as quedas como inevitáveis.
- Na reserva, a assistência angular média na janela comum de F foi 1.128,26 N·m·s, contra 1.127,44 em A. O requisito de redução conjunta de assistência e colisão continua em aberto. A penetração máxima de F foi 23,17 mm na reserva e 26,02 mm na réplica. A maior separação de âncora chegou a 4,24 mm. A demanda máxima observada foi 161,5 N·m. O pico de impulso normal na cabeça chegou a 34,16 N·s.
- A auditoria corporal preservou as 46 tomadas. Houve 15 sob KCC e 31 com Rapier, todas estas com uma devolução. O pico de sobreposição medido entre pernas em Rapier foi 15,19 mm. A métrica geométrica de volumes superiores chega a 69,64 mm. Essa medida e a penetração de contatos do solver têm definições diferentes. Ver [movimento.json](movimento.json) e [resumo.json](resumo.json).
- Em 33 impactos complementares, F teve 31 quedas e 33 retomadas. A opção de passo antes da queda, `balanceSteps`, decidiu em oito ensaios e terminou com 31 retomadas. Falhou em `back` e `riser`. A seleção usa o contato da perna que permanece, o atrito, o alcance e o caminho sobre a superfície. Um passo adicional exige retirada e retorno da carga no pé anterior. Os testes geométricos verificam a escolha. Ainda falta demonstrar uma sequência de passos estabilizadores reais. Essa opção ficou desligada na Divina e no Studio.
- Apenas no replay exploratório G, liberar o pé preso contra a canela oposta levou a 13/32 e 10/48. Essa hipótese surgiu após abrir a reserva. Os resultados estão [separados](contato-exploratorio.json) e o ramo não foi ativado no produto.

## Orçamento medido

Chrome 159.0.8154.113 em Windows, Core Ultra 9 285H, renderização por software com SwiftShader. Todos os tempos abaixo estão em milissegundos, na ordem p50 / p95 / p99. O teste pareado usa três rodadas alternadas de 360 passos por configuração após aquecimento. Ele inclui esqueletos, corpos e atualização de matrizes. O teste de jogo usa o cenário da campanha com elenco ampliado artificialmente e 120 atualizações por carga, incluindo a aquisição inicial.

| Residentes | Ativos no pico | Física #396 | Física F | Jogo sem desenho | Jogo com envio ao renderizador |
|---:|---:|---|---|---|---|
| 1 | 1 | 0,7 / 1,0 / 1,2 | 0,6 / 1,1 / 1,3 | 2,8 / 25,8 / 115,4 | 15,4 / 325,0 / 3.774,9 |
| 8 | 8 | 6,3 / 7,6 / 8,9 | 6,4 / 7,6 / 8,3 | 16,3 / 29,8 / 148,9 | 38,2 / 1.661,0 / 5.805,3 |
| 32 | 8 | 8,8 / 10,4 / 11,9 | 8,8 / 10,3 / 11,5 | 47,7 / 75,0 / 274,1 | 173,1 / 2.300,8 / 3.562,1 |

Um único mundo comporta 120 segmentos e até 115 juntas. Oito guardas usam 112 juntas. A nona aquisição encontra o limite de segmentos e segue o caminho comum do jogo. Todos os mundos liberaram os recursos verificados. O pico de 32 residentes ultrapassa o orçamento de 33,3 ms já na mediana sem desenho. O tempo de envio inclui esperas do navegador e não mede diretamente a GPU. Os dados de heap JS em [custo.json](custo.json) oscilam com a coleta de lixo e não medem a memória nativa total. A meta de 30 FPS na Intel Arc 140T continua sem homologação.
