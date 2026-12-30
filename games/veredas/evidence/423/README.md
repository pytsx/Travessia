# Veredas · revisão da #423

Esta execução usa a seed 4172, o Rapier do jogo e o suporte caminhável da #422. O Dual Contouring continua experimental. O padrão da API da Travessia é Marching Tetrahedra. No Veredas, abra o mesmo HTML com `?mesher=tetra` para trocar de extrator mantendo o save.

## Casa na campanha

A personagem construiu uma casa de 16 peças, atravessou o rio, voltou, reabriu a partida e colheu quatro unidades de trigo. A câmera em terceira pessoa acompanhou a entrada, a saída e a volta por trás da casa. O [registro por peça](interior.json) contém as posições da câmera e da personagem, além da visibilidade das árvores.

| Fachada livre | Dentro | Ao lado |
| --- | --- | --- |
| ![Todas as peças visíveis](fachada.jpg) | ![Quatro telhados e duas partes da fachada ocultos](dentro.jpg) | ![A casa inteira ao lado da personagem](lado.jpg) |

| Atrás da casa | Linha de visão livre outra vez |
| --- | --- |
| ![A construção inteira oculta, com vegetação visível](atras.jpg) | ![As 16 peças reaparecem](desobstruida.jpg) |

A API `architectureCutaway()` acompanha somente instâncias registradas por `buildArchitecture`. A planta agrupa partes conectadas. Dentro, o teste usa o pavimento, a posição da personagem e os planos das paredes. Fora, verifica os triângulos entre câmera e personagem, respeitando vãos. A ocultação termina ao entrar na planta. As colisões permanecem ativas. Degraus de entrada são peças físicas do catálogo. A câmera tenta órbitas mais altas para manter 1,65 m de distância do pivô a 1,56 m do chão. Um espaço fechado que não comporte nenhuma dessas órbitas ainda limita a distância.

## Vala e rampa

A amostragem anterior afunilava valas estreitas. Rejeitar o apoio em uma parede ainda deixava a cápsula prensada. A rampa removia uma, duas e três células, mas a reconstrução independente de cada coluna deixava faces íngremes entre elas.

Para cortes contíguos expostos, `excavationGrades` deriva o perfil a partir dos deltas. O fundo fica entre a amostra preservada e a primeira removida. O perfil limita a posição do vértice dual de componente único e orienta os pontos médios tetraédricos. As duas superfícies usam a mesma custódia. Cada uma entrega seus próprios vértices e índices tanto ao Rapier como ao desenho. Unir ou separar cortes também invalida o halo da coluna vizinha. Aberturas isoladas, cavidades e componentes duais separados conservam o tratamento original.

Nos [48 percursos nativos](traversal.json) variam o extrator, as quatro direções cardeais, a largura de uma ou três células e os três perfis de profundidade. O teste abre a vala sob a cápsula, tenta saltar em queda, espera 180 passos, sobe andando, sai, volta e verifica o repouso. Confere cada apoio recebido, os triângulos por raycast independente e a reabertura dos lotes pelo outro extrator.

- Na vala plana de três células, a maior diferença absoluta entre o pé e a malha foi 0,101 mm arredondada para cima. O fundo da vala central ficou a 2,925 m.
- A maior razão de subida no eixo amostrado foi 0,983 m por metro. Em rampa, o contato tangente da cápsula ocorre à frente do eixo. Por isso o teste exige contato caminhável também nesse caso e usa o erro vertical do eixo como limite de repouso somente no fundo plano.
- A cobertura se restringe aos perfis ensaiados. Declives maiores, larguras insuficientes, combinações arbitrárias de cortes e outras seeds exigem validação própria. Nenhum ajuste no limite de degrau ou no controlador corporal faz parte da correção.

## Confirmação, contato e recuperação

| Cubo apresentado | Após escavar | Após reabrir |
| --- | --- | --- |
| ![Célula global 4,4,7](antes.jpg) | ![Escavação física](depois.jpg) | ![Casa e terreno preservados](reaberto.jpg) |

- O [percurso no navegador](route.json) registrou 3,429485 m antes da retirada e 2,615466 m depois, na volta e ao reabrir. A janela de teste clicou antes do primeiro desenho e entre a troca de seleção e o quadro seguinte. Nenhum clique alterou a matéria. A confirmação válida depende de todos os cubos desenhados na câmera, da operação, da ferramenta, do lote, dos tickets, da revisão e das páginas residentes.
- [Contato e fronteira](../../tests/contact.test.mjs) verificam os endereços globais `[4,4,8]` e `[4,4,7]` nas regiões `[0,1]` e `[0,0]`. A devolução pela face lateral zera os deltas. Evicção, mudança de revisão, troca de ticket, recusa, trajetória que erra e contato divergente impedem a ação.
- O host aceita `authorizeTool(intent, { trajectory, trace })` e confere o retorno síncrono `{ intent, trajectory, contact }` contra o mundo físico. Sem o controlador compartilhado, a campanha verifica o trecho terminal da ferramenta. A integração da animação completa da ferramenta continua pendente.
- [Troca de regiões](../../tests/stream-recovery.test.mjs) injeta falhas antes e depois de cada uma das três adições e remoções e da sincronização. Compara objetos visuais, snapshot, revisão, contagem e identificador nativo por contato. A nova tentativa volta a nove regiões físicas com um único lote. Uma falha permanente na recuperação bloqueia o avanço e a gravação.
- [Páginas persistentes](../../../../tests/voxel-pages.test.mjs) exigem um `generatorKey` versionado, como `veredas-river-v1`. Cabe ao autor incrementar a versão quando mudar o comportamento capturado pelo gerador. O ensaio usa funções com texto idêntico que produzem 675 kg de areia e 653,90625 kg de terra. O save não abre com a chave ausente ou divergente.
- O [ensaio climático](climate.json) registrou 10,40% de crescimento sem rega e 92,05% com rega aos dez segundos, sem chuva. O abastecimento conserva a coordenada original da consulta vertical ao conferir a margem com ondas.

## Medição local

Chrome offline, Windows, Intel Arc 140T, ANGLE D3D11, 1.100 × 700, com fotos e sem gravação contínua. O relatório cobre a jornada até o save, antes da reabertura e das fotos de visibilidade. [Execução anterior](prior.json) com 55,15 FPS e [execução atual](journey.json) com 56,79 FPS em 1.629 quadros. São execuções individuais com duração e entradas diferentes. A diferença não estabelece um ganho de desempenho.

| Indicador | p50 | p95 | p99 |
| --- | ---: | ---: | ---: |
| FPS instantâneo | 59,88 | 60,24 | 60,61 |
| Quadro em ms | 16,70 | 16,80 | 33,30 |
| CPU em ms | 5,40 | 10,00 | 20,00 |
| GPU em ms | 2,08 | 7,15 | 15,51 |
| Chamadas de desenho | 308 | 350 | 359 |
| Triângulos | 141.848 | 144.864 | 145.628 |
| Malha de região em ms, 91 amostras | 3,60 | 6,80 | 9,10 |
| Remalha por edição local em ms, 10 amostras | 3,00 | 6,80 | 6,80 |

O pico foi de 25 páginas visuais, nove físicas e 12 fontes. A leitura do heap JS foi 64.460.845 bytes. A soma dos conjuntos de trabalho dos processos do Chrome foi 884.465.664 bytes, incluindo o navegador e possíveis páginas compartilhadas. O save mediu 2.936 bytes.

## Reprodução

Na raiz, use Node 24 e Chrome. O teste de navegador controla o HTML offline por teclado e ponteiro. O modo de teste expõe observação e projeção. A compilação pública exclui esse acesso.

```powershell
npm ci
npm run test:veredas
npm test
npm run build
$env:VEREDAS_PROOF = 'temp/veredas'
npm run e2e:veredas
```

Quando necessário, configure `CHROME_BIN` com o caminho do Chrome. Nesta máquina Windows, o ambiente impediu a criação dos links de workspace do npm. Foram usadas as dependências locais do mesmo lockfile, com resolução temporária para a cópia única de `engine` no Node e no empacotador. Os arquivos auxiliares ficaram fora da PR. O CI usa a instalação padrão.
