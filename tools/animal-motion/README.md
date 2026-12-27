# Travessia · Locomoção animal

Para comparar a virada da #205, o defeito em `c00cf47` e a correção na mesma trajetória, abra [Giro A/B/C](GIRO.md).

Laboratório opcional, sem registro nos jogos ou no build compartilhado. A câmera permanece fixa. A raposa à esquerda usa o código integrado da [#205](https://github.com/pytsx/Travessia/pull/205). À direita, alterne entre a raposa leve e o cão de montanha. As duas apresentações recebem exatamente o mesmo movimento resolvido por uma cápsula Rapier. Compare primeiro raposa com raposa para isolar a mudança de algoritmo. O cão testa a mesma capacidade com novas proporções.

## Reprodução

Na raiz, use Node 24, `npm ci` e um checkout com o objeto Git `dd376d18f8d9a82cd722ce425d69034daa1534c9`. Em clone raso, busque esse commit antes de compilar. O laboratório extrai o módulo aprovado com `git show`. Se as dependências verificadas em `baseline.mjs` divergirem, a comparação para até revisão.

```sh
node tools/animal-motion/build.mjs
node tools/animal-motion/measure.mjs
node --import ./tools/test-physics.mjs --test tests/animal-*.test.mjs
```

Abra `dist/Travessia-Locomocao-Animal.html` localmente no Chrome com WebGL 2. O arquivo inclui código, dados, WASM e licenças. Em Percurso completo, observe o giro, a transferência de peso e a diferença no salto. Use 0,25×, Pausar e +1 quadro para inspecionar as patas. Os círculos marcam os contatos declarados. O painel mostra os apoios, a fase, o erro de IK por vista e a velocidade efetiva. Cancelar suspende a intenção e deixa a física assentar. Retomar continua o comando. Reiniciar ou trocar anatomia ou terreno volta ao início.

Para controle manual, escolha uma direção, velocidade, postura, peso lateral e olhar. O giro usa o controle de velocidade como intensidade angular. Ao alcançar a borda do trecho o movimento cessa mesmo com velocidade solicitada. As duas vistas usam as mesmas restrições de percurso. A referência só conhece o repertório de solo original.

## Captura nativa

```sh
node tools/animal-motion/build.mjs --proof
export CHROME_BIN=/caminho/para/chrome
node tools/animal-motion/proof.mjs
node tools/animal-motion/proof.mjs --film
ffmpeg -framerate 20 -i dist/animal-film/%04d.jpg -c:v libx264 -pix_fmt yuv420p -crf 16 dist/animal.mp4
```

O HTML de prova usa chamadas explícitas do mesmo relógio, câmera e cena. O ensaio grava 14 vistas de inspeção em `dist/animal-frames` e verifica cancelamento, retomada e salto. A opção de vídeo grava trechos em `dist/animal-film` com três ticks físicos por quadro e telemetria em `samples.json`. Use uma pasta de saída vazia. Para Chrome sem GPU, defina `TRAVESSIA_SOFTWARE_GL=1`. O vídeo mostra amostras reais, com cortes entre os trechos. A taxa de reprodução não mede o desempenho da GPU.

## Leitura dos resultados

Em `dist/animal-metrics.json`, confira a revisão e compare por terreno. Cada registro inclui os 1.600 ticks de [course.json](course.json). O perfil A é a referência submetida ao percurso estendido, inclusive movimentos que a #205 desconhece. A proteção da passada original usa separadamente a assinatura de 957 ticks em [animal-motion.test.mjs](../../tests/animal-motion.test.mjs).

| Campo | Interpretação |
|---|---|
| plants, minWidth | Reposições em apoio e menor separação projetada entre patas do mesmo eixo |
| minGap, maxGap | Menor folga dos vértices das patas e pior distância da parte inferior ao solo durante o apoio |
| slip, error | Maior deslocamento por tick do centro continuamente plantado e maior erro até o alvo IK |
| maxPawStep, maxJointStep | Maior deslocamento entre ticks de qualquer pata e qualquer articulação, incluindo balanço |
| flightTicks, peakY, runSuspension | Voo físico acima de 6 mm, altura sobre o solo e suspensão da corrida |
| cpu | Tempo em ms da pose e atualização do esqueleto em rampa, por ator e velocidade, com 1.000 ticks de aquecimento e 5.000 amostras. Exclui física, leitura da pele, painel e renderização |

As distâncias estão em metros. Os limites são executáveis em [animal-contacts.test.mjs](../../tests/animal-contacts.test.mjs). A contagem de desenhos agrega as duas vistas e inclui marcadores ativos. Repita as medições de tempo no hardware de destino.

Consulte [o contrato](CONTRACT.md) para integração, envelopes e a prova do compositor. Combine [rig leve](../creatures/fox.json) com [perfil leve](fox-motion.json) ou [rig de montanha](mountain-dog.json) com [perfil de montanha](dog-motion.json). [focus.json](focus.json) exemplifica a ação de olhar e transferência de peso. A corrida tem suspensão e defasagem entre membros. O ensaio cobre um salto curto e terreno contínuo. Galope específico de espécie, obstáculos altos, plataformas móveis e natação ficam fora da validação.
