# Matéria em contexto

A revisão parte de `ecd0f4064b9cbd14284194bbb58c4f8fca5b16a1`. Projetos antigos, receitas, IDs físicos, arquivos de mapas, colisões e saves preservam os seus formatos. A apresentação é optativa até a revisão visual e a medição em GPU física.

## No Studio

1. Abra **Mundo → Ambiente e iluminação**, escolha **Exterior natural** e marque **Materiais reagem ao ambiente**.
2. Aplique Carvalho em placas, Folhelho fraturado ou Terra com cascalho do catálogo a um objeto. Selecione **Chuva** para examinar a diferença entre uma superfície mineral e fibras. O relógio da simulação controla a secagem. Abrir uma cena com outro clima inicia uma nova simulação.
3. Salve, reabra e publique. O único campo adicional do documento é o booleano opcional `environment.materialResponse`. A prévia e o HTML publicado usam o mesmo código.

Só objetos com uma receita estrutural v2 recebem essa resposta. Um revestimento explícito continua sendo uma decisão autoral. O sinal de colonização automática só é gerado sobre um substrato sem revestimento quando o mundo fornece um habitat. O Studio da base fornece o clima de cena. As ramificações de Ambiente e Gênese fornecem os campos locais. Uma cena sem histórico de erosão não mostra abrasão histórica.

## Autoridades e unidades

A nova entrada pública é `@travessia/engine/material-relations`. `materialSiteAt(field,x,z,state)` consulta coordenadas da região em metros. `materialAffinity(recipe)` usa a receita normalizada. Os coeficientes são uma aproximação de aparência, sem pretensão de medir absorção em laboratório.

| Entrada | Origem | Efeito óptico |
| --- | --- | --- |
| Umidade, chuva | Índices do hospedeiro entre 0 e 1 | A água retida reduz a reflexão difusa. A película livre reduz a rugosidade, mais intensamente onde a absorção é baixa. |
| Exposição, desgaste | Desgaste acumulado de Gênese em metros e exposição atual | O índice satura em 16 cm de perda acumulada. O polimento afeta preferencialmente as saliências. |
| Sedimento | Índice de Ambiente ou metros da Gênese, saturação em 12 cm | As partículas ocupam primeiro as cavidades. A altura aparente, a normal e a rugosidade mudam juntas. |
| Musgo | Ocupação atual de Ambiente, histórico da Gênese ou oportunidade climatológica | A aderência depende da porosidade, fissilidade e abrigo, com redução por soterramento e abrasão. A chuva instantânea não cria colônias. |

Um índice vivo igual a zero prevalece sobre o histórico. O adaptador não acumula anos, não escreve no mundo nem injeta valores na simulação. A história acumulada e o índice diário de sedimentos são alternativas, nunca parcelas de uma soma. Em objetos o ponto amostrado é a raiz em XZ, refinada por texel de altura e oclusão. Em terrenos o campo é espacial por fragmento e a cavidade vem do alfa de visibilidade já empacotado. O terreno regional em RG fornece umidade e oportunidade, e a variante RGBA de Ambiente fornece também cobertura e sedimento. Não existe altura ORM adicional no terreno empacotado.

## Recursos e limites

- O pool mantém os mapas imutáveis. A instância tem um clone leve com os seus próprios uniformes. O mapa de sinal das folhas é assíncrono, cancelável e compartilhado por material de origem. Para 256² ocupa 349.524 bytes de mipmaps RGBA8 e 262.144 bytes brutos em CPU. Uma segunda referência ao ORM cede sua unidade ao sinal. A oclusão lê o canal R da amostra existente.
- O Studio mantém a base de 256². Uma única receita visível pode receber 512² perto da câmera, com entrada em 3,5 m, saída em 5,5 m, margem de 0,5 m e consulta a cada 250 ms. A seleção usa a esfera envolvente. A reserva adicional máxima para os três mapas é 4.194.300 bytes, com cache de bytes de até 4 MiB. A troca mantém o sinal biológico e os uniformes do local.
- Os terrenos consultam o atlas de musgo existente só nos materiais presentes e com oportunidade positiva. As derivadas de UV são avaliadas antes da divergência. A contribuição milimétrica da camada na normal é integral até um pixel cobrir sua espessura e chega a zero quando o pixel cobre três espessuras. Pigmento, rugosidade e normal do substrato permanecem. Sem novo passe, sampler ou atributo de terreno.
- A Selva conserva exposição, enxertos, habitat da árvore e a microtextura próxima. A água do tronco é a retenção do receptor da cena. Não há uma história de chuva por árvore. As rochas instanciadas de outros sistemas exigem um vínculo próprio se o hospedeiro não fornecer a posição individual ao material.
- As camadas são ópticas. A geometria jogável, a silhueta, a fricção e o inventário físico continuam sob responsabilidade do mundo.

## Reproduzir

Use Node 24 e Chromium com WebGL 2. Defina `CHROME_BIN` para o navegador local. Gere os três HTML da referência em um worktree da base, usando as mesmas dependências e comandos de build. Copie `dist/test-index.html`, `dist/test-veredas.html` e `dist/studio.html` para `temp/base/` no worktree do candidato.

```sh
npm ci
npm test
npm run build
node tools/build.mjs --test divina-comedia veredas
node tools/material-relations-cost.mjs
node tools/material-native.mjs selva A temp/base/test-index.html temp/selva 8 --relations
node tools/material-native.mjs selva B dist/test-index.html temp/selva 8 --relations
node tools/material-native.mjs selva AB /dev/null temp/selva 8 --compare --relations
node tools/material-native.mjs veredas AB temp/base/test-veredas.html temp/veredas 28 dist/test-veredas.html --relations
node --import ./tools/test-physics.mjs tools/material-native.mjs veredas AB temp/base/test-veredas.html temp/umido 8 dist/test-veredas.html --relations --wet
node --import ./tools/test-physics.mjs tools/material-studio-native.mjs temp/base/studio.html dist/studio.html temp/studio
```

Para uma sequência intercalada da Selva, também é possível executar `node tools/material-native.mjs selva AB temp/base/test-index.html temp/selva 8 dist/test-index.html --relations`. A câmera de inspeção aguarda dez atualizações de duração zero antes de cronometrar. Há até 81 setores de cobertura vegetal e o carregador entrega dez por atualização. Isso remove o efeito da fila inicial de vegetação sobre a contagem de triângulos. O custo medido é o desenho com os setores assentados. O observador recusa um par divergente.

Na Divina oficial, a Selva abre com a combinação aprovada `?matter=2&relations=1` por padrão. Para comparar com o visual anterior, use `?matter=1`; `?relations=0` desativa apenas as relações, e o link anterior `?matter=2` continua a selecionar a matéria estrutural sem relações. Os outros jogos, documentos autorais e prévias de pesquisa mantêm suas opções anteriores. Nos jogos, compare a mesma fábrica com `?matter=2` e `?matter=2&relations=1`. Em Veredas, use também `&climatology=regional-v1&seed=4172`. No modo de referência da Selva aplica-se a mesma chuva anterior de seis segundos, seguida da inspeção a céu limpo. O cenário úmido de Veredas abre um save assentado em (365, 5) após 1.800 passos. Nenhum teste substitui a geometria, o material ou o estado do solo por uma imagem.

Para conferir o jogador publicado, use os HTML A e B da mesma cena no mesmo diretório, com três objetos estruturais de IDs 1–3 e um início próximo da pedra central. Execute `node tools/material-runtime-native.mjs DIRETORIO A B`. O observador espera o mapa de 512² em B e, quando há Ambiente, os atlas de colônia. A e B devem ter a mesma câmera, os mesmos triângulos e os mesmos desenhos. Uma terceira cena D com período seco pode ser inspecionada sem confundir a sua história com o par controlado.

A medição cronometra o desenho e uma leitura sincronizada de um pixel. O tempo inclui filas e espera do driver. A captura PNG fica fora do intervalo. O ensaio do Studio isola o desenho da cena no renderer do editor, sem contabilizar os painéis HTML. Médias de uma GPU virtual não substituem medições em hardware nativo. O limite de samplers de fragmento se aplica ao estágio de fragmento, e a contagem combinada inclui também texturas de vértice.

## Resultado da rodada de referência

O build de produção gerou Divina, Titanic, Veredas e Studio. O build de teste gerou os dois jogos usados para observação. A suíte completa passou nos 1.962 testes, incluindo oito testes de relações e residência. O editor salvou, reabriu, publicou e abriu o jogo sem rede. A prova com o Ambiente do head `63b9a83` da PR 500 e a prova com o pacote externo da Gênese usam cópias de integração separadas. Esta branch não incorpora as implementações desses ambientes.

| Desenho sincronizado | Pares | p50 em ms A → B | p95 em ms A → B | p99 em ms A → B | Mediana de chamadas | Mediana de triângulos | Texturas |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Divina, Selva | 8 | 2.430 → 3.240 | 4.512 → 5.007 | 4.512 → 5.007 | 138 | 401.722 | 65 |
| Veredas, início | 28 | 1.571 → 1.534 | 2.334 → 2.307 | 2.772 → 2.393 | 179 | 96.700 | 14 |
| Veredas, solo úmido | 8 | 1.799 → 1.494 | 2.210 → 2.315 | 2.210 → 2.315 | 191 | 95.772 | 14 |
| Studio, editor | 16 | 659 → 577 | 2.259 → 2.261 | 2.259 → 2.261 | 4 | 14.545 | 14 |

Cada par teve o mesmo enquadramento, dimensões, chamadas e triângulos. Na Selva houve 15 posições de atributos, até 12 samplers de fragmento e 17 combinados nas duas versões. Em Veredas foram 7 posições e 10 samplers. A leitura de samplers por estágio cruza os uniformes ativos do programa vinculado com o código do estágio. Na trajetória de 35 cm a 1,03 m o detalhe de casca mantém a mesma árvore e as mesmas distâncias de seleção. A umidade medida em Veredas no passo 1.800 foi 0,655. O editor compara 256² com 256² e o jogador publicado também exercita a promoção em primeiro plano.

Os percentis usam o posto mais próximo. Em trajetórias curtas, p95 e p99 podem representar um único quadro. Os tempos em Chromium com SwiftShader sob carga compartilhada variaram entre repetições. A piora na Selva requer investigação em GPU física antes de qualquer mudança de padrão. A publicação fixa o tamanho do buffer apenas no observador de custo. O jogo mantém sua resolução adaptativa.

Num ensaio de encosta gerada pela Gênese com semente 142, a leitura de 2.401 locais encontrou desgaste positivo em 2.201. A posição autoral protegida preservou o zero. O checkpoint de Ambiente foi idêntico antes e depois da consulta. Nos ensaios de esferas os pontos são protegidos e o desgaste local é zero. A mudança visível ali vem da água, da ocupação biológica, do sedimento informado e da promoção do substrato próximo.
