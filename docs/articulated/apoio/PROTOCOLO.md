# Escolha de apoio após perturbação em marcha

Partida em 52eb0da (#443). Controle físico recuperado por arquivo da #420, 862d8208b5d16a4343fe79fa2d88e4a0d6e7d633. Não juntar as duas branches. A correção mantém uma só cadeia de motores. A opção do documento fica desligada por omissão. A política A é a da #396 sob os mesmos motores e perfil, não o jogo legado sem corpo.

## Hipóteses e separação prévia

- Se a reação no último passo bastar, B (mover a sola com menor componente vertical de reação normal) deve superar as escolhas fixas D (esquerda), E (direita) e C (maior reação). A telemetria antiga chamava essa componente de normal. O código acumula Jn vezes normal.y antes de dividir por Δt. O atrito tangencial não foi medido.
- Se a orientação dos eixos na aquisição e a posição do centro em relação aos pés importam, escolher pela transferência alcançável e pela captura prevista deve melhorar o resultado em pares espelhados. Se o ganho só ocorrer numa orientação, a explicação por carga isolada não está demonstrada.
- O sinal longitudinal do ponto de captura não garante apoio transversal. Tratar velocidade e momento como preditores e verificar depois se a física sustentou a mudança. Manter a janela de 8 s, contato e balanço originais.

A calibração são as 24 variações da ponte do estudo anterior. A validação congelada em `tools/body-campaign/conditions.mjs` contém 16 pares novos. O espelho troca cadeias, conjuga as rotações pela reflexão X e reflete impulso, velocidade, obstáculos e função de relevo. A triangulação do heightfield e a ordem numérica do solver podem quebrar simetria exata. Os desvios de fase usam amostras de referência 2 a 5 da mesma tomada, sem novas poses impostas após a perda de apoio. Os quatro planos de controle passam pelo chão original e alinham a orientação inicial à sua normal, só antes da aquisição. Não são visitas adicionais à campanha.

Avaliar todas as condições sem ajustar os critérios depois de abrir o reservado. Desfecho primário nativo é estabilidade física até o fim da primeira tentativa. Comparar cada par, inclusive empates e falhas. Exigir também que o ganho não venha com maior assistência ou piora da colisão. A repetição tem uma só semente independente e várias perturbações correlacionadas. Não inferir um intervalo populacional de 120 observações. Na campanha exigir adoção única, zero KCC concorrente, deslocamento >1 m e 120 passos em patrulha na retirada. Morte e água ficam em separado.

## Disposição das pesquisas

| Origem | Aproveitamento | Limite |
|---|---|---|
| #347 fe140a2 | Hipótese de escolha do apoio por captura | Os 12/16 sem queda incluem passo KCC/IK. Não contam como passo nativo |
| #352 043729c | Controle negativo, separar atuação e assistência | 0/2 recuperações reais sem assistência. Sem TSID ou Python embarcados |
| #353 a53d758 | Antecipação do braço limitada pelo tempo ao contato | Freio atrasava contato, ganho zero não prova junta livre |
| #358 248e5cd | Observação de face finita e carga | Caixa alternativa perdeu retorno. Preservar geometria |
| #396 4fdf92b | Revalidação do apoio e tônus cervical | Comparar tanto pico quanto soma dos impulsos na cabeça |
| #420 862d820 | Replanejamento bilateral, leitura nativa e testes | 18/24 contra 19/24 no lado fixo. Não atribuir o ganho à menor carga |

## Reprodução

Node 24.16, Rapier 0.19.3, `npm ci` na raiz. Executar `node tools/body-campaign/batch.mjs reference ABCDE` e `node tools/body-load-audit.mjs dist/audit --support --reach`. Os controles negativos executam em processos separados e alteram em memória só a expressão que escolhe o lado. Nenhuma política fixa faz parte da API. O replay verifica impacto único, ausência de impulso linear auxiliar, descarte e critérios físicos. O erro de âncora está em mm, demanda em N·m, velocidade tangencial ponderada do colisor em m/s e soma de módulos de assistência em N·m·s na janela comum. `peakSelf` observa apenas máximos em que o contato dominante é próprio, não a soma das interpenetrações.
