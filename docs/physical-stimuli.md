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

Usar physicalStimulusSystem como sistema do mundo. collect(tick) retorna até 64 emissões. receive recebe o pacote normalizado e confirma de modo síncrono com status committed. Repetições idênticas coalescem, versões divergentes do mesmo contato invalidam o lote. Guardar checkpoint com o estado do destino após a fase. Até 4.096 operações por sessão, sem expulsar recibos. Sem capacidade não há mutação. Os emissores de campanha continuam inalterados.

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

Na cena com brush assinado, chamar `impact({revision, stimulus, destinationM?})` após o contato, em coordenadas métricas do mundo voxel. A origem e o destino admitem centros fracionários e passam separadamente pela residência e ocupação. O planejador mede pelo mesmo recorte de seis tetraedros por célula incidente. Limita o raio a três células e testa até dez raios por perna, aceitando somente o que couber no orçamento. Recusa transferência sem depósito, sobreposição das regiões de transporte, remoção cobrada em múltiplos materiais e resposta sem ruptura. Usa a regra mecânica existente do material mais resistente por tetraedro no contato entre camadas. O ledger contabiliza a saída explícita de resíduos da quantização para um ralo externo. Não há estoque infinito nem crédito de preenchimento pelo impacto.

Uma remoção isolada pode voltar imediatamente por `restore({revision, owner: result.ledger.owner})`. O recibo guarda somente as amostras anteriores alteradas e vale até a próxima edição na mesma visita. Não executa a esfera oposta. A transferência publica as duas pernas juntas e não gera esse recibo.

Somente os chunks afetados e o halo das normais são preparados, sem simular ou renderizar no meio da troca. O teto é de 12 residentes e duas cargas simultâneas. O cache distante invalida só as chaves sujas e descarta tickets obsoletos. A proposta e as geometrias anteriores sobrevivem à falha de preparação ou recusa de retirada. Se o próprio backend perder a capacidade de restaurar, a cena se fecha para recarga. O save v1 preserva a geometria. A propriedade duradoura entra na etapa 4.

No jogo normal, escolher **Selva voxel · 24 m (experimental)**, mirar no trecho livre ao sul, pressionar R duas vezes e clicar. A ferramenta Impacto usa o raycast real. A campanha, os feitiços e as duas ferramentas anteriores continuam disponíveis como antes.

Provas desta etapa na seed 234890

- `node --import ./tools/test-physics.mjs --test tests/voxel*.test.mjs tests/physical-stimuli.test.mjs tests/material-response.test.mjs games/divina-comedia/tests/*voxel*.test.mjs games/divina-comedia/tests/selva-sdf-impact.test.mjs` passou em 82 testes. A prova subcelular retirou 0,111135 m³ em quatro chunks e recuperou o hash dos triângulos e a altura do Rapier. Transporte de 177,815801 kg com depósito de 177,080739 kg e ralo de 0,735062 kg. Na Selva o apoio nativo foi de 3,328125 m a 2,575108 m e persistiu na volta e reabertura.
- `npm run build:divina` e `CHROME_BIN=/caminho/chrome SELVA_STREAMED_FAR_ORDINARY=1 SELVA_STABLE_VISUAL_PROPS=1 SELVA_STREAMED_FAR_VOXEL_CASES=desktop SELVA_SDF_IMPACT=1 SNAP_DIR=./temp/impact node tools/selva-voxel-streamed-far-preview-browser.mjs`. Chrome 159 com SwiftShader, entrada por teclado, edição, saída, volta e recarga com worker novo. Sem objetos distantes duplicados ou obsoletos e sem escrita no save da campanha.
