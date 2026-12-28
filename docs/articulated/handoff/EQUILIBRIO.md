# Equilíbrio antes da queda

Piloto optativo, humanoide com dois pés. Código [e33c735](https://github.com/pytsx/Travessia/commit/e33c7350ca0abae3039df7cf65d3f8381d2edc2b) sobre [b1d82ff](https://github.com/pytsx/Travessia/commit/b1d82ff32bb71abc3eb5ba355e0aa6a7b4e90237). A árvore de partida contém a [#341](https://github.com/pytsx/Travessia/pull/341) com o mesmo blob de `response.js`, `e64656e9a33ff3a6ee8ff557a407083de7c2c0be`. Os SHAs anteriores em [HANDOFF](../HANDOFF.md), [reprodução](REPRODUCAO.md) e [combate](COMBATE.md) identificam provas históricas.

## Usar sem alterar o jogo

1. Em Corpo inteiro → NPC físico → controle livre, selecione **Equilíbrio experimental**. O editor recomeça a tomada. Salve no projeto, reabra e exporte o HTML. O botão do player permite repetir A e B. W/S andam, A/D giram, espaço aplica o impacto.
2. Durante a reprodução, segure a pele visível e arraste. Ajuste o limite de 20 a 300 N. Solte para retirar a força. O arraste é ao vivo. O documento guarda a opção e os comandos discretos. Para repetir uma tração prescrita, use o ensaio abaixo.
3. O contrato anterior continua válido. A única chave nova na raiz do documento é `preventive?: boolean`. No código, `createIntentBody` recebe `preventive:true` e opcionalmente `grip(point,handle)`. A opção interna `'observe'` instrumenta o controle anterior e habilita o mesmo ponto de tração para comparação. Esse valor textual não é admitido em JSON. A nova opção exige perfil de contato seco. Nenhuma ativação no jogo.

Para uma exportação externa, extraia só o bloco inerte. Execute em um checkout confiável. O trecho grava um arquivo novo, recusa múltiplos blocos literais válidos e passa o objeto pelo compilador. Não abra o HTML externo no navegador. Não inclua o arquivo, o perfil ou as saídas locais no Git.

```js
// Executar como arquivo .mjs na raiz, passando origem e destino como argumentos.
import { readFileSync, writeFileSync } from 'node:fs'
import { compileNpc } from './studio/body-npc.js'
const text = readFileSync(process.argv[2], 'utf8')
const blocks = [...text.matchAll(/<script type="application\/json" id="travessia-npc">\s*(\{[^<]*\})\s*<\/script>/g)]
if (blocks.length !== 1) throw Error('Documento ambíguo')
const doc = JSON.parse(blocks[0][1])
compileNpc(doc)
writeFileSync(process.argv[3], JSON.stringify(doc), { flag: 'wx' })
```

## O que muda na física

- **Antes da posse física.** Em [intent](../../../engine/src/articulation/intent.js), o caminho leve da #341 continua disponível. Quando o deslocamento adicional supera a folga cinemática, [capture](../../../engine/src/articulation/capture.js) consulta os apoios do IK. Aproxima a captura por `ξ = c + τv`, `τ = √(h/g)`, inclui o momento de uma pancada fora do centro e projeta a componente divergente até o toque previsto. Avalia a distribuição entre os pés, comprimento e largura da sola, aderência no plano local, orçamento do tornozelo, inércia aproximada da perna, tempo de aceleração e frenagem, espaço entre canelas, alcance e desnível. As quatro iterações estimam tempo e posição juntos.
- **Passo.** [stride-contacts](../../../engine/src/articulation/stride-contacts.js) usa a mesma busca de superfície, cantos, elevação, troca de carga e aterrissagem da marcha. A correção não pode ser reescrita pela parada no meio do voo. O KCC consome `J/m` uma vez. [support](../../../engine/src/articulation/support.js) distribui o desvio por quadril, tronco e braços livres antes do IK e da autocolisão. O tempo pendular regula o início e o fim da inclinação. Uma passada cinemática bem-sucedida exige descarregar e replantar o pé escolhido. O peso de um pé no IK é uma estimativa geométrica. Não existe leitura de reação nessa etapa.
- **Posse física.** Sem solução admissível, o impulso original segue para a única lease Rapier. O controlador físico pode estabilizar, proteger ou cair. O previsor de passo não interrompe outra passada em voo e não planeja múltiplos passos à frente. A perna nativa ainda tem dobradiças. A estratégia omnidirecional pertence ao nível KCC/IK. O antigo ensaio de 18 ticks em `tryStep` sobrevive no caminho de contingência. Os critérios de perda, repouso, espaço livre, estabilidade por 12 ticks, oito segundos e `probeAdoption` continuam valendo.
- **Puxão.** [body-pull](../../../studio/body-pull.js) intersecta a malha, escolhe o segmento mais próximo e mantém um plano de interação. [dynamics](../../../engine/src/articulation/dynamics.js) transforma o ponto para o espaço local uma vez. Cada passo usa a posição e a velocidade atuais desse ponto, mola de 480 N/m e amortecimento `2√(km)` com massa do segmento. Limita a norma e aplica `F Δt` no ponto, uma vez. A primeira parcela inicia a reação e as demais não reiniciam o reflexo. `model.pull({segment,point,target,limit})`, depois atualizações sem `point`, finalmente `model.pull(null)`. O gesto inibe a adoção enquanto ativo. O teste verifica que não sobra comando depois da soltura.
- **Transferência.** [response](../../../engine/src/articulation/response.js) compara a reação normal anterior com a carga solicitada. Ajusta as metas limitadas de tornozelo, joelho, quadril, coluna e ombro. A assistência angular original atua diretamente na raiz e no tórax, separada do PD. A retirada gradual considera a projeção do momento disponível na direção do comando. Na subida depende de apoio bilateral, reserva positiva e progresso de extensão. O máximo não foi ampliado. O controlador ainda usa essa assistência e a sequência de referência de subida. Não há impulso vertical adicional.
- **Borda.** Uma saída de `transfer` pode ser recusa do volume varrido antes do timeout. Na preparação ventral, o desnível entre o chão sob a raiz e cada pé informa quanto desenrolar o tornozelo ao recolher. A correção de inclinação usa `atan2(desnível, comprimento da canela)` e cede durante a extensão. Abaixo do raio do pé, ou quando a razão entre desnível e comprimento excede a aderência conservadora, conserva a estratégia anterior. Sondar a superfície não autoriza declarar apoio. Nenhuma varredura foi removida.
- **Saída lateral.** No retorno à marcha, a ordem de recolocar os pés podia levar a canela de trás através da perna fixa. O planejador examina o tornozelo de destino, o tornozelo fixo e os dois raios de canela. Se o corredor estiver ocupado, libera primeiro a outra perna quando houver espaço.

## Medição e aproximações

| Sinal | Interpretação |
|---|---|
| `frame.balance.patches` | Cada ponto externo vem do mesmo índice geométrico para posição, distância ≤ 2 mm e impulso normal positivo. Considera a orientação do manifold. Usa o menor μ dos contatos do solver no manifold. `normalN = ns / Δt` é a média do passo. `slip` é velocidade tangencial do ponto no mundo, adequada a superfícies fixas. |
| `linear, angular, kinetic, potential` | Em [centroidal](../../../engine/src/articulation/centroidal.js), soma por segmento com COM mundial, massa, velocidades e inércia principal orientada. `H = Σ[(r−c) × m(v−V) + R I Rᵀ ω]`. Energia gravitacional depende da origem. Variação de energia inclui atrito, amortecimento, motores e ação externa. |
| `pressure, load` | Centro ponderado pela parcela vertical das reações normais de solas, joelhos, palmas e cotovelos. Em planos distintos não há um CoP horizontal único. `frame.base.pressure` continua sendo a construção geométrica histórica. |
| `request, scale, deficit, residual, delivery` | Seis varreduras projetam demandas de força e momento em cones unilaterais 3D independentes. Somam os momentos de todos os pontos antes de limitar cada junta da cadeia. O resultado orienta metas. Não injeta forças no mundo. É uma aproximação, sem certificado de viabilidade dinâmica. |
| `reserve` e `margin` | A primeira mede alcance na direção de deriva, por plano. A segunda mantém a margem horizontal histórica do host. Ambas podem ser nulas. A margem mostrada no vídeo é a histórica. |
| `jointDemand, stanceNm, assistNm, pullN` | Respectivamente soma dos módulos das demandas PD, comando externo de equilíbrio, comando externo de subida e força prescrita pelo cursor. Nenhum é torque efetivo medido do solver. Rapier JS 0.19.3 não fornece aqui impulso tangencial padrão confiável. A projeção no cone é estimativa, inclusive quando os acessores tangenciais devolvem zero. |

O projeto se apoia em [SIMBICON](https://www.cs.ubc.ca/~van/papers/simbicon.htm), [Pratt et al., captura](https://www.ambarish.com/paper/Pratt_Goswami_Humanoids2006.pdf), [Wensing e Orin, dinâmica centroidal](https://www.mit.edu/~pwensing/Papers/WensingOrin16-IJHR.pdf), [Caron et al., multicontato](https://arxiv.org/abs/1510.03232). As aproximações acima são próprias deste piloto.

## Repetir e interpretar

Node 24.16.0, dependências do lockfile, dt de 1/60 s. Da raiz, abra os documentos em [REPRODUCAO](REPRODUCAO.md) para os controles de referência. Um diretório de saída armazena um JSONL por tomada.

```sh
npm ci
node -e "require('node:fs').mkdirSync('dist',{recursive:true})"
node --import ./tools/test-physics.mjs --test tests/articulated-balance.test.mjs
node tools/body-load-audit.mjs dist/ref --support > dist/ref.json
node tools/body-load-audit.mjs dist/piloto --support --preventive > dist/piloto.json
node tools/body-balance-audit.mjs dist/balanco > dist/balanco.jsonl
node tools/body-bank-audit.mjs
npm test
```

O último argumento opcional de [body-balance-audit](../../../tools/body-balance-audit.mjs) é um arquivo JSON local de controle livre. O ensaio recebe o JSON, nunca um HTML. A é a política anterior instrumentada. B ativa o piloto. Um arraste é aplicado pelos mesmos pontos de entrada dos dois lados. Os tempos abrangem `sim.advance` por ator, sem a leitura posterior de pele, serialização ou GPU. Em cada amostra de deslizamento acompanhe o mesmo vértice indexado, peso ≥ 0,6 no pé ou ponta, distância ao plano < 4 mm nos dois passos. Separe `kccSlip` de `rapierSlip` e confira o denominador. Sem lease, energia e momento de Rapier ficam nulos.

### Resultados observados

As matrizes usam o humanoide masculino, sem seed aleatória no Studio. Os sete testes de [articulated-balance](../../../tests/articulated-balance.test.mjs) passaram no código publicado. O resumo da política desligada conferido com a #341 tem SHA-256 `6294656363fd08a9b58ce29897272b524cd5c434a0f11fed110aa6b5d03d33dd`. Com o piloto ligado, o resumo das 46 em PowerShell tem SHA-256 `659ea7a8046251aca59ba0a188f0828ee86de78a7b9fb8f18811d8cdf6e03875`. Compare campos se variar a codificação ou a quebra de linha.

| 46 tomadas | Referência | Piloto |
|---|---:|---:|
| Retornos em 31 trajetórias com posse nativa | 31 | 31 |
| M1 / M2 / M3 | 8 / 6 / 8 | 8 / 6 / 8 |
| Falhas de apoio totais / após a transição | 10 / 0 | 10 / 0 |
| Leituras de cruzamento após a transição | 2 | 0 |
| Pico de penetração do solver | 20,194 mm | 20,194 mm |
| Pico de sobreposição dos volumes de perna no Rapier | 15,186 mm | 15,244 mm |
| Passos Rapier com sobreposição > 0,01 mm | 4.426 | 4.409 |
| 15 trajetórias apenas KCC, falhas / cruzamentos | 0 / 0 | 0 / 0 |
| Maior p99 de deslizamento KCC nessas 15 | 0,008 mm | 0,008 mm |

O pico das pernas piorou em 0,058 mm em `slope-0-100`. Em `ledge-0-0-145` o aumento local foi de 2,509 mm. Não confundir o envelope cápsula/cápsula com interseção da pele visível. A nova política altera tempos de recuperação. A referência desligada continua necessária para comparação.

A série exploratória usa 1.000 passos por condição. A rodada ampla ocorreu imediatamente antes do último veto de aderência da canela. Repetimos os quatro testes de degrau afetáveis pelo veto e as 46 tomadas depois dele. A tabela a seguir conta casos sem entrar em `falling`. Cada célula corresponde a um golpe na pelve em t40, em repouso, nos azimutes 0°, 90°, 180° e −45°.

| Impulso | Referência | Piloto | Passos corretivos com descarga e novo contato em B |
|---|---:|---:|---:|
| 18 N·s | 4/4 | 4/4 | 0 |
| 37 N·s | 1/4 | 4/4 | 3 |
| 48 N·s | 1/4 | 4/4 | 4 |
| 95 N·s | 0/4 | 0/4 | 0 |

Os quatro casos de 95 N·s retornaram ao KCC em B, em 357, 498, 440 e 348. São quedas observadas, sem prova de impossibilidade de outra estratégia. Os sete passos corretivos pertencem ao nível cinemático, com zero falta de apoio e zero sobreposição de perna observada depois da pancada nessa amostra. A margem pode ficar negativa durante o voo de um pé.

- **Atrito.** No plano e na rampa de 10°, 48 N·s em t40. Com o perfil de atrito 0,95, a solução B deu um passo em ambos. Com 0,15, recusou o passo, caiu e recuperou nos dois. O ensaio varia o perfil de todos os segmentos, enquanto a superfície fica fixa. Os valores do perfil não são o μ combinado do solver.
- **Degraus.** Marcha em t1, parada em t52, 48 N·s em t97. Com 0,95, a varredura recusava a continuação durante a extensão em A. B voltou em 638. Com 0,15, a tentativa sem o veto elevou o p99 de deslizamento da pele na fase nativa de 8,03 para 21,79 mm/passo. A velocidade tangencial pontual da sola na extensão chegou a 1,47 m/s. Com o veto, 6,95 mm/passo e retorno em 476. Trocando os perfis mecânicos [areia e cascalho fraturado](../../../engine/src/physical-materials.js) entre os dois degraus, A ficou sem retorno nos dois sentidos, B voltou em 665 e 653. São superfícies rígidas com atrito e restituição distintos. Não há simulação de afundamento granular.
- **Puxões.** Ponto médio inicial, t40–63, alvo percorrendo 1 m em 24 passos, soltura em 64. Tórax +Z a até 75 N, braço esquerdo +X a até 160 N e mão direita na diagonal −X/−Z a até 300 N. Em B houve respectivamente queda e retorno em 418, equilíbrio sem queda com retorno em 98 e queda com retorno em 642. Na tração no braço o pico de sobreposição após o início foi de 75,21 para 0,89 mm. Ainda houve uma leitura KCC sem pé confirmado na transição em cada versão. A mão direita teve piora de p99 de deslizamento nativo de 2,56 para 4,67 mm/passo.
- **Ablação.** Retirar amplamente o momento direto e substituir a resposta nativa em bloco perdeu recuperações, incluindo `slope-0-172.75`. A revisão preserva a contingência da #341. Ainda falta demonstrar menor trabalho externo líquido em condições pareadas com a mesma duração e desfecho.

### Aqueronte e limites da prova

O host de referência está na [#335](https://github.com/pytsx/Travessia/tree/9655c621ca7805995ed2d54e9bbdc7418ca64d69), com a [#321](https://github.com/pytsx/Travessia/pull/321). Em um segundo checkout descartável preserve o adaptador de intenção daquela frente, que recebe `resolveMove` e `impactFirst`. Copie desta revisão somente os seguintes módulos da pasta `engine/src/articulation`, `controller.js`, `dynamics.js`, `response.js`, `centroidal.js`, `capture.js`, `support.js`, `stride-contacts.js`, `fluid.js` e `aquatic-recovery.js`. Nesse adaptador exclusivo do ensaio, passe `preventive:true` junto de `explicitHandoff:true` na criação de `createArticulatedBody`. Isso mede o controle em posse física e a devolução real ao jogo. O planejador preventivo do KCC do Studio não está instalado no jogo. Não copie o adaptador de teste para a main.

```powershell
node tools/build.mjs --test --voice-fixture divina-comedia
$env:SNAP_DIR='dist/campaign'
node games/divina-comedia/tests/dizimo-bridge-acquisition-diagnostic.mjs
$env:DIZIMO_PILOT_ONLY='1'
foreach ($case in 'drySame','drySeed','lateDrySame') {
  $env:DIZIMO_CASE=$case
  $env:SNAP_DIR="dist/$case"
  node games/divina-comedia/tests/dizimo-brasa-browser.mjs
}
```

Use o Chrome conforme a ficha. No teste de Modo livre confira o seletor de cenário na cópia do teste da #335. As variações de espera e posição do observador são entradas de teste. Confira um projétil, impulso aceito uma vez, HP 90 → 54, zero KCC durante a posse, 14 juntas, uma adoção aceita, nenhuma junta restante e novo movimento acima de 0,1 m/s.

| Caso seco, retorno / movimento | #341 histórica | Piloto antes do veto de baixa aderência |
|---|---:|---:|
| Campanha pela ponte | 444 / 493 | 447 / 496 |
| drySame | 357 / 406 | 356 / 405 |
| drySeed | 461 / 510 | 463 / 512 |
| lateDrySame | 445 / 494 | 445 / 494 |

Na primeira iteração da correção de borda, 17/17 no navegador incluindo as 13 variações. Após a última restrição de aderência, 8/8 aquisições gravadas da campanha e das variações secas chegaram a `controlled` no replay nativo local. Esse replay termina antes da adoção. A execução integral do navegador nessa última árvore e o desfecho da suíte geral ficaram sem confirmação após interrupção do ambiente. A matriz de relevo de referência manteve 505, 555, 566 nos secos e zero retorno no trajeto com água.

O ensaio instrumentado em Node de uma tração no braço, durante a correção da ordem de apoio, mediu p50/p95/p99 de 0,659/2,997/7,754 ms em uma janela curta de 175 passos. No navegador em `drySeed`, antes do veto de aderência, a etapa física do host registrou p95 de 5,6 ms e máximo de 53,7 ms com outras provas concorrentes. São observações de diagnóstico em versões intermediárias. Ainda não há aceite de orçamento ou de execução simultânea de vários atores na revisão publicada.

### Próxima revisão

1. Repetir o navegador no SHA candidato e anexar os recibos com data, builds e tempo p50/p95/p99 sem outras cargas. Não usar tempo do SwiftShader para inferir FPS de hardware.
2. Inspecionar `ledge-0-0-145`, `slope-0-100` e o puxão da mão direita por ponto de pele, fase e distribuição normal. Exigir os mesmos retornos, sem aumento de pico por par e sem ampliar a permissão do KCC.
3. Comparar um passo já em voo interrompido por força com uma alternativa de replanejamento restrita ao tempo e alcance ainda disponíveis. Medir controle sem queda, custo de assistência e falta de apoio separadamente. O piloto não garante equilíbrio de toda postura, nem substitui a política aquática.
