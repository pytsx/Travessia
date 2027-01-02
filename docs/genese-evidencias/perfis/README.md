# Divina · Selva com perfis de carvalho

Controle na `main` `0f2ff608`. Ambos os HTMLs de teste usaram semente 234890, capítulo inicial, formação de 100.000 anos, tempo aberto, meio-dia e vento na mesma fase. Os 141 proprietários tiveram o mesmo hash de posição, altura, raio, rotação, variante e presença de folhas. 113 receberam uma referência de carvalho. Os outros ficaram fora da adaptação por reserva.

| Vista adicional | Controle | Perfis |
| --- | --- | --- |
| Vale | ![Vale na main](vale-main.jpg) | ![Vale com perfis](vale-perfis.jpg) |
| Encosta | ![Encosta na main](encosta-main.jpg) | ![Encosta com perfis](encosta-perfis.jpg) |

As capturas adicionais são do próprio jogo depois da medição. A câmera cronometrada fica em (0, 19, 32), voltada para (−19, 12, 8), com campo de visão de 59°. O [roteiro de reprodução](../../genese-perfis-naturais.md) gera os PNGs dessa câmera, os JPEGs e as séries de tempos em `output/playwright/oaks`.

## Forma e orçamento

A [prova de CPU](cpu.json) aplica o solver anterior e o candidato aos mesmos proprietários e às mesmas malhas. Para as 86 árvores com perfil e folhas, mede a extensão média da folhagem básica em 16 direções e divide o dobro pelo topo em relação ao pé. É uma aproximação da razão entre largura de copa e altura medida em campo. A referência estatística de cada árvore é a mesma nos dois lados. A distribuição usada para ajustar o modelo também define a faixa de comparação. Esta é uma verificação de coerência interna.

| Medida | Controle | Perfis |
| --- | ---: | ---: |
| Árvores dentro de p05 a p95 da espécie | 17/86 | 29/86 |
| Mediana da razão largura/altura | 1,0464 | 0,8730 |
| Erro absoluto médio para a mediana da espécie | 0,7883 | 0,5701 |
| Erro absoluto médio para o indivíduo de referência | 0,7597 | 0,5416 |
| Triângulos no máximo simultâneo de LOD0 incluindo setores | 947.757 | 947.757 |
| Mediana da preparação de copas, 11 pares após três aquecimentos | 11,57 ms | 10,68 ms |

Mudaram 78 das 86 copas avaliáveis. A largura excessiva diminuiu, mas 57 continuam fora da faixa. O limite de elevação e as dimensões dos troncos da campanha impedem reproduzir toda a distribuição. O ensaio de sensibilidade em `cpu.json` também substitui o indivíduo pela mediana da espécie (34,88% dentro da faixa) ou pela regressão sem resíduos (31,40%). A transferência da proporção explica a maior parte do efeito. Mantivemos os resíduos conjuntos para gerar indivíduos variados. A distribuição amostrada atingiu 33,72%.

A [auditoria de terreno](terreno.json) não detectou interseções da madeira dos galhos com o chão em três LODs, com três fases de rajada e em repouso. O [ensaio WebGL](webgl.json) comparou a avaliação CPU e o shader em 25.240 pontos da cena formada. Erro máximo local de 0,000002414. O armazenamento da pose permanece em 32.768 bytes para esse conjunto.

## Renderização e carregamento

Intel Core Ultra 9 285H, Intel Arc 140T via ANGLE D3D11, Chrome 159.0.8154.113. Qualidade média, 960 × 540 fixos, sem pós-processamento. São 12 aquecimentos e 60 quadros com leitura sincronizada de um pixel. A cadência mede atualização visual e desenho da cena fixa. Não inclui física ou combate. A carga mede o intervalo entre o início da campanha e a primeira cena pronta. Os custos de CPU acima medem somente amostragem no sítio já calculado, solução de copa e margem de câmera.

| [Ensaio A/B](ab.json) | Controle | Perfis |
| --- | ---: | ---: |
| Carga da campanha | 19,12 s | 19,82 s |
| FPS de renderização | 78,98 | 81,11 |
| Quadro médio / p95 | 12,66 / 20,30 ms | 12,33 / 18,80 ms |
| GPU média por consulta WebGL | 5,16 ms | 4,25 ms |
| Heap JS | 214,41 MiB | 214,40 MiB |
| Soma dos conjuntos residentes do Chrome | 1.824,16 MiB | 1.879,64 MiB |
| Memória de GPU compartilhada, processos do Chrome | 450,71 MiB | 598,75 MiB |
| Geometrias / texturas / chamadas médias | 103 / 64 / 93 | 103 / 64 / 93 |
| Triângulos enviados por quadro, média de todos os passes | 187.705,25 | 187.706,00 |

O acréscimo médio de 0,75 triângulo por quadro (0,0004%) decorre da seleção de instâncias e dos passes. As malhas e seus índices são os mesmos. As somas de memória do navegador podem contar páginas compartilhadas mais de uma vez e incluem alocações do driver. O HTML de teste cresceu 5.255 bytes.

Na [repetição em ordem inversa](ba.json), o candidato fez 86,56 FPS com p95 de 17,2 ms e o controle fez 86,87 FPS com p95 de 17,4 ms. Os hashes das imagens e dos proprietários de cada lado se repetiram. A memória compartilhada da GPU foi de 596,23 MiB no candidato e 598,09 MiB no controle. O excesso de 148,04 MiB da primeira rodada não se repetiu. As duas medições não sustentam uma conclusão de ganho de velocidade nem de aumento estável de memória.

Nos dois pares a preparação completa do candidato demorou mais, em 0,70 s e 0,97 s. O custo observado inclui criação da cena, preparação de ativos e espera pelo navegador. A mediana de CPU apenas das copas não explica esse intervalo. O benefício mensurável é a redução do erro de proporção das copas, preservando o orçamento de malha e a meta de renderização nos dois pares executados após a suíte. Para repetir o segundo par, defina `$env:REVERSE = '1'` e passe outro diretório de saída como terceiro argumento.

A [medição com carga concorrente](concorrente.json), antes da última simplificação do cálculo da envoltória, registrou 36,16 FPS com p95 de 48,4 ms no candidato. Essa execução falhou no limite de 33,53 ms. O [ensaio estrito da cena comum](referencia.json) passou nos três jogos em 640 × 360 durante 90 intervalos, com 60 FPS e p95 até 16,8 ms. Ele usa outra cena. Os resultados não garantem um piso de 30 FPS em todas as situações de jogo.
