# Estímulos físicos e terreno

## 1. Autoridade e emissão

| Contrato auditado | Decisão |
| --- | --- |
| core.createWorld e fixedStep | Usar a fase síncrona de 1/60 s após contatos. Ordenar por origem e evento, sem relógio de parede ou RNG. |
| actions/runtime, native e worldInteractions | O host fornece emissão na fase confirmada ou commitTick. Intensidade visual permanece na apresentação. |
| projectileRuntime.finish e contacts.castDisc | Reusar contactId com geração e point do envelope aceito. Prefixar sourceId com a instância persistente do emissor pois o serial local reinicia. Nenhuma nova varredura. |
| characterWorld, rigidWorld e Rapier | Contatos e ocupação nativos. Um callback de movimento não mede energia. Usar massa efetiva e componente normal relativa autorizadas ou trabalho conhecido. |
| attributeSession, checkpoint e efeitos | Reusar validação de dados e cotas. Uma operação de atributo continua responsável pelo efeito de negócio. Nunca reaplicar dano na resposta material. |
| voxel-world, voxel-edit-admission e voxel-snapshot-persistence | O terreno possui campo, trabalho por material, admissão e snapshot. O host possui slot, autorização, seleção do alvo e ocupantes. |

O pacote physical-stimuli aceita dados v1. sourceId e eventId têm até 64 caracteres cada. tick inteiro de 1 a 2⁴⁰. positionM em coordenadas de mundo até ±10⁶ m por eixo, direction unitária, esfera com radiusM entre 0,001 e 32 m. durationTicks de 0 (permanente) a 36.000 (prazo do efeito). A energia é **total**, nunca multiplicada pela duração ou pelo número de notificações.

impact aceita energyJ ou massKg (10⁻⁶ a 10⁶) com speedMps (0 a 10⁴) ou impulseNs (0 a 10⁸). Modelo de parada normal, I = mv, E = mv²/2. thermal aceita somente heatJ transferidos. Todos os canais são não negativos e o teto é 10⁹ J, inclusive após derivação. Sem inferir calor a partir da temperatura.

Usar physicalStimulusSystem como sistema do mundo. collect(tick) retorna até 64 emissões. receive recebe o pacote normalizado e confirma de modo síncrono com status committed. Repetições idênticas coalescem, versões divergentes do mesmo contato invalidam o lote. O relógio consome o tick mesmo se a coleta ou validação falhar, sem publicar mutação ou recibos de outro tick; o próximo passo válido pode continuar. Cada receptor deve garantir atomicidade da sua própria admissão. Se lançar exceção, o prefixo já confirmado conserva os recibos, a operação que falhou fica sem confirmação e não se despacham outras operações nesse tick. Guardar checkpoint com o estado do destino após a fase. Até 4.096 operações por sessão, sem expulsar recibos. Sem capacidade não há mutação. Os emissores de campanha continuam inalterados.

Prova local com `node --test tests/physical-stimuli.test.mjs`. Inclui envelope real, replay, pausa, permutação, conflito, estouro, ausência de receptor e dupla unidade. Nesta etapa não há alteração do terreno.

## 2. Resposta por material

physical-materials associa prototypeResistance aos mesmos IDs da paleta mecânica, fora dos mapas PBR. Mantém os perfis v1 e as chaves dos saves existentes. São parâmetros de jogo sujeitos a calibração. A restituição normal já representa a parcela elástica. O modelo isotrópico deduz rebote e amortecimento, multiplica os limiares por 1 + coesão × (1 + umidade) e desconta uma só vez o início da deformação. A ruptura muda o tipo de proposta. O custo volumétrico de escavação limita a matéria mobilizada também na faixa de deformação. O volume não supera a esfera nem o estoque local. Energia restante inclui perdas e excedentes, sem realimentação.

| Perfil real | Densidade kg/m³ | Volume proposto a 500 J, raio 0,5 m | Massa kg |
| --- | ---: | ---: | ---: |
| river-sand | 1600 | 0,246340 m³ | 394,144 |
| dry-loam | 1550 | 0,090861 m³ | 140,834 |
| fractured-scree | 2200 | 0 | 0 |

Sem capacidade térmica calibrada, um pacote de calor permanece sem consumo. Deformação subcrítica é só proposta, sem colapso estrutural. A execução deve medir o volume aceito antes de debitar trabalho. Prova com `node --import ./tools/test-physics.mjs --test tests/material-response.test.mjs tests/voxel-mechanics.test.mjs`, incluindo saturação, monotonia, unidades inválidas, origem, limiar e zero.

## 3. Transação de campo assinado

O caminho experimental Selva 24 m usa a fonte amostrada, 6 × 2 × 6 chunks de 8³ células de 0,5 m e brush signed-sphere. O caminho clássico usa altura. A experiência voxel-cells tem custódia discreta própria. Na base desta entrega o núcleo de edição do SDF é createVoxelField.prepare → createVoxelScene.edit e admitEdit, sem um módulo separado chamado editCore.

Na cena com brush assinado, chamar `impact({revision, stimulus, destinationM?})` após o contato, em coordenadas métricas do mundo voxel. A origem e o destino admitem centros fracionários e passam separadamente pela residência e ocupação. O planejador mede pelo mesmo recorte de seis tetraedros por célula incidente. Limita o raio a três células e testa até dez raios por perna, aceitando somente o que couber no orçamento. Recusa transferência sem depósito, sobreposição das regiões de transporte, remoção cobrada em múltiplos materiais e resposta sem ruptura. A regra mecânica existente do material mais resistente por tetraedro continua no pincel legado, para precificar trabalho. Um estímulo de material único exige tetraedros com volume alterado homogêneos; retirar em células mistas ou depositar em contato com outro material é recusado, evitando associar ao depósito matéria preexistente. O raio pode reduzir até um volume admissível sem mistura. Depósitos destacados em ar e transferências homogêneas continuam possíveis. O ledger contabiliza a saída explícita de resíduos da quantização para um ralo externo. Não há estoque infinito nem crédito de preenchimento pelo impacto.

Uma remoção isolada pode voltar imediatamente por `restore({revision, owner: result.ledger.owner})`. O recibo guarda somente as amostras anteriores alteradas e vale até a próxima edição na mesma visita. Não executa a esfera oposta. A transferência publica as duas pernas juntas e não gera esse recibo.

Somente os chunks afetados e o halo das normais são preparados, sem simular ou renderizar no meio da troca. O teto é de 12 residentes e duas cargas simultâneas. O cache distante invalida só as chaves sujas e descarta tickets obsoletos. A proposta e as geometrias anteriores sobrevivem à falha de preparação ou recusa de retirada. Se o próprio backend perder a capacidade de restaurar, a cena se fecha para recarga. O save v1 preserva a geometria. A propriedade duradoura entra na etapa 4. A expiração solicita residência e ocupação apenas onde o campo efetivo realmente muda: camadas inteiramente mascaradas por outro corte liberam sua propriedade mesmo fora da residência.

No jogo normal, escolher **Selva voxel · 24 m (experimental)**, mirar no trecho livre ao sul, pressionar R duas vezes e clicar. A ferramenta Impacto usa o raycast real. A campanha, os feitiços e as duas ferramentas anteriores continuam disponíveis como antes.

Provas desta etapa na seed 234890

- `node --import ./tools/test-physics.mjs --test tests/voxel*.test.mjs tests/physical-stimuli.test.mjs tests/material-response.test.mjs games/divina-comedia/tests/*voxel*.test.mjs games/divina-comedia/tests/selva-sdf-impact.test.mjs` passou em 82 testes. A prova subcelular retirou 0,111135 m³ em quatro chunks e recuperou o hash dos triângulos e a altura do Rapier. Transporte de 177,815801 kg com depósito de 177,080739 kg e ralo de 0,735062 kg. Na Selva o apoio nativo foi de 3,328125 m a 2,575108 m e persistiu na volta e reabertura.
- `npm run build:research` e `CHROME_BIN=/caminho/chrome SELVA_STREAMED_FAR_ORDINARY=1 SELVA_STABLE_VISUAL_PROPS=1 SELVA_STREAMED_FAR_VOXEL_CASES=desktop SELVA_SDF_IMPACT=1 SNAP_DIR=./temp/impact node tools/selva-voxel-streamed-far-preview-browser.mjs`. Chrome 159 com SwiftShader, entrada por teclado, edição, saída, volta e recarga com worker novo. Sem objetos distantes duplicados ou obsoletos e sem escrita no save da campanha.

## 4. Propriedade e restauração exata

A cada passo efetivo da simulação chamar `scene.advance(scene.tick + 1)` antes de despachar os contatos daquele passo. O relógio pausa com o mundo. A ordem é expirar primeiro por ID e consumir emissões pela fila ordenada. Para cada novo impacto usar a revisão atual. Somente eventos confirmados recebem um recibo. Com vários emissores, passar o lote por orderedStimuli ou usar physicalStimulusSystem. Exemplo de integração com uma cena que já possui admissão nativa e materiais mecânicos

```js
import { orderedStimuli } from '@travessia/engine/physical-stimuli'

function resolveContacts(scene, contacts) {
  if (!scene.impact) return []
  const events = orderedStimuli(contacts, scene.tick + 1)
  const results = scene.advance(scene.tick + 1)
  for (const stimulus of events) results.push(scene.impact({revision:scene.revision,stimulus}))
  return results
}
```

Uma duração positiva cria uma restrição esparsa por origem/evento. Para cada amostra vale o mínimo entre a base permanente e os limites assinados ativos. Cada corte é calculado sobre a base permanente, inclusive quando outro já esconde tudo. A composição independe da ordem de chegada. O campo efetivo alimenta a mesma malha e o mesmo Rapier. Ao expirar, somente os IDs da contribuição retirada podem mudar. Uma contribuição totalmente coberta não cobra volume duas vezes nem exige remalha. Uma edição permanente de remoção atualiza a base, inclusive sob um corte. Preenchimentos ou transferências que cruzem a região reservada são recusados. Não há transporte temporário.

A matéria temporária fica retida pela união dos cortes. O ledger mede a variação marginal real de volume e massa. Uma remoção permanente pode retirar da reserva ou reter uma cunha adicional por interpolação. O balanço por material é **remoção efetiva + saída da reserva = ralo + entrada na reserva**. A liberação mede o sólido revelado. Ocupação atual de ator ou objeto, área protegida ou falta de residência adiam o retorno até uma nova tentativa segura. Sem prazo artificial de teleporte. É possível ficar pendente indefinidamente fora da região. No máximo oito leases. Base mais restrições somam até 4.096 deltas e reservam revisões para a recuperação.

O snapshot v2 guarda triplas permanentes, identidade, tick inicial e de expiração, tick salvo, restrições exatas e recibos consumidos. O worker recompõe o campo com o mesmo leitor e não avança a simulação. Sem emissões mantém-se v1. A chave do slot pertence ao host. `persistence.reset()` após leitura remove apenas a chave observada se ainda coincidir, para iniciar uma nova sessão com campo novo. O armazenamento local não oferece compare-and-swap entre abas. A Selva 24 m salva ao alterar, a cada 60 ticks com efeito ativo, ao ocultar a página via pagehide e ao sair. Uma interrupção abrupta pode perder o intervalo desde o último checkpoint. O recibo imediato de desfazer uma remoção permanente não atravessa reabertura.

Na mesma entrada experimental, três toques em R selecionam **Impacto temporário · 10 s**. O tempo é de 600 passos, sujeito à admissão segura. Testes de sobreposição, expiração nos dois sentidos, falha parcial, ocupação, save, worker e streaming

```sh
node --import ./tools/test-physics.mjs --test tests/voxel-impact.test.mjs tests/voxel-leases.test.mjs games/divina-comedia/tests/selva-sdf-impact.test.mjs
npm test
npm run build
CHROME_BIN=/caminho/chrome SELVA_STREAMED_FAR_ORDINARY=1 SELVA_STABLE_VISUAL_PROPS=1 SELVA_STREAMED_FAR_VOXEL_CASES=temporary,desktop SELVA_SDF_IMPACT=1 SNAP_DIR=./temp/impact node tools/selva-voxel-streamed-far-preview-browser.mjs
node tools/selva-sdf-impact-benchmark.mjs 100
```

### Medidas locais

Windows, Node 24.16.0, seed 234890. Cem amostras por operação, dois aquecimentos e ordem rotativa. Cada caso monta a mesma janela nativa. A referência usa o pincel assinado já existente no mesmo build. Contato de raio 0,5 m, centro de lattice [24,7,31]. O hash dos triângulos do pincel, impacto e lease é idêntico. Medição síncrona de preparo, Rapier, troca e invalidação. Não inclui inicialização, persistência do host, desenho ou worker distante.

| Operação | p50 ms | p95 ms | p99 ms |
| --- | ---: | ---: | ---: |
| Pincel existente | 42,984 | 51,187 | 53,898 |
| Impacto permanente | 42,994 | 49,677 | 52,727 |
| Impacto temporário | 43,363 | 51,502 | 52,851 |
| Restauração | 40,406 | 46,560 | 49,436 |

| Medida de CPU | Inicial | Com lease | Após expiração |
| --- | ---: | ---: | ---: |
| Chunks residentes / totais | 12 / 72 | 12 / 72 | 12 / 72 |
| Triângulos próximos | 6.190 | 6.202 | 6.190 |
| Buffers de geometria em bytes | 668.520 | 669.816 | 668.520 |
| Snapshot UTF-8 em bytes | 17.626 | 17.979 | 17.687 |
| Remalhas acumuladas | 0 | 8 | 16 |
| Cargas próximas na fila ou em voo | 0 | 0 | 0 |

O teste de CPU cobre 17 amostras alteradas e 8 chunks, incluindo halo. O snapshot final retém o recibo para deduplicação. A memória reportada cobre os buffers residentes, sem estimativa de heap ou VRAM. O worker distante é exercitado separadamente no Chrome real com SwiftShader e teto de uma tarefa. O teste de jogo usa o raio autoral de 0,78 m e mira por contato nativo. Verificou altura 3,328125 → 2,575108 → 3,328125 m na prova de CPU e retorno exato do hash SHA-256 `eda8af7519f837374a6b1695123698bae7f36f551994b2373047636f3def0a0a`.

O custo síncrono de uma troca pode ultrapassar os 16,7 ms de um quadro a 60 Hz. Impactos frequentes precisam de medição no equipamento alvo. Os números não estimam FPS. Permanecem fora desta adoção a conversão da campanha clássica, vínculo dos feitiços, simulação térmica, deformação plástica abaixo da ruptura e destruição estrutural.

## Commit 5 — ligação real de Brasa ao terreno editável

A entrada normal **Selva voxel · 24 m (experimental)** expõe um quinto modo,
Brasa (tecla **2**, ou **R** após as quatro ferramentas existentes). O clique
normal lança a Brasa; segurar o botão direito carrega o Meteoro na mesma
autoridade de mana, duração, cooldown e projétil da Divina. No toque, a seleção
de ferramenta também alterna para Brasa e o botão Carregar utiliza o mesmo
input contínuo. A campanha heightfield e as demais prévias não ganham uma
capacidade de escavação silenciosa. Os valores 500 J / 0,20 m e 6.000 J /
0,35 m são parâmetros de autoria, não medições de fogo real e tampouco um
multiplicador do dano visual.

- A região física residente continua limitada a doze chunks. A predição de
  residência apenas reserva uma envolvente espacial, não faz raycast. Cada
  segmento real do projétil requer residência de todo o volume de varredura.
  Fora da região, o projétil é consumido sem contato; o visual distante não
  autoriza edição.
- A varredura de esfera consulta diretamente os mesmos colliders Rapier do
  terreno, sem outro mundo, refit ou tick. O menor TOI determina o contato
  em relação aos objetos sólidos e alvos já existentes. Empate entre chunks
  é estável por ID; o objeto sólido conserva a precedência no empate. A
  posição visual é o centro do projétil, e a testemunha nativa da superfície
  é a entrada física da matéria. O plano horizontal fictício da prévia não
  é usado para contato.
- O envelope pago é escolhido no lançamento, com origem da visita derivada
  da revisão persistente inicial. Somente o terminal real vencedor em
  terreno produz um pacote. A etapa síncrona de projéteis primeiro recolhe
  todos os contatos e só então ordena e entrega o lote; não pode alterar
  a geometria entre varreduras do mesmo tick. O receptor SDF mantém a única
  custódia de recibos e sua quota; duplicata e pacote de visita anterior
  não alteram o terreno. O relógio é o tick efetivamente avançado da prévia
  (pausa e residência que bloqueia o passo não fabricam ticks).
- A matéria, não o feitiço, resolve a remoção. Na Selva natural há terra
  (dry-loam) e pedra (fractured-scree), não areia. O teste CPU usa uma
  Brasa paga em terra e no ponto real de pedra, e um Meteoro pago no mesmo
  contato da pedra. O primeiro mobiliza terra, não pedra, enquanto o
  Meteoro produz uma remoção autorizada de aproximadamente 0,08639 m³ /
  190,06 kg da pedra. Essas são saídas da geometria amostrada, não uma
  receita hardcoded. Alvos, céu, região ausente, trilha protegida, pausa e
  reentrega inválida não podem remover matéria. A campanha normal mantém
  seu comportamento anterior até existir terreno editável homologado.
- O save continua na chave isolada já existente da Selva 24 m. Capturas,
  travessia ida/volta e reabertura verificam a mesma revisão, recibos,
  registro nativo e geometria. Não migra o save da campanha.

Reprodução: npm test; npm run build:divina; e
SELVA_MAGIC_VIDEO=1 node tools/selva-magic-terrain-browser.mjs. O roteiro
abre a entrada normal de produção sem query de laboratório, usa controles
reais do jogador e lê somente HUD/armazenamento. A gravação é opcional.
