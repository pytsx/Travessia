# NPC físico no Travessia Studio

O botão **Projeto → NPC físico** abre uma aba **Corpo inteiro** com um ator de 69,1 kg. A jornada dura 13 s. Ele parte do repouso, caminha, para, acena e recebe um impulso. A continuação depende da simulação. O documento usa o mesmo percurso de edição, histórico e biblioteca de receitas do Studio.

- [Vídeo da jornada](jornada.mp4) e [comparação A/B](comparacao.mp4)
- [Projeto para abrir no Studio](../../../examples/npc-fisico.json)
- [Medições dos 14 cenários](routes.json), [latências e descarte](budget.json) e [devolutiva de movimento](ensaios.md)

![Aba Corpo inteiro com o NPC, inspetor e linha do tempo](studio.png)

## Como revisar

1. Abra o Studio normal e selecione **NPC físico** na lista de arquivos do projeto. Outra entrada é **Corpo inteiro → Ensaio → NPC físico**. Pause e percorra a linha do tempo. Ao voltar, a prévia recomeça do estado inicial e avança em passos de 1/60 s.
2. Troque **Terreno** entre plano, inclinação lateral de 10° e dois degraus de 10 cm. Alterne **Só referência do catálogo** e **Mostrar apoios e volumes**. Observe calcanhar, ponta do pé, descida da pelve, reação do tronco e a indicação de margem. Uma margem negativa indica que a projeção do centro de massa está além da base estimada. Em movimento isso pode ser transitório.
3. Em **Receber impulso**, compare 6 e 100 N·s nas quatro direções. Desmarque **Tentar levantar** para ver o repouso. Ajuste o perfil por segmento em **Corpo físico**. Massa, raio, limites angulares, flexão na retomada quando declarada e ganho de controle participam do cálculo. Use **Aplicar ao corpo** e teste desfazer/refazer.
4. Dê um nome, salve o documento no projeto, retorne à cena e salve o projeto. Reabra o JSON no Studio e clique no nome salvo. **Exportar NPC em HTML** gera uma reprodução autônoma com o ator, perfil, comandos e o mesmo código da prévia. A opção de comparação é local à vista e não altera a receita.
5. O projeto de exemplo tem semente 42 e um item `body` de chave `npc-fisico` em `studioRecipes`. A cena fica livre. Vincular este documento a um ator de campanha com controlador próprio é recusado. A entrega cobre autoria e execução do documento e do HTML exportado. A adoção por uma entidade preexistente de campanha exige a integração de autoridade descrita abaixo.

## Fronteiras verificadas

A auditoria partiu de `7a6ce1f`. A branch incorporou a autoria de comportamento em `82d96c0` e a correção de iluminação de `286d8a7`. A implementação preserva o catálogo e os arquivos de ensaios.

| Origem | Uso neste piloto |
| --- | --- |
| #258 | Os volumes, as exclusões de pares e a resolução local de autocolisão continuam no resolvedor de contatos. O perfil do exemplo usa a malha ponderada do rig para calibrar cabeça, sola e extensão do pé. |
| #261 e #265 | Reutilizamos a árvore de segmentos, o IK, a base de apoio, o mundo rígido, os motores, a estimativa de equilíbrio e a retomada assistida. A nova entrada ativa a transferência explícita e a continuidade dos apoios. Os chamadores anteriores conservam o modo anterior. |
| #250, ações e atributos | O teste de integração encadeia decisão, custo autorizado e referência amostrada uma vez por passo. O ensaio visual usa comandos do documento. Percepção, escolha do alvo, navegação e débito de atributos pertencem ao jogo. |
| #264 | O botão abre o editor e a linha do tempo de corpo inteiro. O perfil integra o histórico, o inspetor e a biblioteca do projeto. O player HTML é apenas a reprodução exportada. |
| #266 | O ensaio de escala usa o gravador e os quantis de diagnóstico do repositório. |

## Contrato do host

`createIntentBody` é exportado por `@travessia/engine/articulated-body`. O host prepara o KCC, o terreno e um único mundo rígido compartilhado. A receita validada contém os ossos, relações entre segmentos, volumes, massas, propriedades inerciais opcionais, limites, apoios, extremidades, grupos e distância de detalhe. Os comprimentos são medidos no rig. A validação de dados é portátil. No vínculo a validação volta a verificar ossos e hierarquia reais.

```js
const actor = createIntentBody({
  id, rig, recipe, body, character, physics, contacts, place
})

// Início do passo fixo. O host já decidiu e autorizou a ação.
actor.step({
  x: desiredVelocity.x, z: desiredVelocity.z,
  action: currentAction, impact, recover, distance, important, locked
}, (currentBody, dt) => {
  // Amostrar o compositor nativo. Retornar as cargas de 0 a 1 por osso terminal.
  return sampleReference(currentBody, dt)
})

// Após processar todos os atores e objetos do mesmo mundo.
physics.step()

// Na saída da entidade, antes do descarte dos mundos.
actor.dispose()
```

- **Intenção.** As componentes de velocidade são em m/s. O perfil do piloto limita a mudança a 3,4 m/s². `action` identifica o pedido. O compositor nativo aplica prioridades, máscaras e transições. O resolvedor genérico não interpreta nomes de gestos. O adaptador humanoide do Studio fornece marcha e gestos do catálogo. O teste com a raposa usa a mesma entrada com quatro apoios, outro rig e receita própria. Ele cobre apoio, impacto, setores e mudança de origem. Ainda falta uma jornada visual quadrúpede.
- **Referência.** O retorno do amostrador alimenta o ajuste de apoios. A âncora é local ao colisor. O resolvedor lê as bordas da sola, calcula o intervalo vertical viável, distribui a correção entre raiz e tronco e chama o IK compartilhado. Em marcha, a apresentação da pelve varia até 1,05 m/s na vertical. Uma troca entre superfícies dá mais alcance por passo ao pé em balanço. Uma posição inviável solta a âncora e aparece no diagnóstico.
- **Autoridade.** O KCC possui a raiz enquanto há apoio. `place` posiciona o pai do rig com o resultado do controlador. Um evento `{serial, segment, impulse:{x,y,z}, point?}` é expresso em N·s, com ponto opcional no mundo. O serial é crescente por vida do ator. Admissão, recusa por orçamento, distância, ausência de apoio e veto consomem o evento. O corpo herda a velocidade medida ao adquirir a simulação. Em queda só Rapier desloca a raiz física. O compositor fornece alvos e a pose visível volta ao estado físico após a amostragem.
- **Retomada.** Após o repouso, o pedido aguarda 24 passos. A verificação de inclinação, contatos, varredura de espaço e volumes finais precede a tentativa. Há uma tentativa por evento. A rampa de 0,75 s guia orientação e flexão. A assistência de elevação depende de contato. Cancelamento ou falta de espaço impedem a retomada. A devolução exige estabilidade e a aceitação de uma cópia do estado pelo KCC, com solo e erro horizontal de até 12 mm. A pose mundial é preservada no primeiro passo e combinada com a referência em 0,32 s.
- **Combate e residência.** `locked` permite ao host vetar uma aquisição. Durante uma queda o host precisa aguardar a devolução antes de reassumir a raiz. O jogo deve manter dano, custo, câmera, hitboxes e colisores de combate sob a autoridade atual. Não há ativação automática na Divina, nem reaplicação de dano a partir de contatos visuais. Para streaming, use `sectors(bounds)` na barreira do host, retenha os setores varridos até a liberação, mude mundo, rig e terreno na mesma barreira e aplique `rebase(delta)` uma vez. O teste cobre a mudança de origem e dos setores. Descarga real de setores durante combate e câmera 1P em queda continuam fora do piloto.

## O que o controle físico garante

O desenho segue a separação entre fases de apoio, controle por realimentação e orientação da referência descrita em [SIMBICON](https://www.cs.ubc.ca/~van/papers/2007-siggraph-simbicon.pdf) e [Generalized Biped Walking Control](https://www.cs.ubc.ca/~van/papers/2010-TOG-gbwc/index.html). A marcha usa KCC e IK. A resposta dinâmica usa o corpo articulado e a retomada assistida existente. O modelo não foi treinado.

No pacote instalado `@dimforge/rapier3d-compat@0.19.3`, as dobradiças usam motores `ForceBased`. Para os eixos angulares genéricos o adaptador existente verifica a versão, usa índices 3, 4 e 5 da interface WASM e lê os limites de volta. O binding utilizado não oferece `setMotorMaxForce`. O ganho reduz a demanda PD calculada antes da integração. O máximo indicado em N·m mede essa demanda. Não há medição ou garantia de teto para o torque efetivo de cada restrição no solver. Impulsos de assistência e correção da raiz são limitados separadamente. As juntas continuam limitadas quando o controle deixa de atuar durante a queda. Veja [forças e impulsos](https://rapier.rs/docs/user_guides/javascript/rigid_body_forces_and_impulses/) e [interface de junta](https://rapier.rs/javascript3d/classes/UnitImpulseJoint.html). Para reproduzir, confira os tipos da versão fixada no repositório.

## O que mudou no mesmo percurso

O controle A usa a marcha, o compositor do catálogo e o KCC com o ajuste adicional desligado. B executa o mesmo rig masculino, câmera, terreno e comandos com o novo ajuste. São duas execuções no mesmo build. A referência termina antes do impulso. A semente do projeto é 42 e o ensaio não sorteia entradas. A comparação mostra os quatro primeiros segundos de cada terreno. A gravação da jornada acompanha o centro do ator durante a queda.

Medi os vértices da pele com peso ≥ 0,6 em pé ou dedos, em relação à superfície sob cada vértice. A janela de marcha usa os passos 33 a 152. A janela de parada usa 158 a 277. As duas têm 120 amostras. Para cada pé, vale o vértice de menor altura relativa. A coluna de proximidade conta quantas vezes pelo menos um desses dois vértices ficou a até 12 mm do piso.

| Terreno | Proximidade A → B | Mínimo da sola A → B, mm | Pico de deslocamento do ponto do pé A → B, mm/passo |
| --- | ---: | ---: | ---: |
| Plano | 80 → 120 | −10,44 → −8,73 | 84,95 → 80,20 |
| Inclinado | 85 → 120 | −11,69 → −8,86 | 84,95 → 81,13 |
| Degraus | 66 → 120 | −34,19 → −7,14 | 77,14 → 106,06 |

**Leitura visual.** Na caminhada B desaparece o intervalo de suspensão mais visível de A. A mudança de carga é perceptível no quadril. Ainda se vê uma troca rápida de altura na borda do degrau. O pico ali piorou em relação a A, embora tenha caído de 137,01 para 106,06 mm durante o desenvolvimento de B. O aceno respeita os apoios. Os braços ainda demoram a proteger a queda frontal. A retomada parece assistida, com pouca contribuição das mãos. Isso mantém a entrega em piloto.

**Limites do ensaio.** Os valores abaixo são verificações específicas desta matriz. Devem ser reavaliados ao trocar perfil, superfície ou escala.

| Verificação | Resultado |
| --- | --- |
| Apoio, marcha e parada | B teve ao menos um apoio estimado em 120/120 passos de cada janela em cada terreno. A sola inferior na parada ficou entre 1,23 e 1,25 mm. O pico vertical da pelve em marcha foi 17,50 mm/passo, com limite de 17,51. Os limites de deslocamento do pé são 85 mm em plano/rampa e 110 mm em degraus. |
| Estabilidade e autocolisão | O maior resíduo local estimado de contato próprio na marcha foi 12,19 mm. O percurso completo ainda registrou 80, 74 e 70 passos com margem insuficiente e 5, 10 e 10 com alcance insuficiente em plano, rampa e degraus. É possível manter um pé em contato e estar em desequilíbrio. |
| Comandos | Foram três percursos com impulso frontal de 100 N·s e oito impulsos isolados em plano, quatro sentidos com 6 e 100 N·s. Todos os onze eventos foram aceitos uma vez. Os quatro leves evitaram a queda. Os sete fortes passaram por queda, repouso, retomada e devolução. |
| Impacto | Pico de penetração entre volumes no solver de 45,25 mm, com limite de regressão de 50 mm. O caso lateral esquerdo forte ficou 83 passos acima de 20 mm. A menor altura relativa da pele da cabeça foi −3,39 mm. Erro máximo de junta de 7,56 mm, limite de 10 mm. Pico de demanda de motor de 161,5 N·m no perfil. |
| Retorno | Deslocamento da pelve na troca de proprietário de 0,000 mm na resolução de 0,001 mm do instrumento, com limite de 0,01 mm. Máximo de 8,74 mm por passo durante a combinação subsequente. A matriz cobre entrada e saída, sem prometer continuidade de todas as velocidades angulares. |

## Custo por passo compartilhado

Node v24.16.0 em Windows, Rapier WASM, CPU, sem renderização. Cada célula informa **p50 / p95 / p99 em ms** para todos os atores juntos. Entre parênteses está a quantidade de passos da janela. Houve 60 de aquecimento e 230 de assentamento entre queda e repouso. A recuperação inclui o retorno ao KCC. A amostra de nove mantém um ator no modo simples.

| Janela | 1 ator | 4 atores | 8 atores | 9 atores |
| --- | ---: | ---: | ---: | ---: |
| Apoio (120) | 0,35 / 0,63 / 1,02 | 0,86 / 1,58 / 2,47 | 1,85 / 3,97 / 4,54 | 4,55 / 8,67 / 9,23 |
| Distante (120) | 0,06 / 0,10 / 0,20 | 0,15 / 0,32 / 0,44 | 0,24 / 0,39 / 0,48 | 0,90 / 1,87 / 2,61 |
| Impulso e queda (90) | 0,48 / 1,10 / 7,43 | 1,09 / 2,75 / 5,85 | 2,09 / 4,59 / 10,46 | 4,04 / 10,03 / 18,04 |
| Repouso (120) | 0,05 / 0,08 / 0,16 | 0,17 / 0,39 / 0,74 | 0,36 / 0,86 / 1,04 | 0,62 / 1,42 / 1,83 |
| Retomada (180) | 0,30 / 0,71 / 2,01 | 0,96 / 2,19 / 3,26 | 3,88 / 7,81 / 8,46 | 4,47 / 9,17 / 12,09 |

O exemplo usa 14 corpos e 13 juntas por humanoide ativo. O mundo admite até 120 corpos e 115 juntas articuladas. Os orçamentos são independentes. Em ordem estável de ID, oito admissões resultaram em 112 corpos e 104 juntas. O nono evento esgotou o orçamento e foi consumido. Não existe fila de impulsos atrasados. Ao descartar, todos os ensaios registraram 0 corpos e 0 juntas. O host deve manter a ordem de admissão estável.

A distância do exemplo é 12 m para o fim do detalhe próximo e 36 m para o modo distante. Sem prioridade, o distante usa apenas KCC e referência. Um corpo já adquirido conserva sua simulação até devolução ou descarte. Repouso reduz atividade e mantém a reserva. O ganho de custo no repouso não representa liberação da vaga. Ao fim da janela de recuperação do benchmark, os atores devolvidos ainda apresentavam margem estática insuficiente no cenário de carga. O teste de escala não substitui o visual.

As duas cópias de pose são reutilizadas e cada perfil aceita até 24 segmentos e oito apoios. Ainda há alocações temporárias de vetores e listas. Para oito atores o delta observado de heap foi +52,09 MiB e o de RSS +58,73 MiB no processo. As leituras incluem coleta de lixo e memória nativa. Há inclusive deltas negativos em outros tamanhos. Não medem memória retida por ator. O orçamento atual limita corpos e juntas. Faltam um limite de alocações por quadro e medições em GPU real. O p99 da janela de impacto com nove atores ultrapassou 16,67 ms antes de renderizar.

## Reprodução local

Use as dependências do workspace. Os ensaios de navegador precisam de Chromium ou Chrome em `CHROME_BIN`. A gravação requer FFmpeg no PATH. O Studio montado pode ser aberto sem terminal. Os comandos a seguir destinam-se à reprodução técnica.

```sh
node tools/build.mjs
node tools/build-studio.mjs
node --import ./tools/test-physics.mjs --test --test-concurrency=2 tests/*.test.mjs games/*/tests/*.test.mjs
node tools/body-npc-sampling.mjs --push
node tools/body-intent-benchmark.mjs
node tools/body-npc-browser.mjs
node tools/articulated-document-browser.mjs
node studio/workspace/editor-tabs-browser.mjs
node tools/body-npc-video.mjs
```

O teste do navegador usa o Chrome offline com SwiftShader. Ele altera perfil, rig, terreno e comando, verifica histórico e a igualdade do JSON salvo, fecha a página, reabre projeto e documento e compara a amostra de 3,2 s com a reprodução exportada. Os vídeos codificam o canvas real a cada dois passos de 60 Hz, a 30 quadros/s. O tempo de codificação e de execução no navegador de teste não mede FPS na GPU do autor.

Na revisão `37a880e` foram aprovados 893 testes locais. O ambiente Windows usou pacotes já disponíveis com resolução local de `@travessia/engine` para o código desta branch. O mesmo build gerou os três jogos e o Studio. O teste offline foi realizado no Chrome 159.0.8154.113. Os [estados amostrados no navegador](browser.json) são uma verificação adicional do percurso.
