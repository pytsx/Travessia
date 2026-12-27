# Adoção exclusiva de VFX na Divina — contrato e prova

O Game continua único dono de relógio/entrada/IA, vida/mana, custo/cooldown,
progressão, colisão/projétil, combate, missão, save, contatos, clima. A View
consome os fatos que já existiam, com contexto imutável de apresentação nos
pontos aceitos (`kind/rank/sublevel/heavy/source paid|earned`). O contexto não
é salvo nem permite executar ação. O envelope terminal vêm do `projectileRuntime`
real (`projectileId/generation/reason/point/target/source`), não do renderer.

| Fonte que era visual direta | Proprietário novo | Autoridade |
| --- | --- | --- |
| Brasa preparação / voo | grafo contínuo #255 | auto-hold, token real e projétil real; mesma identidade de formação ao voo |
| Brasa release / impacto / ruptura / expiry | `brasa-terminal` | recibo pago/ganho real; um por terminal/geração/fase; heavy60+default13 coalescem só visual; outro terminal e ruptura independentes |
| Geada / Raio / Véu | `elemental`, fábrica world/overlay compartilhada | raio real do Game, links/cadeia/absorção/reflexão, prazo real da proteção |
| Laço / Eunoé / Vendaval / Eclipse | `contextual` | contexto aceito, alvo/coords, HP/gain/release/links reais |
| Outras trilhas e feixes | `projectileReceipt`/`linkReceipt` | projétil/posições/tempo real, link ritual/duelo não reclassificado por cor |
| Outros eventos sparks | `sparkReceipt` | recibo Game.sparks real, posição e cardinalidade; não inventa contato |
| Espada / defesa / sangue / contato | `combatFeedback` + `handAdornment` | blade pose real, contato sweep-center imutável e perda aceita, reduced motion; armamento/escudo não mudam |
| NPC / chefe / coroa/onda/escudo/status / memória | `worldFeedback` | estado, ancoragem, LOS e alcance existentes; zero-radius da onda é válido |
| Halo/poeira/braseiro | `createVfxHalo/Motes/Flames` | mesmos Sprite/mesh/atlas, posição e RNG authored, material/iluminação/reflexo/heat continuam host |
| Vinheta / pulso terra | `rankHands` + `rankPulse` | relógio sourceTime isolado, 129 primitivas exatas, pose/câmera e 2 pulsos já autorizados; zero projétil/hit/ganho antecipado |

Chuva, céu, água, atmosfera, folhagem, area-markers, post-process, física,
material, sombras e outras capacidades especializadas já têm API genérica;
não criamos outro renderer nem as substituímos pelo emitter. O renderer
histórico permanece apenas para a referência explícita da oficina A e os
hosts diretos históricos testados, não um modo de jogo/URL. O host real
usa o `Centelhas` estável como Group regional, sem alocar buffers antigos;
se uma linha antiga for chamada, o sentinel contabiliza tentativa e o teste
falha. Sob saturação uma nova família não aciona render legado ou nova ação.
Luz móvel/overlay original conservada (pulsos antigos somente para escolher
luz existente, sem desenhar ponto/anel). Cada factory atualiza uma vez por
frame, exceto rankPulse sem avanço (sample de apresentação finito). Rebase
move somente sockets externos daquela família e o histórico da fábrica uma
vez. Reset/abort/scene unload liberam vida útil; pré-alocação explícita
remove first-hit UUID/geometry allocation para os grupos preparados.

## RNG e limites
Antes, `magicEffects.sparks` consumia 4 draws de `Math.random` por partícula
sincronamente no recibo de Game. Mudá-los deslocaria RNG de gameplay. O
integrador preserva exatamente a cardinalidade/ordem existente (inclusive
segundo recibo visual coalescido), usa primeiro valor como seed onde aplicável,
e mantém sangue no domínio próprio. `prepare` antecipa recursos lazy que
Three criava no impacto. Não monkeypatch global em produção. Separação futura
Game RNG explícito vs visual RNG é dívida distinta, sujeita a teste próprio.

Pools delimitados por família/qualidade. Qualidade1: world compartilhada
64 efeitos/1024 partículas/3072 segmentos, overlay 4/128/320, 40 instâncias derivadas, Brasa live
16/384/1024, contextual world 16/480/1024, eye 2/4/160, combate world
12/192/256, sangue 4/40/48, espada eye 2/80/96, world feedback 64/1/8192,
pulsos 1/1/129 cada. A vinheta tem shared 4/128/320, 40 instâncias derivadas, contextual 2/4/160 e
Brasa formação 1/128/512 (sem projectile sample). Não são medição de VRAM
ou FPS; `vfxAdoptionStats`, `presentationSegments`/`presentationDropped`
expõem contagens reais. Não prometemos custo físico de 28 GB a partir de
buffers, é preciso medir execução nativa.

## Verificação
`vfx-host-adoption.test.mjs`: 16 pares (8 dons × toque/auto-hold) 90 ticks
cada com Game e `magicEffects` real, dispatch bruto aceito, fatos/estado/save
inteiros e próximo `Math.random` exatos; zero tentativa visual legada em
cada frame. Terminal pesado/ruptura/segundo contato real, duplicação recusada;
vinheta oito dons com pulso129, estado/tempo/mana/HP/save/projéteis intactos.
A prova Chromium comparativa e o CI completo são gates distintos; não
considerar integração validada só por teste de contrato ou captura isolada.

A primeira comparação Chromium real de todas as famílias completou 16 ações
aceitas/32 quadros por lado, fatos/save/RNG e ausência de render legado
exatos. Identificou **apenas** orçamento de Geada 1P: 8 facetas estáticas +
2 × ceil(25 fragmentos/s × 0,52 s) = 34 instâncias simultâneas, enquanto
o pool de mão tinha 8. O limite agora deriva os planos compilados e arredonda
para 40 (máximo autorizado 128), sem elevar orçamento de mundo/partículas.
32 slots adicionais × 20 Float32 ≈ 2,5 KiB por batch geométrico declarado.
Teste integrado verifica drop zero, inclusive formação Geada temporal na
vinheta. A captura intermediária detectou também uma corrida do próprio harness:
o baseline começava em Game.time=0 e o candidato já avançara três ticks.
A prova final executa **duas páginas nativas novas**, fixa o RAF no limite
real de carregamento→play e exige Game.time=0 antes de fornecer o fixture.
Nenhum estado foi normalizado nem critério retirado. Resultado: 16 ações
aceitas/32 capturas em cada lado, fatos/save/RNG exatos, zero desenho
legado, zero descartes e zero erros JS/GL/HTTP. Pico observado de segmentos
421→490, geometrias91→101, texturas45→45, heap amostrado123 MB em cada
lado; não equivale à memória total, VRAM ou benchmark de FPS.
