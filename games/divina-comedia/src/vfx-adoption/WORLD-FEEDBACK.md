# Migração de VFX de NPC, chefe, objetivos, ambiente (main 440a4cf)

Fronteira: os estados e âncoras são da Divina; a geometria, composição declarativa,
buffers, ciclo de vida e descarte pertencem à fábrica pública
`@travessia/engine/vfx`. Não reaplicar regras, gelo, escudo, dano, alvo,
cronômetro, mudança de fase, objetivo ou pose.

## Entrega 1 (adaptador preparado, integração coordenada)

`worldFeedbackPresenter(parent, quality)` usa um único `createVfx` para todos
os estados abaixo. Receitas v2 em `../vfx/world-feedback.json`, compila no
carregamento; mantém uma identidade por objeto e cue, atualização de canais
e âncoras live, usa limite explícito, remove quando morto/expirado/oculto,
troca cor quando estado muda, renova antes dos 60s (não define duração
do gameplay). Sem alterar o estado do Game e sem criar mesh/renderer alternativo.
O host usa fallback legado somente quando `has(owner,kind)` é falso.

O owner de `magia.js` deve criar o adaptador como filho do mesmo batch vivo
`Centelhas` (como Brasa), chamar `draw(g,camera,t,dt,hand)` **depois** de resolver
o `hand` no mundo e antes dos seguintes blocos; integrar `reset`, `dispose`,
`rebaseZ`. No A/B histórico não o criar. Não duplicar o mesmo componente:

| Fonte exata | Estado / âncora | Chave factory e bloco antigo a omitir se `has` |
|---|---|---|
| magia.js draw, wind NPC | hp>0, wind>0, postura não rise/cast/return; olho +.24, normal atual câmera, tint original | `has(m,'wind')`: omitir só arco completo de wind. O billboard signal em personagens é distinto. |
| duelFX, d.spec | d.cast ou exposed; olho +.95, k=(at–time)/1.35, holy quando exposed | `has(m,'guardian')`: omitir arco **e** core, manter return. |
| duelFX, !frost, d.pending | charge=(at–time)/1.42, branco / cor mark | `has(m,'pending')`: omitir somente arco completo e core de pending. |
| duelFX, frost warning antes start | wave.at>g.time; solo+.22, raio .58+delta*.63 | `has(wave,'frostWarning')`: omitir arco completo, manter continue; onda depois de start não migrada. |
| duelFX, devices | node.used e exposed; halo solo+.12, topo 1.17+pulse*.12 | `has(node,'nodeBase')`: omitir arco base, segmento vertical e core; **manter center.y** no topo para efeitos restantes. |
| duelFX, node→boss | canSee real, used && exposed, endpoints exatos e pulso t%1 | `has(node,'nodeLink')`: omitir só segmento + ponto viajante. |
| magia.js draw, trial.memory | memória existente, solo+1.36+sin(t*3)*.14 | `has(memory,'memoryCore')`: omitir os dois pontos; manter arco parcial. |
| memory→hand | distância real <6m, mão já projetada no mundo | `has(memory,'memoryLink')`: omitir só segmento. |

### Extensão genérica já validada

`type:"arc"` (v2) baixa para o **mesmo** ring/streak batch. `arcStart`,
`arcSpan` em radianos, spin ou binding de fase, e `basisU/basisV` opcionais
(vetores vivos em sockets, escala elíptica e orientação real preservadas).
`segments` pode ser channel com contagem inteira 8–96.
`type:"radialSpikes"` usa o mesmo batch: cardinalidade 1–96, stride,
seam/end, altura par/ímpar, amplitude/frequência/fase senoidal, deslocamento
radial e ponto de ponta opcional, cobertura reservada em bloco. Ambos aceitam
surface height pública. Vetores degenerados/limites/NaN são rejeitados.
Anéis v1/v2 anteriores continuam bit-idênticos sem extensão.

Os full rings acima agora também usam arcSpan=2π e **fase/eixos exatos**.
Filamentos retos permanecem dois segmentos colineares vs um antigo.
Todos os componentes de feedback vivo em magia.js estão preparados:

| Fonte exata | Chave adicional / supressão |
|---|---|
| NPC aegis | `has(m,'aegis')` omite os 3 arcos completos do bloco aegis (span4 cada, fase t*4+i*2, alturas .29). |
| NPC frozen/bound | `has(m,'status')` omite arco 5.5, gelo prevalece. |
| Eco phase | `has(m,'echoPhase')` omite for i<m.phase (arcos5.35, fases alternadas). |
| Carcereiro coroa | `has(m,'frostCrown')` omite loop n=4+phase*2 (espículas+tip), cor exposed holy/frost ice. |
| Carcereiro onda ativa | `has(wave,'frostWave')` omite loop n=24+floor(r*4) conformado solo+.18 e espículas, **só** quando raio>0; caso contrário fallback. |
| Frost links de node | `has(node,'frostLinks')` omite 3 anéis/elipse iterados k=-1..1. |
| Eco diamond | `has(node,'nodeDiamond')` omite 4 linhas + 2 pontos extremos. |
| Eco inner ring | `has(node,'mirrorRing')` omite arco interior (used holy vs ward). |
| Eco pending mark (node) | `has(node,'mirrorPending')` omite point de pending não usado. |
| Memória | `has(memory,'memoryArc')` omite arco parcial billboard 5.3. |

Capacidade=64 e orçamento 4096/8192/12288 segmentos, sem partículas emitidas.
Densidade do factory pode reduzir tessellation sob muita concorrência; no
caso comum mantém contagem original e não perde o arco. Chaves independentes
permitem fallback somente no componente recusado. Native/browser A/B necessário
na integração real antes de remover fallback. Sem edição de magia.js/render/jogo
até owner. Não é promessa pixel-a-pixel sob saturação; preserva estados, posições,
tintas, dimensões, ângulos e contagem nominal.

## Inventário restante e lacuna genérica (nenhum efeito omitido silenciosamente)

| Grupo / fonte | Hoje | Decisão |
|---|---|---|
| magia draw aegis | 3 arcos de 4rad girando a velocidades diferentes, #af76ff | Receitas e adaptador concluídos no slice; integração owner e native A/B pendentes. |
| magia draw frozen/bound | arco 5.5rad, raio m.r+.26, ice prioritário | Receitas e adaptador concluídos no slice; integração owner e native A/B pendentes. |
| magia draw player ward | 3 arcos 4.4rad e altura pulsante / fade deadline | Outro owner de dom/ward; precisa arc. |
| duelo Carcereiro crown | 4+phase*2 espículas, brilho na ponta, altura alternada e pulso | Receitas e adaptador concluídos no slice; integração owner e native A/B pendentes. |
| duelo onda frost depois de start | ring terreno +.18, raio live, 24+floor(r*4) segmentos, espículas a cada 2 | Receitas e adaptador concluídos no slice; integração owner e native A/B pendentes. |
| duelo Eco phase rings | phase arcos incompletos 5.35rad, giros alternados | Receitas e adaptador concluídos no slice; integração owner e native A/B pendentes. |
| duelo frost nodes | 3 links intertravados, elipse/escala lateral | Receitas e adaptador concluídos no slice; integração owner e native A/B pendentes. |
| duelo Eco nodes | 4 segmentos diamante, pontos terminais, arco/orbe e pending mark | Receitas e adaptador concluídos no slice; integração owner e native A/B pendentes. |
| trial memory | arco parcial 5.3rad billboard, dois core e mão link | Receitas e adaptador concluídos no slice; integração owner e native A/B pendentes. |
| render.warning / projectedAreaMarker | telegraph deformado pelo solo, vida real | Já capacidade genérica engine area-markers; manter em contrato existente (#143) e referenciar da fábrica se necessário, jamais reconstruir dano ou triangulação. |
| personagens signal/frost | sprite map a.tex.light, escala visual e estado wind/hurt/stun; player sem signal | Factory sprite plano sem textura/billboard, core streak tem shader e perfil diferentes. Requer sprite atlas aprovado e binding world/native pool, préserver nome/reset e não substituir glow por plano opaco. |
| personagens shadow | sombra de pé com textura, plano depthWrite false | Sistema de apresentação/oclusão; não partícula de magia. |
| personagens staff glow | adorno emissivo local da malha | Slot/asset material/sprite nativo; mesma lacuna de atlas/billboard; preservar esqueleto. |
| cenarios pickups (8 capítulos) | geometria física/decorativa de runas, corrente, página, esfera; cor congelada, visibilidade !taken, pulso objetivo | Malha e regras do objetivo ficam no host; somente halo sprite/emissivo é VFX. Factory requer atlas e preservação da hierarquia/rot transformada. |
| cenarios exit, relic, olhos, orbe | sprite glow a.tex.light e geometria emissiva, visibilidade conforme missão | Atlas/billboard; preservar objetivo, mesh e iluminação. |
| cenarios torch, bridge prototype/campaign | braziers instanced shader, halo texturado, flicker e point lights próximos | owner de materiais/iluminação; não duplicar flame shader, light manager ou reflexões. Factory futura capacidade de emissive/sprite binding, opt-in. |
| cenarios motes/dust | native Points/texture com distribuição e clima | Inventário ambiente; requer equivalente exato de point sprite, campo/vento e restrições de reflexão. Não confundir com fumaça mágica ou chuva. |
| cenarios crate burning | heat aceito, mesh flame/spike + sprite e flicker Y | heat/objeto permanece host; falta atlas/mesh glow; não transformar collider ou destruição em VFX. |
| sky, water, fog, weather, vegetation, terrain | sistemas nativos especializados | Não são invocações do VFX factory nem reimplementar ambiente; integrar eventos visuais quando necessário sem duplicar renderer/física. |
| interaction use/sparks/links/impact | eventos aceitos em g.sparks, g.fx, g.links, g.warnings | owner de impactos/links/partículas; mesmo contrato autorizado, sem efeitos extras aqui. |
| rank cinematic | magic draw + rank entry wave/formation + arms | owner do rank/hands; world cues precisam respeitar chamadas dt=0/freeze e mesma cena/rebase, sem tocar cronômetro. |

Não chamar inventário de migração concluída: a adoção real em magia requer
owner único, e os casos restantes precisam extensão genérica/validação visual
antes de retirar o legado.

## Halo e ambiente: integração literal sem alteração de arte

Factory pública `createVfxHalo(parent,{texture,color,position,size,opacity})`
retorna **o mesmo Sprite nativo** com textura emprestada e material próprio.
Substituir somente o corpo de `Art.glow(p,color,x,y,z,size,opacity=.7)` por:

```js
return createVfxHalo(p,{texture:this.tex.light,color,position:{x,y,z},size,opacity})
```

Todos os 12 call-sites (signal/frost de actor, staff, ourivesaria, brasas,
porta, olhos, orbe, pickups, relíquia, caixa, bridge) conservam a mesma
hierarquia/posição, nomes e referência de material/opacity/visibility.
Para grafos transitórios usar `type:"textureHalo", texture:"light"` com
`createVfx(...,{halos:N,textures:{light:tex}})`; pool limitado, asset ID
emprestado, sem URL ou dispose de textura compartilhada.

Campo de motes: manter **exatamente** arr Float32Array e loop RNG atual em
cenarios.js. Remover somente construção de geometry/dust/shader/Points e
criar:

```js
const ambientMotes=createVfxMotes(scene,{
  positions:arr, texture:a.tex.light,
  color:i===3?0xe1fcff:bright?0xffeaac:0xff9a46, size:.079,
  extent:56,height:16, mode:i===2?'linear':'sine',
  speed:4.7,amplitude:.31,frequency:8,verticalSpeed:i===3?-1.2:.48,
})
```

No animate, `ambientMotes.update(t,1-climate.rain)` substitui as duas
atribuições opacity/visible e clock.value final. Sem mudar posições, RNG, luz,
chuva, física, partículas de precipitação ou clima. Mesmas fórmulas GLSL
em helper genérico, mesmo PointsMaterial.

Braseiros: substituir implementação inteira de `luminares.braziers` por
`return createVfxFlames(scene,fires,color,{name:'Braseiros'})`; imports
diretos `@travessia/engine/vfx`. O shader original é **byte-idêntico** (hashes
fixados antes extração), instâncias, offset y-.26, relógio e registro
atmosférico preservados. O helper não escolhe torches/luzes, somente desenha
flames configuradas. Material dispose retira seu próprio registro, não toca
texturas nem mundo. Mantém nome host.

Diferenciar efeitos e outros contratos: terrain surfaceEffects aplica marcas
reais de contato já em engine; warning area marker já em engine; chuva/água/
sistema de iluminação/vegetação não são VFX de dom ou ambiente duplicados.
Caixa quente e geometrias de objetos continuam malhas/estado do host,
halo agora factory; a malha geométrica de chama estática pode evoluir como
asset/material depois sem trocar a identidade visual automaticamente.
