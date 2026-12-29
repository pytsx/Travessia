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
