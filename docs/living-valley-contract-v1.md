# Travessia — fixture de contrato Vale v1

**Objetivo:** testemunha de integração para Gênese, Ambiente e Materiais quando suas entregas se encontrarem. Não é um gerador de mundo novo, nem benchmark. Esta primeira prova usa a árvore `6b52619a66cffaa74cfb9365d88cce7477cde5fd`, correspondente ao Studio e às proteções ecológicas já validadas localmente.

## Execução e recibo

- `tests/fixtures/living-valley-contract-v1.json`: receita autoral JSON e snapshot compacto dos hashes/contadores esperados; nenhuma textura ou malha armazenada.
- `tests/fixtures/living-valley-contract-v1.mjs`: reprodutor reutilizável (retorna `{contract, checkpoint, authored}`). `contract` contém amostras reais das quatro posições e seis estágios; `checkpoint` é produzido no teste, não versionado como carga grande.
- `tests/studio-living-valley-contract.test.mjs`: compara a versão atual com o snapshot e prova as invariantes.

```sh
node --test tests/studio-living-valley-contract.test.mjs
```

O motor futuro pode usar a mesma receita para uma comparação controlada. Para mudar formato/identidade ou algoritmo, versionar a fixture e explicar a diferença; não simplesmente atualizar os hashes para mascarar regressões. Nenhuma dependência nova, rede ou GPU.

## Contratos provados no estado atual
1. **Autoria:** o documento não é modificado pela simulação. A reserva física do carvalho manual impede regeneração/elevação da base da árvore. Rocha e margem úmida mantêm identidade material distinta; água amostrada no curso real possui profundidade positiva, a rocha seca não.
2. **Estado ambiental:** um serviço ecológico a cada 120 quadros, um de 16 lotes, 64 células consultando o mesmo clima; a evolução acelerada por `advanceDays` usa passos discretos, não o relógio físico.
3. **Matéria e projeção:** terreno fornece umidade, colonização/musgo, cobertura e sedimento para projeção de material somente leitura; RGBA8 arredondado no centro das células, 34×34, 4624 bytes de payload RGBA8 (não VRAM medida)/9248 bytes CPU de textura+staging. A atualização de mesma versão/dono não dispara novas leituras/uploads. Amostra inválida não altera os texels e desabilita a projeção até a fonte válida retornar.
4. **Persistência:** mesma receita/identidade restaura checkpoint e valores byte a byte, inclusive retirada física da pedra (ausente de visitas e colisores, carregada). Nova instância do port óptico repõe corretamente os canais, embora o token de frescor possa reiniciar.
5. **Relógios distintos:** `day = floor(slots / 16)`. `revision * 15` é um token de invalidar/atualizar textura, NÃO quantidade de dias, tempo físico, revisão global nem versão persistente. A retirada de pedra aumenta o token sem aumentar `slots`; após restaurar, o token volta a 0 e novos donos devem rebind. Tempo de clima nativo está separado; autor `advanceDays` não o adianta.

## O que não se promete
- Não prova que IDs são estáveis ao expandir/streamar regiões. A grade atual e a numeração dependem da extensão e da receita; o mesmo território em domínio 256 m gera identidade diferente e rejeita explicitamente o checkpoint do domínio 64 m. Gênese/streaming precisa estabelecer seu próprio contrato de identidade persistente e migração explícita. Não remapear IDs silenciosamente.
- O nível do rio varia a partir da umidade média; este piloto não equivale a um motor de volume de água conservado, nem simulação científica geológica.
- Não exige que um futuro motor preserve a estética desta cena pequena ou que um novo algoritmo use os mesmos valores superiores/inferiores em cada fase. As amostras/receitas e invariantes distinguem regressão de uma mudança versionada de comportamento. Os hashes exatos são relevantes no mesmo algoritmo/receita, não entre gerações incompatíveis.
- Não é teste shader GPU ou de desempenho: o adaptador de fixture possui a mesma interface de leitura do `livingProjection` privado do Studio e chama a implementação pública real `terrainMoistureProjection` para obter os canais quantizados.
