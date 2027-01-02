# Fábrica de corpos · controle de regressões do PR 574

Referência local `f2ddfea3` da main. Candidata original `e7b249e3`. As notas abaixo pertencem ao [Mapa de sistemas e Interseções](https://docs.google.com/spreadsheets/d/1PVmf_XCV0IfhYPKIVe18U_9oQfwX0mLrun5NGRD8-2E/edit). A validação local cobre um subconjunto das capacidades. Não autoriza recalcular as notas ou integrar a candidata.

## Estado atual · geração procedural para todos os humanos

No editor da Divina, antes de entrar ou durante a pausa, abra **Camadas**. As vistas usam a mesma receita no mapa. A seleção de camada é temporária. Voltar a Personagem restaura o figurino com as edições feitas.

| Vista no Chrome | O que observar |
|---|---|
| [Personagem](camadas/layer-final.jpg) | Composição final |
| [Esqueleto](camadas/layer-skeleton.jpg) | Articulações e proporções |
| [Músculos](camadas/layer-muscle.jpg) | Influência muscular na superfície |
| [Feixes](camadas/layer-flexors.jpg) | Volumes regionais sob a pele, controle de flexão de 0° a 120° |
| [Expressões](camadas/layer-smile.jpg) | Nove controles faciais de prévia, inclusive boca e pálpebras |
| [Gordura](camadas/layer-soft.jpg) | Distribuição do tecido adiposo |
| [Pele](camadas/layer-skin.jpg) | Silhueta com roupa esportiva no lugar do figurino |
| [Cabelo](camadas/layer-hair.jpg) | Cabelo sobre a cabeça |
| [Física](camadas/layer-physics.jpg) | Colisores derivados das medidas. Alterar a anatomia recalcula os descritores |
| [Roupa](camadas/layer-clothes.jpg) | Peças e cores no corpo final |

Músculos e gordura são mapas de influência sobre uma superfície contínua. As cores indicam onde os parâmetros atuam. Os ossos e colisores seguem a anatomia e não têm edição livre independente.

A carga comum gera as duas variantes, mede a superfície densa e simplifica a malha para o jogo. Documentos com campos corporais anteriores passam pelo compositor. Permanecem os canais de animação e suas transformações de referência. Foram removidas as duas malhas comprimidas, a textura de rosto e o importador dessas malhas.

### Ampliação regional e recuperação do NPC

Em **Camadas → Feixes**, observe os volumes por baixo da pele. **Músculos** mostra onde os campos de relevo atuam. Em **Expressões** use os controles de prévia para combinar os movimentos. Eles não são gravados como características permanentes na receita.

O rig alimenta quatro flexores com inserções duplas e mais 14 canais de deformação regionais. Seis pares seguem os dois lados do corpo e dois canais seguem a coluna e o pescoço. Os campos cobrem cintura escapular, deltoides, peitorais, dorsais, flexores e extensores dos braços e antebraços, mãos, glúteos, adutores, coxas, panturrilhas, canelas, pés, abdômen, oblíquos, extensores do tronco, trapézio e pescoço. Cada região usa a amplitude da rotação local em relação à pose de referência. A visualização das fibras usa os pesos de pele junto às inserções e uma aproximação da mudança de espessura. Os grupos são aproximações funcionais, sem resolver a força de cada músculo ou as trajetórias internas de todos os tendões.

O rosto recebe campos para sorriso, franzimento, elevação das sobrancelhas, fechamento dos olhos, bochechas, compressão, arredondamento e estiramento dos lábios e movimento do masseter junto à mandíbula. A fala usa o canal original de mandíbula. A abertura da boca ainda desloca a superfície fechada, sem cavidade oral. O teste verifica que o resto do corpo não recebe esses deslocamentos.

#### Homologação local dos impactos oblíquos

Referência da engine em `f2ddfea3` (main), revisão anterior em `46834dd1` e correção em `187b7153`. As medições usam o NPC padrão de cada revisão, em repouso, com entrada de força 120 no tick 40 a 60 Hz. A referência foi executada em uma árvore isolada com as próprias dependências. As receitas procedurais e os corpos da main têm geometrias diferentes. A comparação mede o resultado funcional do conjunto, sem atribuir toda a diferença ao amortecimento.

| Terreno | main | Anterior | Corrigido | Ticks na main | Ticks após correção |
|---|---:|---:|---:|---|---|
| Plano | 5/6 | 6/6 | 6/6 | 180, 264, 251, 228, —, 177 | 225, 254, 222, 219, 301, 202 |
| Encosta | 5/6 | 3/6 | 6/6 | 204, 272, 255, 239, —, 222 | 320, 270, 200, 241, 418, 420 |
| Degraus | 4/6 | 4/6 | 6/6 | —, 259, 252, 228, —, 184 | 373, 256, 222, 219, 404, 184 |

A ordem dos ângulos é 25°, 75°, 135°, 165°, −125° e −60°. Os ticks contam da primeira amostra em recuperação até a devolução ao KCC. Um traço indica ausência de devolução. O teste agora exige as 18 devoluções em até 480 ticks, seguidas de mais 30 ticks com exatamente uma devolução, o KCC no comando e nenhum corpo articulado alugado. Em alguns casos o tempo aumentou, sobretudo na encosta. Estes 18 cenários orientaram a calibração.

- FI × CO e FI × GE · A calibração de queda oblíqua ajusta a abertura do ombro e o amortecimento conforme a base. Se o tronco volta a apoiar depois de uma tentativa completa de replantar os pés, a postura é medida novamente dentro do mesmo prazo. Na escada, revalidamos a trajetória até a última base durante a descarga dos pés. O KCC pode consultar o mesmo percurso em trechos menores, exigindo apoio em cada trecho e o mesmo erro final máximo de 12 mm. No caso de 25°, o erro caiu de 26,47 para 7,87 mm.
- FI × AG e CO × ST · A calibração é serializada em `obliqueRecovery`. Aplicá-la implicitamente a uma gravação antiga mudou a flutuação final. O perfil sem esse campo preserva os parâmetros da captura de 991 ticks. A bateria física fechou em 143/143 e a bateria adicional de contato, adoção e criaturas em 36/36, com sobreposição.
- FI × JO · No Chrome com a onça da Divina, sete dos 360 quadros ultrapassavam o limite de 15 mm. A busca de postura considera também dois apoios. Aplicar um único eixo de afastamento a toda pata livre deixou 9,99 mm de interpenetração na prova de braços longos. A comparação prévia dos dois eixos com o mesmo limite angular reduziu o resíduo dessa prova para 0,033 mm, abaixo do limite de 1 mm. Na primeira reprodução corrigida do Chrome, os máximos ficaram em 14,10 mm na encosta, 1,65 mm na margem e 0,013 mm na clareira. O maior erro de pele foi 1,91 mm, sob o limite de 3 mm. Os dois modos de `tools/articulated-browser.mjs` passaram.
- O teste de créditos preserva as atribuições da main. A presença de um nome nos créditos não identifica os arquivos embutidos. O build passa a recusar diretamente as duas malhas e a textura antiga pelo inventário de entradas do empacotador.

A jornada da Divina entrou em diálogo em vez de lançar o segundo feitiço quando havia um guia e inimigos próximos. O clique agora preserva o combate na presença de um oponente visível no alcance de conversa, e E mantém a conversa disponível. A seleção do guia volta ao clique quando o confronto termina. A prova específica também verifica a prioridade original de E nos oito capítulos.

Para Brasa em primeira pessoa, o contato da palma é medido com raios distintos na região metacarpal e nos dedos. A correção do braço pode repetir a consulta até cinco vezes, preservando a orientação dos dedos e o teto de recuo original. A amostragem anterior saltava quatro ticks entre medições e podia perder uma penetração no meio da carga. O teste em `games/divina-comedia/tests/brasa-arm-contact-browser.mjs` agora inspeciona os 50 ticks. Em quatro repetições no Chrome, a menor folga radial observada foi 0,56 mm. As quatro preservaram os dois lançamentos, a esfera e a luz, sem penetração detectada na árvore nem na alvenaria.

#### RE × CO · custo dos músculos em multidões

Execute `node tools/body-muscle-crowd.mjs` com `CHROME_BIN` apontando para o Chrome. Medianas de três execuções isoladas em Intel Arc 140T, ANGLE D3D11, 640 × 480, com 12 quadros de aquecimento e 100 amostras por configuração em ordem alternada. Cada quadro inclui atualização das poses, desenho e leitura de um pixel para aguardar a GPU.

| Corpos | Mediana sem → com | P95 sem → com |
|---|---|---|
| 1 | 1,3 → 1,3 ms | 1,6 → 1,7 ms |
| 8 | 2,0 → 2,2 ms | 2,5 → 2,7 ms |
| 32 | 3,5 → 3,9 ms | 4,3 → 5,1 ms |

Os 18 canais do corpo compacto usam 2.919.024 bytes de atributos de posição e normal para 6.757 vértices, compartilhados entre instâncias da mesma geometria. Esse número mede o conteúdo dos atributos, sem contar a alocação de texturas da GPU. Cada personagem tem seu próprio esqueleto e coeficientes. O ensaio isola a pele corporal, sem rosto detalhado, roupas, IA, sombras ou cenário. Receitas diferentes podem exigir geometrias separadas. Os resultados não estabelecem um orçamento para o jogo completo.

#### Histórico da primeira comparação física

A recuperação de costas, o impacto em marcha em uma encosta e a recuperação em degraus falhavam com o amortecimento de rotação do tronco anterior. Na bateria dedicada, a referência inicial passou em 13 de 16. O perfil ajustado passou nos três casos com os mesmos comandos, limite de torque, apoios exigidos, orçamento de oito segundos e validação de devolução ao controlador cinemático.

A calibração foi feita nos próprios cenários. Ela usa 0,455 na base paralela e 0,465 na escalonada. Ao aplicar os novos valores globalmente, a bateria física passou em 137 de 142. Regrediram a aquisição molhada gravada, dois casos de entrega aquática, a câmara de margem e um impacto seco gravado. A calibração agora faz parte do documento gerado em `recovery.trunkDamping`. O controlador usa 0,35 quando o campo não existe para reproduzir documentos anteriores com seus parâmetros originais. O mesmo teste passou em 142 de 142. Nenhum limite foi relaxado. A compatibilidade das capturas antigas não comprova a aquisição aquática de toda anatomia nova.

| Interseção | Evidência |
|---|---|
| FI × CO | Recuperações, apoios, resposta ao impacto, treino e contatos |
| FI × GE | Impacto em marcha na encosta, transferências em degraus e terreno seco |
| FI × AG | Câmara aquática, aquisição de 991 ticks e retorno nativo após drenagem |
| FI × JO | Coleta do Veredas, apoio da mão e resgate do Titanic |
| CO × ST | Documento do NPC atualizado, rejeição de parâmetros inválidos e edição de poses |

Também comparamos 18 impactos de força 120 no tick 40, em repouso, com e sem o novo campo no mesmo documento. A primeira calibração perdeu a recuperação a 25° no plano. Em queda de frente, a componente lateral normalizada do impulso agora reduz gradualmente o amortecimento adicional entre 0,1 e 0,4 para permitir o giro sobre as palmas. É uma bateria exploratória usada no ajuste.

| Terreno | Antes | Depois | Ângulos sem devolução em ambos |
|---|---|---|---|
| Plano | 5/6 | 6/6 | Nenhum |
| Encosta | 3/6 | 3/6 | 25°, −125°, −60° |
| Degraus | 4/6 | 4/6 | 25°, −60° |

Ângulos de cada terreno em graus: 25, 75, 135, 165, −125 e −60. O teste adicional em `tests/npc-contact-response.test.mjs` exige a devolução em até oito segundos de recuperação nos 13 casos bem-sucedidos. O ganho no plano foi a 75°. O tempo varia mesmo quando o resultado é o mesmo. Na encosta a 165°, a recuperação passou de 206 para 242 ticks.

Após o ajuste lateral, passaram os 143 testes da bateria física abaixo e nove de malha e integração com o host. No Chrome, passaram a edição de camadas na Divina, a coleta em encosta no Veredas e o documento corporal no Studio. O Studio foi repetido após o ajuste lateral. Os alvos adicionais de posição e normal aumentam o consumo de memória. A medição posterior está acima.

```sh
node --import ./tools/test-physics.mjs --test --test-concurrency=3 tests/npc-contact-response.test.mjs tests/motor-trainer-exchange.test.mjs tests/articulated*.test.mjs tests/aquatic*.test.mjs tests/body-physical*.test.mjs tests/studio-body*.test.mjs games/veredas/tests/*pickup*.test.mjs games/veredas/tests/palm-support.test.mjs games/titanic/tests/fi-co-rescue.test.mjs
node --import ./tools/test-physics.mjs --test tests/body-host-resolved.test.mjs tests/body-muscles.test.mjs
```

Os resultados são regressões locais. A tabela de notas da main permanece como referência. Não há ensaio independente suficiente para aumentar essas notas.

### Estudo de contração em movimento

Abra a [comparação interativa local](camadas/contracao.html) com os quatro JPEGs do diretório. Para ver no GitHub, compare [sem correção](camadas/skin-flex-off.jpg) com [correção ativa](camadas/skin-flex-on.jpg). O teste no Chrome fixa a flexão em 90°, usa o controle de musculatura no máximo e desliga apenas os quatro coeficientes no desenho de controle. Observe o contorno interno do braço. A [vista de 120°](camadas/layer-flexion.jpg) mostra os volumes de diagnóstico.

Em **Camadas → Feixes**, arraste **Flexão** para variar os dois cotovelos e o joelho esquerdo com o direito em repouso. Gire para o perfil ou alterne para **Pele** mantendo o ângulo. A pose de inspeção não entra no JSON. Repouso, caminhada e corrida continuam disponíveis. O tom vermelho localiza o ventre muscular e as pontas claras localizam os tendões. Os quatro flexores de cotovelos e joelhos são volumes representativos, sem separação dos músculos individuais de cada grupo.

#### Fundamentos adaptados

- Loper et al., *SMPL: A Skinned Multi-Person Linear Model*, seção 3. A mesma pele recebe correções relativas de posição e normal antes de ser transformada pelos ossos. A função é nula na pose de referência. A mandíbula tem seu próprio canal.
- Osman et al., *STAR: Sparse Trained Articulated Human Body Regressor*, seção 3. A rotação local em quaternion altera apenas a região do membro envolvido. A máscara usa os pesos dos ossos, a coordenada ao longo do membro e o lado da dobra. Musculatura e tecido adiposo da receita modulam a resposta. A influência é local, embora o formato de transporte dos alvos ao Three.js seja denso.
- Scheepers et al., *Anatomy-Based Modeling of the Human Musculature*, seções 4.1 e 4.2. A distância entre as duas inserções menos a parcela tendínea determina o comprimento do ventre. O raio varia pelo inverso da raiz da razão entre comprimentos, mantendo constante o volume do ventre idealizado. A distância em linha reta é uma aproximação, com encurtamento limitado a 44%. O campo de deslocamento da pele redistribui o volume nas laterais do mesmo membro por duas iterações de integração do fluxo sobre os triângulos.
- Keller et al., *From Skin to Skeleton: Towards Biomechanically Accurate 3D Digital Humans*, seções 4.3 e 5.1. As articulações do rig ajustado dão as referências rígidas e amostras ponderadas da superfície medem a espessura de tecido. A medição usa a superfície densa quando compartilha o esqueleto. Cada inserção é expressa na coordenada local do respectivo osso.

O código usa equações e campos próprios. As inserções, amplitudes e limites são escolhas da Travessia. Não incorporamos bases de treino, pesos, malhas ou software dos artigos. Não há inferência de força muscular, calibração clínica ou novo controlador. A massa, a flutuação e os colisores físicos continuam derivados da anatomia de repouso. Os alvos de pose alteram o contorno visual e a superfície de seleção. Os painéis de tecido independentes ainda seguem seus próprios pesos.

#### Resultados reproduzíveis

Execute `node --test tests/body-muscles.test.mjs`. A prova isola cotovelos e joelho esquerdo com ombros na posição de referência, em 0°, 60°, 90° e 120°. Mede o volume orientado da superfície após deformação e compensação radial, comparando com o repouso e com a mesma pose sem os quatro alvos. A última coluna é a magnitude máxima do deslocamento corretivo no braço esquerdo antes da transformação pelos ossos.

| Receita | Maior desvio do volume em relação ao repouso | Maior diferença com e sem correção em relação ao volume de repouso | Deslocamento máximo |
|---|---:|---:|---:|
| Masculina padrão | 0,222% | 0,0066% | 7,50 mm |
| Feminina padrão | 0,200% | 0,0053% | 6,35 mm |
| Masculina, músculo +1 e gordura −1 | 0,138% | 0,0491% | 18,25 mm |
| Masculina, músculo −1 e gordura +1 | 0,270% | 0,0002% | 2,97 mm |
| Feminina, 1,56 m, braço curto, músculo e gordura +1 | 0,230% | 0,0020% | 6,42 mm |

A medida de volume global não exclui interpenetração local. São cinco receitas e quatro ângulos, sem validação contra escaneamentos. Antes da ampliação regional, a bateria geral teve 3028 aprovações em 3032. Além das três falhas anteriores do NPC, a saída da postura agachada de um quadrúpede registrou um salto do punho de 0,277 rad. Limitar a velocidade da correção do plano de dobra durante a transição reduziu o pico de saída para menos de 0,18 rad nos oito cenários. O limite do teste continua em 0,24 rad. Na revalidação, os 163 testes focados passaram e a bateria específica de resposta do NPC passou em 13 de 16. Na ampliação regional, a suíte geral passou em 3.036 de 3.036 antes do último ajuste de giro lateral.

### Histórico da migração anterior

- FI × CO e FI × GE · 32 recuperações da bateria corporal passaram. No conjunto ampliado de 104 testes, 101 passaram. Naquela rodada ocorreram três falhas do NPC, ao transferir o peso dos calcanhares deitado de costas, após impacto em movimento na encosta e na escada. Esses casos foram corrigidos na etapa descrita acima.
- FI × AG · a reprodução dos 991 ticks usa os volumes medidos na captura original junto à pose gravada para conservar o controle determinístico. A calibração da malha atual é testada separadamente. Falta demonstrar aquisição, nado e saída nos extremos.
- FI × JO · contato de espada e machado e coleta em encosta do Veredas no Chrome (seed 4174). Falta a bateria de coleta em extremos.
- CO × ST · documento do NPC no Studio e edição na Divina no Chrome, incluindo cancelamento e persistência.
- Treino experimental · a seed 100000 já retoma a marcha sem intervenção. O teste verifica paridade nesse caso e exercício ativo na 100002. Isso não demonstra superioridade do experimental.

A execução geral intermediária teve 3002 de 3028 testes aprovados. O recorte posterior inclui os arquivos com falha e testes aquáticos. Ainda falta repetir a suíte completa na versão final. As notas oficiais permanecem inalteradas.

## Histórico anterior à migração · experimento de isolamento

Mesmo comando nos quatro estados, sem mudar os testes de contrato.

```sh
node --import ./tools/test-physics.mjs --test tests/articulated-aquatic-wet.test.mjs tests/npc-contact-response.test.mjs tests/studio-body-npc.test.mjs games/veredas/tests/palm-support.test.mjs games/veredas/tests/pickup.test.mjs
```

| Estado | Aprovados | Diferença observada |
|---|---:|---|
| main | 31/31 | Referência |
| PR original | 25/31 | Aquisição na água, apoio no terreno e em degraus, documento do Studio, contato rasante e coleta em declive |
| Só restaurando a decodificação nativa | 29/31 | Restam as duas falhas de coleta |
| Com recuperação de contato no aro restrita ao ataque da Divina | 31/31 | O toque rasante sem testemunha permanece inválido para coleta |

Sem receita, o ator reutiliza a malha e os clipes nativos. A edição explícita seleciona a referência procedural e o movimento correspondente. A release admite apenas os quatro arquivos comprimidos de atores legados, com créditos. O estudo geológico fica em Opções da pesquisa. A campanha continua sem módulos de pesquisa.

## Evidência por interseção

| Interseção e nota da main | Prova local | Limite |
|---|---|---|
| FI × CO · 63% | Dois atores nativos preservados. Seis receitas passaram no mesmo controlador com suporte confirmado, massas e raios de segmento e planta do pé derivados. | A massa regional usa uma aproximação por raio e comprimento normalizada pela massa integrada. Falta comparar o centro de massa dinâmico com a pele em movimento. |
| FI × AG · 53% | Aquisição nativa de 991 ticks recuperada. Em imersão completa, a soma dos volumes molhados do Rapier corresponde ao volume fechado da malha nas seis receitas. | Ainda é necessário medir nado, saída e recuperação nas margens em cada extremo. |
| FI × GE · 77% | Apoio e degraus nativos voltaram a passar. As seis receitas atravessaram 25 cm com testemunha de apoio e terminaram no solo. | A prova dos extremos não inclui todas as geometrias de terreno. |
| FI × JO · 69% | Coleta no Chrome com contato válido nas seeds 4174 e 4175 e duas interações com a caixa na Divina. | Veredas usa o corpo legado. Ainda falta provar a coleta com alcance dos extremos. |
| CO × ST · 48% | Documento corporal legado aprovado em Node e Chrome, queda e recuperação no Studio. Editor da Divina no mapa com cancelamento, persistência e roupa. | Não comprova recuperação e autoria de todos os corpos gerados no Studio. |

No Chrome o trajeto de teclado do Veredas também falhou na main. A primeira parada ficou a 0,305 m do alvo de 0,30 m. O guia agora estima a duração da tecla pela distância percorrida, mantendo 16 pulsos, tolerâncias, obstáculos e verificações de contato. O mesmo guia passou nas duas versões.

## Medidas de referência das novas receitas

`tests/body-physical-contract.test.mjs` usa três combinações de altura, gordura e musculatura por modelo. Os volumes abaixo vêm dos recibos de imersão em água parada. A suíte não usa essas medidas como metas fixas.

| Modelo | Altura (m) | Massa (kg) | Volume (L) |
|---|---:|---:|---:|
| man | 1,48 | 38,43 | 36,96 |
| man | 1,83 | 86,61 | 86,61 |
| man | 2,12 | 159,18 | 165,81 |
| woman | 1,48 | 37,29 | 35,86 |
| woman | 1,83 | 83,72 | 83,72 |
| woman | 2,12 | 154,51 | 160,95 |

`node tools/validate-body-factory.mjs 2000` exercitou 2.000 receitas e 16.000 poses. O compositor corrigiu 1.239 receitas. Essa varredura verifica geometria e proporções, sem simular partidas.

## Queda e recuperação física

A prova em `tests/body-physical-recovery.test.mjs` repete o impulso de pelve (25, 0, ±100) e o contrato de retomada da engine. Conserva a janela de 500 ticks, o limite de penetração de 6 cm, a velocidade angular abaixo de 36 rad/s, um apoio em contato e a liberação do corpo após a retomada.

| Versão | Legados | Seis receitas, duas direções |
|---|---:|---:|
| Antes da correção de rotação | 4/4 | 0/12 |
| Amortecimento implícito nos eixos principais de inércia | 4/4 | 10/12 |
| Mais escala dos atuadores pela altura | 4/4 | 12/12 |

O amortecimento explícito podia inverter o giro em um passo. Na menor receita masculina o pico chegou a 123,27 rad/s. Na versão corrigida o maior pico das seis receitas ficou abaixo de 8 rad/s. Para os corpos altos a rigidez e o torque fixos ainda deixavam o centro de massa fora do apoio. A nova regra de semelhança geométrica escala o torque por L³, a rigidez por L⁴ e o amortecimento por L⁴·⁵ em relação à referência de 1,83 m.

Os legados levaram de 73 a 113 ticks. Os seis corpos gerados levaram de 135 a 459 ticks. O pior caso teve pouca margem. Outras quatro seeds anatômicas (410267, 518843, 632149 e 785071) passaram em ambos os modelos nas duas direções, 16/16. São receitas sobre piso plano. O teste de campo do PR 567 usa esses números como seeds do mapa com outro protocolo e não é comparável.

## Chrome real

A suíte local combinada passou em 162 testes, sem falhas ou omissões. O conjunto inclui as 31 verificações da comparação inicial. No Chrome, as visitas de pesquisa em desktop e celular, o modo comum, o apoio articulado e o documento corporal passaram em execuções locais.

[Studio · retomada aos 3,8 s](fabrica-574/studio.jpg) · [Divina · receita 817 no mapa](fabrica-574/divina.jpg) · [Veredas · coleta no declive](fabrica-574/veredas.jpg)

A captura da Divina mostra o pescoço estreito, a gola rígida e volumes de roupa ainda estilizados. Não certifica ajuste visual em todas as proporções.

## Inventário da matriz

Das 120 combinações dos cinco cruzamentos, estas 65 tinham avaliação na consulta. A listagem registra a linha de base e inclui vizinhanças sem cobertura nesta rodada.

- **FI × CO** — RIGID × RIG 60%, RIGID × ANIM 52%, RIGID × HANDS 72%, RIGID × CREATURE 52%, KCC × RIG 68%, KCC × ANIM 87%, KCC × HANDS 70%, KCC × CREATURE 52%, ART × RIG 75%, ART × CREATURE 52%, AQUA × RIG 65%, AQUA × ANIM 65%, AQUA × HANDS 60%, AQUA × FACE 55%.
- **FI × AG** — RIVER × RIGID 55%, RIVER × KCC 79%, RIVER × ART 60%, RIVER × AQUA 40%, RIVER × NAV 72%, LIQUID × RIGID 68%, LIQUID × KCC 60%, LIQUID × ART 49%, LIQUID × AQUA 55%, LIQUID × NAV 25%, WATERFX × RIGID 35%, WATERFX × KCC 62%, WATERFX × ART 0%, WATERFX × AQUA 80%.
- **FI × GE** — TERRAIN × RIGID 93%, TERRAIN × KCC 90%, TERRAIN × ART 70%, TERRAIN × AQUA 68%, TERRAIN × NAV 78%, VOXELS × RIGID 88%, VOXELS × KCC 80%, VOXELS × NAV 75%, EROSION × RIGID 76%, EROSION × KCC 78%, EROSION × NAV 50%.
- **FI × JO** — RIGID × ACTION 68%, RIGID × ATTR 52%, RIGID × COMBAT 85%, RIGID × ITEM 85%, RIGID × TOOL 85%, RIGID × BUILD 88%, RIGID × QUEST 60%, KCC × ACTION 58%, KCC × ATTR 68%, KCC × ITEM 52%, KCC × TOOL 62%, KCC × BUILD 86%, KCC × QUEST 65%, ART × ACTION 64%, ART × ATTR 55%, AQUA × QUEST 60%, NAV × BUILD 72%.
- **CO × ST** — RIG × AUTHOR 65%, RIG × PLAY 42%, RIG × TRAINER 42%, ANIM × AUTHOR 55%, ANIM × TRAINER 42%, HANDS × AUTHOR 55%, FACE × AUTHOR 42%, FACE × PLAY 42%, CREATURE × AUTHOR 45%.
