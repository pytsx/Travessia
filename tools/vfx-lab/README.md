# Oficina offline

Execute na raiz com Node 24 e dependências do lockfile. O HTML é autocontido. Após mudanças no jogo ou nas entradas, gere novamente as fitas antes de empacotar.

```sh
node tools/vfx-lab/fixtures.mjs
node tools/vfx-lab/build.mjs
node tools/vfx-lab/export.mjs
node --expose-gc tools/vfx-lab/bench.mjs
node tools/vfx-lab/memory.mjs
node tools/vfx-lab/check.mjs
node tools/vfx-lab/capture.mjs fire-first dust-room
```

Para as três últimas provas configure CHROME_BIN com o Chrome local. A captura escreve PNGs de 1536 × 384 e métricas por quadro em dist. A sequência padrão tem 40 quadros a intervalos de 3 passos. Em tempo real use 20 fps. O arquivo dist/Travessia-VFX.html abre direto no navegador. Acrescente ?variant=C para criar a cena sem instanciar magicEffects. A rota ?capture deixa o controlador de testes disponível. Não afeta nenhuma rota jogável.

## Autoria

Escolha a família, arraste a carga ou a linha do tempo, pause e avance um passo. A usa a apresentação original. B reconstrói o caso com dados. C ajusta a mesma estrutura de Brasa. Escolha etapa e camada para alterar cor, tamanho, opacidade, curva e origem. O painel de receita permite editar toda a árvore, inclusive canais, distribuições e destinos. Salve C. Para reabrir, escolha a mesma família. Uma entrada inválida conserva o último conjunto aceito. Alterar a família ou restaurar descarta a edição em memória.

Cada arquivo vfx-set contém receitas v2 compiláveis separadamente. O Studio pode importar previewDescriptor, compileSet e previewPool de preview.js. A integração envia play, pause, cancel, reset, seek ou dispose para dispatch. replay é uma função local de apresentação do editor, nunca vem do JSON. Nenhuma alteração no shell ou no formato persistente de mundos.

## Escopo da prova

* record.mjs executa Game fora do HTML. Um guarda de 500 PV fica imóvel para a prova, a 10 m para Brasa e 5 m nos outros casos. A arena de teste limpa obstáculos de colisão e aliados. As entradas usam seed 234890 na Selva, 120 passos, sem HUD e câmera fixa por vista. O ensaio de autoridade compara três Games e o histórico de casts, lançamento, trajetória, alvo, recursos, perfil, eventos visuais e consequências por passo. O observador A é passivo. A imagem A usa o renderizador original na reprodução, com gerador exclusivamente visual isolado no escopo síncrono de sparks. O teste não mede igualdade de pixels.
* O laboratório reutiliza atlas, makeLevel, Cast, mãos, Display e HDR nativos. Cada coluna tem uma raiz independente ligada apenas na sua passagem. As três recebem o mesmo quadro do rig. A contagem de segmentos de A cobre o lote de mundo exposto por magia.js. Em B/C é a soma dos dois pools. Chamadas de desenho incluem a cena e o pós. Exposição temporal é reiniciada em cada passagem.
* Brasa I carregada é a prova visual principal. Grau II/III, toque, interrupção e recusa por mana são provas de estado. B aproxima as faíscas, o pulso e os fluxos, sem réplica exata de distribuição ou brilho. Há um lançamento do jogador por ensaio. O adaptador une notificações de impacto do mesmo passo, não cobre rajadas concorrentes em jogo. O gesto em recuperação continua no rig. A marca em solo é plana. A ligação não emite dano.
* Geada compara preparação bilateral e frente em terreno. O ensaio não reproduz cada espícula do original. Raio mostra um alvo. Véu mostra o início da proteção. Cadeias completas, transições longas, troca de câmera durante voo, todos os subníveis, vínculos de Laço, Alento, Vendaval, Eclipse, NPCs em combate e a vinheta de grau ainda precisam de aceite e provas específicas.
* Poeira compara o exemplo v1 do Studio com a tradução v2 e a versão com fragmentos e marca no piso em segunda cena. É um disparo visual de referência em objeto estático. Não é confirmação de contato físico.
* O laboratório de 2 s não instala efeitos na campanha. Adoção futura exige aprovação visual e substituição exclusiva da família, respeitando lançamentos múltiplos, luz compartilhada, cancelamento, rebase e descarte. Nenhum patch de Game, magia.js ou shell faz parte desta série.
