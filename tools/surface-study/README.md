# Estudo visual de acabamentos

Só para revisão. Nenhuma aplicação automática em jogos ou Studio. Requer o contrato opcional de [detalhe multiescala](../../engine/PBR-SURFACES.md). Node 24, dependências de npm ci e Chrome com WebGL 2. O MP4 requer FFmpeg com libx264.

```sh
node tools/surface-study/build.mjs
node tools/surface-study/bench.mjs
CHROME_BIN=/caminho/para/chrome node tools/surface-study/capture.mjs
CHROME_BIN=/caminho/para/chrome node tools/surface-study/capture.mjs --film
```

Abra `dist/Travessia-Estudo-PBR.html` offline. O build do estudo incorpora a referência local autorizada de pedra da Divina para a revisão privada. Os materiais gerados não usam pixels dessa imagem. A licença de Three.js acompanha o HTML.

## Controle de comparação

- Mesma malha de bancada com base e cornija, câmera, direção solar, sombras, preenchimento e exposição em cada trio. Renderizações sucessivas no mesmo Display. O modo comparativo usa a saída linear da engine com exposição 1,10. O controle HDR executa o pós-processamento nativo com medição automática por captura. Esse modo é separado para evitar que a adaptação interfira na comparação. A bancada usa a geometria de controle, sem carregar a campanha.
- Original da Divina conforme arte.js e cenarios.js. Quadrante superior direito de pedra.webp, margem de três pixels, 640², espelhamento, Phong 0x908887 e shininess 13. O piloto é a receita v1 da branch feat/divina-pbr-stone-pilot (0e6cbd6), seed 78145 e escala 2,8. Aqui piloto e detalhe usam ambos 512² para isolar o acabamento. A seed exibida é a da proposta, inclusive na pedra lavrada.
- O painel frontal tem 3,8 m por UV. A bancada multiplica scale por 3,8 somente ao preparar a nova receita métrica. A exportação mantém a versão para UV em metros. As comparações dos outros materiais utilizam a mesma base v1 e seed da proposta.
- `Travessia-Amostras-PBR.png` reúne as dez superfícies a 1,75 m por quadro. `stone-frames/view-*.jpg` guarda três luzes e duas distâncias. `Travessia-Pedra-AB.mp4` contém 288 quadros gerados na engine, sem interpolação, 1440 × 810, 16 fps, sem áudio. Os desenhos com luz rasante ajudam a conferir relevo e desgaste. O vidro usa apenas transparência e resposta especular.
- `pbr-frames.json` registra contadores Three.js após cada desenho, incluindo passes de sombra. As contagens de material e bytes do pool abrangem os dois acabamentos procedurais, sem a referência emprestada, buffers do driver e alvos da cena. O pool da bancada admite quatro receitas de 512² para trocar as duas referências sem liberar a dupla ativa antes do sucesso.
- `pbr-generation.json` registra 20 gerações sem cache por resolução (quatro superfícies e cinco seeds, após aquecimento). O reuso mede médias de lotes de 100 aquisições e liberações. Percentis pelo posto mais próximo superior, sem incluir upload para GPU. Descarte verificado por eventos de material, albedo, normal e mapa compartilhado de parâmetros. Geração síncrona somente na preparação ou troca, fora da renderização de quadros.

## Proposta para o integrador

[architecture.json](architecture.json) é uma paleta de receitas no formato de slots v1. O integrador seleciona somente os slots presentes no plano. Não há novo adaptador. A geometria em architecture.js já trabalha com UV métrico local, que recomeça a cada prisma. O padrão não garante continuidade entre prismas orientados de formas diferentes.

| Slot | Aplicação sugerida | Período |
|---|---|---|
| wall | parede de pedra lavrada | 3,2 m |
| tile | cobertura cerâmica | 2,4 m |
| frame | esquadria pintada com fibra a 90° | 1,5 m |
| wood | corrimão de carvalho | 1,85 m |
| metal | ferragem de ferro oxidado | 1,6 m |

Algumas peças compartilham lotes de madeira ou metal. O integrador decide se é necessário separar estes usos pelo bind existente. No teto padrão de 16 MiB, cinco slots de 256² ocupam cerca de 5 MiB, ou 10 MiB durante troca completa. A configuração de 512² para todos excede o orçamento. Use um perfil menor ou forneça explicitamente a reserva suficiente antes de trocar o conjunto.

Revisão humana pendente. Verificar a leitura de fraturas, escala de juntas, repetição em painéis extensos, contraste, resposta em ângulo rasante e coerência da paleta antes de decidir a adoção.
