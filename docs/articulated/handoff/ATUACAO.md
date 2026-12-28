# Atuação articular e proteção por membro

**Decisão de 28/12/2026 · manter o controle anterior.** Há ganho localizado na bancada e no impacto oblíquo. A redução da assistência da postura derrubou o corpo em dois casos antes recuperáveis. O alcance antecipado às vezes aumenta a primeira carga na cabeça. O estudo B é uma comparação de hipóteses no motor atual. Não recebe o novo atuador de A. Os marcos C e D continuam bloqueados.

[Execução e unidades](../../../tools/actuation/README.md) · [Resultados compactos](ATUACAO.json) · [46 tomadas](REPRODUCAO.md) · [Histórico de combate](COMBATE.md) · [Campanha](CAMPAIGN-SEEK.md)

## Base e autoridade

- Base verificada no início e no fim do estudo em `77144ce5dd7d3d15293385649e699d5dccd8921f`. A [#341](https://github.com/pytsx/Travessia/pull/341), integrada em `70661918c28a213f8b0a184384a8f331bd496c02`, já detecta solas juntas atrás do CM e permite rever o apoio na recuperação. Mantida. O host compartilhado publica a posse após o passo do mundo.
- A [#347](https://github.com/pytsx/Travessia/blob/fe140a2c7ae7e77e0e782d2fde95e2fb2f99dccf/docs/articulated/handoff/EQUILIBRIO.md) permanece uma linha separada. Reutilizei as leituras centroidais e normais. O passo preventivo dessa versão usa o planejador de locomoção e IK durante a posse KCC. Não é prova de uma passada gerada por torques.
- A [#352](https://github.com/pytsx/Travessia/blob/043729c7a88e144d12dd3e96a1b7acb2fbb1be4f/docs/articulated/handoff/TORQUES.md) é um controle negativo histórico. Houve passo nativo a 37 N·s, mas o melhor resultado sem assistência evitou 5 de 16 quedas contra 12 de 16. No oblíquo houve 42.406,49 J e erro de âncora de 713,02 mm. Retirando apenas o auxílio na subida a Divina passou de 2/2 para 0/2. Não importei seu resolvedor ou suas dependências. A comparação atual reutiliza a entrada oblíqua. Não executa o QP novamente.

### Onde procurar a aparência ensaiada

1. No KCC, a intenção e o catálogo orientam locomoção, IK e gestos. Não atribuir força a alvos IK. A aquisição conserva o contrato anterior de velocidade e não demonstra conservação integral de momento na transição entre representações. A nova política não escreve no rig, em velocidades ou em transformações. Nada muda no host, nas câmeras, nos documentos ou no catálogo.
2. Em [dynamics.js](../../../engine/src/articulation/dynamics.js), `tryStep` escolhe o primeiro apoio elegível à frente ou atrás. O ramo de dobradiças tem meta senoidal de 18 ticks, com amplitudes de 0,31 e 0,42 rad. A existência desse ramo não demonstra descarga ou recarga, nem que o quadril esférico recebeu essa meta. A postura aplica ainda impulso angular externo. Esse auxílio e a ação interna das juntas podem trabalhar simultaneamente.
3. Em [response.js](../../../engine/src/articulation/response.js), margem abaixo de −0,115 vezes a escala, tilt acima de 0,36 rad ou estado de queda podem confirmar perda da base. O controle combina cargas e condições de pose com tempos mínimos de 0,35, 0,52 e 0,69 s na progressão de subida. A orientação usa metas por fase. A assistência de subida divide torque direto entre tronco (45%) e raiz (55%). São mecanismos verificados no código. A contribuição visual individual de cada cronômetro não foi isolada.
4. O modo normal continua com um passo compartilhado. O gancho interno opcional `motorStudy` é fornecido na aquisição de uma posse de teste. Não é serializado. [cooperation.js](../../../engine/src/articulation/cooperation.js) consome o último estado publicado, arbitra **somente** o alcance sobre a intenção protetora de ombro e manda um único alvo por eixo a `driveAxis`. A mão ou antebraço com carga veta o alcance no ar. Um segundo comando no mesmo eixo no mesmo ciclo lança erro. A cobertura do árbitro está limitada à anatomia com `contactTransfer`. O alcance permanece condicionado à fase legada de proteção.
5. O canal `send` separa `impact`, `stance-root`, `stance-partner`, `rise-root`, `rise-trunk`, `legacy-turn` e `legacy-lift`. Os dois últimos distinguem o segmento pelo id. Medir também a postura, mesmo quando o painel de subida indica zero. O impulso externo fora do CM tem contribuição angular pelo braço de alavanca. Os registros guardam soma vetorial e soma das magnitudes, por origem e por classe. Não adicionar novamente a parcela direta ao total angular. O caminho de fluidos e o KCC não estão instrumentados como se fossem cargas das juntas.

## A · O que a junta realmente fez

[Ensaio controlado](../../../tools/actuation/bench.mjs) no Rapier JS 0.19.3, 60 Hz, oito iterações, 120 passos observados por tomada. Dois corpos dinâmicos de 1 kg com centros coincidentes no pivô, inércias isotrópicas de 0,105 e 0,042 kg·m² multiplicadas por 0,5, 1 ou 2. Sem gravidade ou arrasto. Base girada, sinais opostos, três eixos simultâneos, amortecimento, limite, liberação e contato. Só a ponta sem massa da segunda haste toca o piso sem atrito. O torque líquido médio transmitido à haste é −ΔH da base dividido pelo passo, no referencial inicial do passo. No batente inclui a restrição. Não extrapolar esse método para o ombro com tronco, gravidade e múltiplos contatos.

[recruitment.js](../../../engine/src/articulation/recruitment.js) usa a inércia reduzida, ativação de primeira ordem (40 ms, hipótese de bancada), K limitado por I/T², D até 2√(IK), ambos também sujeitos ao perfil. O orçamento limita a soma das magnitudes solicitadas por mola e amortecedor. Não garante teto de torque no solver. O freio reduz o trabalho positivo próximo ao contato previsto por distância e velocidade de fechamento. A coordenada usa duas vezes o arco seno da componente do quaternion de sinal normalizado. Não se empilha uma segunda integração implícita sobre o motor ForceBased.

| Grandeza com inércia nominal | Dobradiça anterior → piloto | Esférica anterior → piloto |
|---|---:|---:|
| Torque inicial efetivo sem contato, N·m | 13,54 → 5,76 | 20,98 → 5,76 |
| Energia cinética máxima do pulso, J | 3,06 → 2,52 | 4,32 → 3,08 |
| Primeiro tick a 90% da meta | 11 → 11 | 10 → 11 |
| Penetração máxima da ponta, mm | 35,21 → 1,38 | 18,73 → 1,38 |
| Primeira carga de contato, tick | 4 → 16 | 3 → 16 |

Apenas ativar gradualmente piorou a esférica de 18,73 para 24,21 mm. A frenagem corrigiu esse pico ao custo de atrasar o contato. Em duas escalas o erro de âncora aumentou, mesmo abaixo de 0,02 mm. São razões para não transferir o freio automaticamente aos braços. As 90 execuções passaram nas verificações internas, incluindo deriva de momento angular total em voo inferior a 2×10⁻⁵ N·m·s e dissipação monotônica no amortecimento.

**Liberação.** Configurar K e D em zero freou a velocidade relativa de 5 rad/s para praticamente zero em um passo, com −9 N·m efetivos na escala nominal. Sem motor, ou com resistência residual I×2⁻²³/dt, continuou em aproximadamente 5 rad/s. Não houve nenhum comando com os dois coeficientes zerados nas tomadas corporais instrumentadas. A anomalia de bancada não explica por si a rigidez do personagem.

## B · Comparação física sem mudar a anatomia por padrão

Humanoide masculino do Studio, malha nativa e perfil ajustado, 1/60 s, sem seed aleatória. O roteiro fixa força, ponto, rumo e ordem. Aos 40 ticks entra o impulso, com ou sem marcha a 1,55 m/s iniciada em t1. Nos degraus há marcha em t1, parada em t52, impacto em t97. Cada tomada CPU vai até t999, com liberação de corpos e juntas. Cada variante tem 21 tomadas, todas com posse física e um impacto. Uma ausência de queda conta apenas quando o estado `falling` não foi registrado. Retornos incluem os casos que se equilibraram sem cair.

| Variante | Sem queda | Retorno KCC | Σ magnitudes de auxílio direto em N·m·s | Pico de penetração em mm |
|---|---:|---:|---:|---:|
| observe · referência com leitura | 2 | 21 | 10.946,95 | 12,98 |
| reach · ombros rumo à previsão de impacto | 2 | 18 | 12.551,38 | 18,50 |
| load · postura escalada pela reação validada da sola | 0 | 20 | 12.234,01 | 14,05 |
| combine · alcance e postura | 0 | 19 | 12.281,07 | 16,17 |
| catch · alcance limitado pelo tempo de queda | 2 | 21 | 11.969,55 | 32,52 |
| rescue · alcance se a previsão da mão for tardia | 2 | 21 | 10.968,95 | 12,98 |
| observe com sola convexa | 1 | 18 | 14.221,46 | 19,27 |
| combine com sola convexa | 1 | 18 | 14.139,30 | 15,79 |

A soma de magnitudes é exposição acumulada, não trabalho mecânico. Varia com a duração da recuperação. Reduzir o gasto de postura em `combine` de cerca de 610 para 245 N·m·s aumentou o gasto global. Só `load` já derruba o corpo em 18 N·s frontais e em 48 N·s laterais. Só `reach` preserva ambas as defesas, porém perde os dois retornos em degraus e o retorno oblíquo em marcha no declive. O melhor resultado não é escolher retrospectivamente uma variante para cada entrada.

### O que observar no filme

- 0–8,75 s, 100 N·s no ombro direito, controle e `combine`. A primeira leitura que usava o primeiro plano da sola para todos os pontos dava mão t67, cabeça t105. A leitura corrigida por contato mudou para mão t142 e cabeça t107. Controle t170 e t136. A vantagem aparente de proteger primeiro não sobreviveu. A soma normal na cabeça nos primeiros cinco ticks cai de 14,29 para 7,55 N·s, mas o contato acontece antes. Não inferir segurança ou naturalidade a partir de um único pico.
- 8,75–11,2 s, mesmo impulso no peito. No ensaio CPU o azimute da raiz a 60° de inclinação muda de −1,36° no peito para +39,05° no ombro no controle, apesar de ambas as entradas serem +Z. Esse indicador não é a direção final de repouso.
- 11,2–18,4 s, ombro a 48 N·s em marcha com `reach`. No navegador em t85 há 390 N verticais brutos nas mãos do piloto. A cabeça chega ao solo no t108 em vez do t76, mas o impulso inicial de cinco ticks sobe de 0,46 para 9,82 N·s. O atraso isolado é enganoso.
- 18,4–21,05 s, pelve a −45°, 48 N·s, com `reach`. Houve 36 ticks de alcance junto de reação de sola com testemunho da pele antes da queda. Na CPU a energia de pico foi 245,67 → 236,43 J, erro de âncora 1,76 → 0,44 mm, penetração 6,65 → 5,19 mm, p99 de escorregamento local 6,19 → 2,62 mm/tick, auxílio 537,11 → 471,19 N·m·s. Retorno t365 → t410. As duas versões caíram. Nenhuma explosão como na #352.
- 21,05–22,7 s, o controle se recompõe e `combine` cai de lado. Depois, nos degraus, o `catch` volta ao KCC enquanto o controle está em repouso no t657 do filme. O mesmo protocolo na CPU retorna em t514 e t489. São execuções diferentes. Não usar a curva de um rig carregado em Node para descrever os frames do Studio otimizado. A câmera é a da referência nas duas metades, o que pode recortar o topo da cabeça quando uma versão já está de pé.

### Percepção e limite da sola

[centroidal.js](../../../engine/src/articulation/centroidal.js) calcula momento orbital e de rotação com massas, velocidades, inércias principais e orientação reais. Cada reação registra segmento, ponto 3D, normal, separação de até 2 mm, impulso positivo no mesmo índice geométrico e coeficiente conservador do manifold. Impulso normal dividido pelo passo dá a reação média bruta. A projeção vertical é somada por mão ou pé independentemente da altura. O atrito do solver não é uma medição de força tangencial. A margem horizontal legada continua sendo uma aproximação. Não se provou viabilidade de todo o conjunto de forças e momentos.

A testemunha usa os vértices indexados da maior malha vinculada ao esqueleto com peso de pelo menos 0,6 no pé ou ponta. Mede a menor distância orientada ao plano local do ponto no colisor. Uma divergência de 4 mm ou mais exclui aquele ponto do diagnóstico de suporte. É um teste de concordância entre pele e caixa, não uma prova de aderência ou de que o vértice está sobre a mesma face finita do degrau. Em 4.441 de 6.282 ticks de referência com reação ascendente de sola não sobrou suporte de pé por esse teste. A envoltória convexa na aquisição, com massa e inércia da caixa conservadas, reduziu para 781 de 8.031, mas perdeu três retornos e elevou o pior p99 local de 15,63 para 17,81 mm/tick. Não promover essa geometria.

O nível geral continua na intenção e locomoção. A posse ativa usa os 15 segmentos e 14 juntas do rig. A leitura cara de pele entra só na coleta ou no teste de carga. Palmas e antebraços carregados devolvem um veto local à proteção, e os apoios continuam chegando à recuperação anterior. Não há malha de dedos física, troca de esqueleto, simulação distante adicional ou novo sistema global de LOD.

## Regressão, exportação e Divina

- 80 testes focados passaram. O modo normal reproduziu os 46 registros anteriores, 15 sem posse dinâmica e 31 com retorno, incluindo 8 originais, 6 de marcha e 8 de degraus. A auditoria antes e depois tem o mesmo SHA-256 `6294656363fd08a9b58ce29897272b524cd5c434a0f11fed110aa6b5d03d33dd`. No checkout de pesquisa da #352 com o piloto histórico #347 preservado, os sete testes específicos passaram e a matriz com `--preventive` teve 46 registros e 31 retornos, SHA-256 `659ea7a8046251aca59ba0a188f0828ee86de78a7b9fb8f18811d8cdf6e03875`. Os hashes são das saídas capturadas localmente. As variantes novas não receberam certificação das 46 tomadas.
- Studio e HTML, controle e `catch`. Abrir o documento, caminhar t15–140, virar t172–262, caminhar t304–450 e aplicar 100 N·s a 0° no ombro esquerdo em t484 nos dois degraus. Salvar e reabrir o projeto. Nos ticks 88, 160, 222, 346, 520, 555, 735 e 1000 o painel exportado coincidiu com o respectivo editor. Um novo impulso por espaço disparou Rapier. Esse teste verifica reprodução, não identidade de cada vértice. A exportação normal foi a da base, a experimental inclui só a seleção local de `catch`. Não se executou HTML importado.

| Aqueronte, lança uma Brasa | Retorno controle → catch | Marcha controle → catch | Auxílio angular direto acumulado, N·m·s |
|---|---:|---:|---:|
| Livre 234891, drySame | 357 → 443 | 406 → 492 | 564,87 → 824,81 |
| Livre 234898, drySeed | 461 → 460 | 510 → 509 | 865,32 → 952,03 |
| Livre 234891, lateDrySame | 445 → 444 | 494 → 493 | 810,35 → 843,69 |
| Campanha 234891, ponte e id 100 | 444 → 395 | 493 → 444 | 610,39 → 650,77 |

São três disparos reproduzidos em cenários de modo livre e um de campanha no navegador. Em cada cena, controle sem observador, observador e `catch`. Mesma entrada em cada trio, profundidade zero, HP 90 → 54, uma adoção aceita, nenhuma chamada KCC durante a posse e marcha posterior. Os registros de controle sem e com observador coincidiram em posição, HP, orientação quando disponível, posse, juntas, retorno e chamadas KCC. O resultado mais rápido na ponte ainda consome mais ajuda. A campanha começa em um checkpoint de Selva, atravessa a ponte e isola o guarda após o encontro. A rota de campanha e a aquisição foram testadas com as regras do jogo.

Dois resultados negativos ficam separados. A rota de `dizimo-bridge-browser.mjs` gastou mana mas não acertou o guarda, HP 90 e zero posse dinâmica. A rota de `dizimo-bridge-acquisition-diagnostic.mjs` acertou, porém o observador antigo lia o recibo em `step`, antes da publicação em `after`. A cópia de teste em [campaign.mjs](../../../tools/actuation/campaign.mjs) transfere somente a leitura pendente para depois da publicação. As asserções originais passaram nos três modos dessa rota. Não se alterou o host.

### Custo em Chrome 159.0.8154.113 com SwiftShader

Tempos de CPU em ms por mundo, p95 / p99, 24 passos de aquecimento e 240 medidos. Um mundo com corpos já adquiridos, atualização de esqueletos e quadro oblíquo. A coluna com desenho inclui submissão em 1280 × 720 em outra execução. Não mede espera da GPU nem a lógica completa da Divina. Dispersão alta, em particular com oito personagens.

| Ativos | Postura e física, controle | Postura e física, catch | Com desenho, controle | Com desenho, catch |
|---|---:|---:|---:|---:|
| 1 | 0,9 / 1,8 | 0,8 / 1,2 | 1,5 / 3,2 | 1,1 / 1,5 |
| 4 | 3,5 / 3,9 | 3,2 / 4,2 | 2,8 / 3,9 | 3,5 / 4,6 |
| 8 | 6,8 / 7,2 | 7,2 / 8,1 | 4,9 / 7,5 | 10,5 / 16,2 |

Com oito, 120 corpos e 112 juntas, a nona admissão era inviável. Os contadores voltaram a zero. O p95 amortizado de física e pose por ator foi 0,85 → 0,90 ms nessa carga. Não há prova de margem suficiente para ativação global.

## Próximo passo e fontes

Primeiro medir a sola no mesmo triângulo finito do apoio, comparar ponto do colisor e superfície do ambiente e medir a deriva tangencial do mesmo vértice. Validar esse sensor sem fechar a malha de controle. Só depois testar se uma mão consegue receber carga sem tirar a base das pernas. Manter o mesmo impulso oblíquo, o lateral que não derruba e os degraus. Interromper se houver nova perda de equilíbrio, piora de contato, ganho de assistência total ou regressão visual. Para crédito de passo exigir descarga, deslocamento e recarga nativos do mesmo pé. Não se credita um passo corretivo novo neste estudo.

Para recuperação, reavaliar em cada amostra a direção do momento e a distância dos apoios à massa. Uma mão só entra no conjunto de sustentação após receber impulso normal. Comparar a capacidade de transferência de carga para cada combinação alcançável de mãos, joelhos e solas antes de liberar um contato. Se a margem não melhorar, tentar outra combinação que ainda suporte o corpo. Sem base viável, deixar escorregar, acomodar ou repousar. Manter o tempo limite e o aceite do host. Água, outras anatomias, dedos ativos e C/D continuam sem aprovação.

- [Reil e Husbands, 2002](https://users.sussex.ac.uk/~philh/pubs/reilhusbandsIEEE.pdf) motivam tratar a junta como mola e amortecedor controláveis. [Chapman, Euphoria](https://www.rowlhouse.co.uk/work/euphoria/) e [Physics Control](https://www.rowlhouse.co.uk/work/physics-control/) orientam separação de percepção, intenções concorrentes, máscaras e perfis. Não se deduz o algoritmo de um produto comercial.
- No Overgrowth, [perigo e defesa](https://github.com/WolfireGames/overgrowth/blob/245fe4828631c84c0023d29d1525f5716ccb6106/Data/Scripts/aschar.as#L4928-L5053), [retomada](https://github.com/WolfireGames/overgrowth/blob/245fe4828631c84c0023d29d1525f5716ccb6106/Data/Scripts/aschar.as#L9812-L9826) e [peso por junta](https://github.com/WolfireGames/overgrowth/blob/245fe4828631c84c0023d29d1525f5716ccb6106/Source/Objects/riggedobject.cpp#L1276-L1293) mostram como separar sondas, contexto e participação do membro. A escolha de animações e a reorientação na retomada não foram transportadas. Nenhum código comercial, clipe ou asset incorporado.
- [MuJoCo](https://mujoco.readthedocs.io/en/stable/modeling.html#muscles) e [MyoSuite](https://github.com/MyoHub/myosuite) orientam a distinção entre excitação, ativação e força. A bancada isola o atraso de ativação e o efeito da velocidade de aproximação. Ainda não modela comprimento muscular, antagonistas ou tendões. [Stable PD](https://www.jie-tan.net/project/spd.html) motiva conferir o passo implícito. A referência Rust para [ERP e CFM](https://github.com/dimforge/rapier/blob/36f91a6a07de2565137e32be30951d03aba03b94/src/dynamics/joint/motor_model.rs) e [linhas angulares](https://github.com/dimforge/rapier/blob/36f91a6a07de2565137e32be30951d03aba03b94/src/dynamics/solver/joint_constraint/joint_constraint_builder.rs#L604-L650) ajuda a interpretar o resultado. As medidas e a verificação de sinal são do WASM efetivamente usado.
