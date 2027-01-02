# Ombro e braço · evidência do piloto

Referência de código em `0f2ff608`. No mesmo build, A usa a receita sem perfil
e B acrescenta `referenceProfile: "shoulder-v1"`. Nenhuma alteração nas
tolerâncias, no motor de física ou no controlador. Ver [escopo e fontes](README.md).

## Forma observada

![A e B em T e com cotovelo flexionado](shoulder-ab.jpg)

O recorte tem projeção, luz, pose, material e resolução iguais nas duas colunas.
Modelo masculino, 1,83 m, musculatura 0,56 e gordura −0,26. Em cima, compare
o relevo da clavícula, o topo do deltoide e a transição ao braço. Embaixo, o
cotovelo a 80° fica mais baixo pela redistribuição dos comprimentos.
A mudança de contorno é discreta. O desenho da axila ainda depende da pose e da
malha de origem. Não há validação independente de contorno tridimensional.

![Seleção do perfil no mapa do Divina](body-editor-shoulder.jpg)

## Comparação numérica

Na estatura média de cada grupo, sem alterações autorais e em T, os extremos
da pele medem a envergadura. O alvo de ANSUR II participa da equação, portanto
essa verificação mede o ajuste da malha. A segunda comparação usa a razão das
médias dos comprimentos direitos de Kudzia, método proposto, fora do ajuste.

| Grupo e medida | A | B | Referência |
| --- | ---: | ---: | ---: |
| Masculino, envergadura em m | 1,75451 | 1,81415 | 1,81415 |
| Feminino, envergadura em m | 1,62689 | 1,66029 | 1,66029 |
| Masculino, braço / antebraço | 1,03091 | 1,13151 | 1,09339 |
| Feminino, braço / antebraço | 1,03086 | 1,14340 | 1,16935 |

O erro absoluto da razão caiu de 0,0625 para 0,0381 e de 0,1385 para 0,0260.
O primeiro grupo passou do alvo. As definições dos segmentos e as populações
diferem. A comparação avalia a direção da mudança, sem atribuir dados dos
estudos a uma mesma pessoa ou generalizar para todas as estaturas.

## Capacidades e custos

| Prova | A | B |
| --- | ---: | ---: |
| Receitas válidas / poses verificadas | 2.000 / 16.000 | 2.000 / 16.000 |
| Receitas com algum ajuste de limite | 1.239 | 1.500 |
| Massa mínima / máxima em kg | 38,45 / 155,09 | 39,12 / 157,05 |
| Apoio, degrau de 25 cm e imersão integral, 1,48 / 1,83 / 2,12 m | 6/6 | 6/6 |
| Impactos com recuperação, contato de apoio e devolução do controle | 28/28 | 28/28 |
| Passos até recuperar, média / máximo, limite de 500 | 163,14 / 389 | 172,39 / 445 |
| Penetração máxima, limite de 60 mm | 30,62 mm | 39,40 mm |
| Pico de rotação, limite de 36 | 7,51 | 7,27 |
| Vértices / triângulos | 64.206 / 128.408 | 64.206 / 128.408 |
| Bytes de atributos, índices e alvos da malha | 49.310.184 | 49.310.184 |

O validador alternou os dois modelos nas sementes de 0 a 1.999 e amostrou
oito movimentos em cada corpo. Um ajuste significa projeção de parâmetro
ou correção durante a composição. Todos os corpos finais passaram pelos
limites e pelas verificações de pose. B precisou de correção em 75,0% das
receitas, contra 61,95% em A. No diagnóstico das primeiras 96 sementes,
os ajustes de razão do braço passaram de 23 para 41 e os de envergadura
de 12 para 28. Há espaço para melhorar a distribuição dos sorteios
antes de promover o perfil.

Para recuperação foram usados os dois modelos, os três corpos explícitos
e quatro sementes por modelo, com impulsos nas duas direções. Os controles
explícitos coincidem. Para uma mesma semente, B também exercita o sorteio
correlacionado. Os quatro impactos adicionais no personagem implícito somente
entram na suíte de regressão. B preservou o número de recuperações, mas exigiu
mais passos em média e atingiu maior penetração. Os resultados não justificam
mudar o padrão para todos os personagens.

No Chrome 159.0.8154.113 com Intel Arc 140T, 640 × 360, um corpo inteiro
e uma chamada de desenho. Cada processo alterna A/B, mede 20 composições
sem acerto de cache depois de quatro aquecimentos e 60 quadros de flexão
após dez aquecimentos. A leitura de um pixel sincroniza a GPU. FPS aqui
significa vazão do desenho isolado, sem mapa ou sincronização vertical.

| Rodada | Geração p50 em ms A / B | Quadro p50 em ms A / B | Quadro p95 em ms A / B | FPS A / B |
| --- | --- | --- | --- | --- |
| 1 | 30,7 / 31,3 | 2,8 / 2,9 | 3,8 / 4,6 | 334 / 319 |
| 2 | 29,3 / 31,4 | 2,8 / 2,8 | 4,1 / 3,6 | 331 / 350 |
| 3 | 34,8 / 30,3 | 2,9 / 3,1 | 4,2 / 4,8 | 330 / 222 |

A mediana das três medianas de criação foi de 30,7 para 31,3 ms. Houve
concorrência com outras tarefas locais. A dispersão, principalmente na terceira
rodada, impede afirmar equivalência de FPS. O perfil ocupa 1.959 bytes,
932 com gzip e cerca de 3,3 kB no heap do Node, estimados por 4.096 cópias
após GC. A aplicação compartilha uma cópia. A economia de um binário não
justificou outro carregador. Os bytes dos atributos não medem a VRAM total.

## Como repetir

Execute na raiz. Para os testes de navegador, defina CHROME_BIN para o Chrome
local. O teste de boca exige a voz procedural normal. A fixture silenciosa não
produz os marcadores de sincronização e expirou duas vezes no mesmo ponto.

```powershell
npm run anatomy:verify
npm test
node tools/validate-body-factory.mjs 2000
node tools/validate-body-factory.mjs 2000 shoulder-v1
node --expose-gc tools/anatomy/compare.mjs
npm run build
node tools/articulated-document-browser.mjs
node tools/build.mjs --test --trials divina-comedia
node games/divina-comedia/tests/body-editor-browser.mjs
$env:ANATOMY_PILOT='1'
node games/divina-comedia/tests/body-editor-browser.mjs
```

O comparador salva JPEG e JSON em `.cache/anatomy` ou no diretório passado
como primeiro argumento. O build e os testes do jogo leem somente os produtos
versionados. A suíte geral passou com 3.076 testes na execução durante o
desenvolvimento. As verificações finais específicas passaram separadamente,
com 74 provas físicas e 34 de compilação, composição e Studio. Há sobreposição
entre as execuções.

| Interseção | Evidência local | Escopo |
| --- | --- | --- |
| FI × CO | Impacto, recuperação, torques, massas e raios derivados em ambos os lados | A e B |
| FI × GE | Travessia com apoio e degrau usando o controlador da engine | A e B |
| FI × AG | Volume deslocado de todos os segmentos em imersão | A e B. Entrada e saída da água não foram homologadas para o piloto. |
| FI × JO | Divina no Chrome com edição, voz, cancelamento, roupa, persistência e retomada | A e B. Coleta real do Veredas coberta na suíte geral com o padrão. |
| CO × ST | Exportação e releitura dos dois NPCs calibrados preservando massa e raio. Documento de corpo no Chrome | B na serialização, padrão no ensaio interativo. Não há seletor novo no Studio. |

A prova de 24 combinações de massa, altura, musculatura, proporção e formato
também confronta o ajuste de roupa com os vértices da pele em repouso.
O teste da relação entre sorteios usa 2.048 sementes por modelo.
