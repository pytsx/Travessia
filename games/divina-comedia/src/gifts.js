// Provisional per-rank useful actions (not historical XP). The game owns
// tuning; the engine owns validated thresholds and the action ledger.
// Each old major gap becomes a single permanent sublevel gap. Final two
// 24-defeat gaps and 12-second useful-action attribution window are pilot
// tuning, explicit and game-owned. This does not alter damage or cast cost.
const practice = [8, 24]
// Visual-only sizes within each major choreographic rank. No collision,
// damage, range, cost or charge duration changes; tune after native preview.
export const visualMasteryScales=Object.freeze([1,1.15,1.30,1.40,1.50,1.60,1.70,1.80,1.90])
export function masteryVisualScale(rank,sublevel){
  if(!Number.isInteger(rank)||rank<1||rank>3||!Number.isInteger(sublevel)||sublevel<1||sublevel>3)return 1
  return visualMasteryScales[(rank-1)*3+sublevel-1]
}
export const defeatMastery=Object.freeze({stepsPerRank:3,thresholds:Object.freeze([8,8,8,24,24,24,24,24]),window:12})
export const gifts = {
  fire: {
    practice,mastery:defeatMastery,
    name: 'Brasa',
    key: '2',
    alt: 'Meteoro · explosão de brasas',
    color: '#ff904a',
    desc: 'Dispare uma chama. Contra gelo, causa ruptura.',
    // Authored gameplay tuning, in SI units. Independent of visual size,
    // combat damage, mastery and the material encountered.
    // Independent authored heat budget, never inferred from collision energy.
    thermalStimulus:{
      tap:{mode:'thermal',heatJ:600,radiusM:.20,durationTicks:0},
      hold:{mode:'thermal',heatJ:2400,radiusM:.35,durationTicks:0},
    },
    physicalStimulus:{
      tap:{mode:'impact',energyJ:500,radiusM:.20,durationTicks:0},
      hold:{mode:'impact',energyJ:6000,radiusM:.35,durationTicks:0},
    },
    ranks: [
      { cost: 12, cooldown: 0.4, damage: 36, reachM:{tap:24,hold:24}, tip: '36 de dano · alcance de 24 m' },
      { cost: 10, cooldown: 0.35, damage: 45, reachM:{tap:31,hold:31}, tip: '45 de dano · alcance de 31 m' },
      { cost: 9, cooldown: 0.31, damage: 52, reachM:{tap:38,hold:38}, tip: '52 de dano · alcance de 38 m e explosão ao atingir' },
    ],
  },
  ice: {
    practice,mastery:defeatMastery,
    name: 'Geada',
    key: '3',
    alt: 'Nevasca · congela uma área maior',
    color: '#8de4ff',
    desc: 'Congele os inimigos em volta. Interrompe ataques.',
    // Explicit heat sink budget, independent of actor damage/visual size.
    // Removes stored excess heat only; not ice formation or ambient Kelvin.
    thermalStimulus:{
      tap:{mode:'thermal-extraction',heatJ:450,radiusM:7,durationTicks:0},
      hold:{mode:'thermal-extraction',heatJ:1800,radiusM:11,durationTicks:0},
    },
    ranks: [
      { cost: 29, cooldown: 4, radius: 7, damage: 34, tip: 'Raio de 7 m' },
      { cost: 26, cooldown: 3.6, radius: 8, damage: 38, tip: 'Raio de 8 m e custo menor' },
      { cost: 23, cooldown: 3, radius: 9, damage: 42, tip: 'Raio de 9 m e paralisação prolongada' },
    ],
  },
  pull: {
    practice,mastery:defeatMastery,
    name: 'Laço',
    key: '4',
    alt: 'Vórtice · puxa o grupo',
    color: '#7bf2ce',
    desc: 'Puxe o alvo para a espada. Chefes resistem ao puxão.',
    ranks: [
      { cost: 16, cooldown: 2.1, range: 16, damage: 16, tip: 'Puxe a até 16 m' },
      { cost: 14, cooldown: 1.7, range: 20, damage: 22, tip: 'Alcance de 20 m' },
      {
        cost: 12,
        cooldown: 1.4,
        range: 24,
        damage: 28,
        tip: 'Alcance de 24 m e golpe duplo de espada',
      },
    ],
  },
  heal: {
    practice,mastery:defeatMastery,
    name: 'Alento',
    key: '5',
    alt: 'Renascença · cura e queima inimigos próximos',
    color: '#ffda86',
    desc: 'Recupere vida sem interromper a caminhada.',
    chargedAreaM:8,
    ranks: [
      { cost: 36, cooldown: 8, hp: 42, tip: 'Recupere 42 de vida' },
      { cost: 32, cooldown: 7, hp: 55, tip: 'Recupere 55 de vida' },
      { cost: 28, cooldown: 6, hp: 70, tip: 'Recupere 70 de vida e toda a energia' },
    ],
  },
  ward: {
    practice,mastery:defeatMastery,
    name: 'Véu',
    key: '6',
    alt: 'Espelho · devolve disparos e repele sombras',
    color: '#c9acff',
    desc: 'Absorva disparos de qualquer direção e atenue rupturas.',
    chargedAreaM:7,chargedPushM:6,
    ranks: [
      { cost: 32, cooldown: 10, seconds: 3, tip: 'Proteção por 3 s' },
      { cost: 28, cooldown: 9, seconds: 4, tip: 'Proteção por 4 s' },
      { cost: 25, cooldown: 8, seconds: 5, tip: 'Proteção por 5 s e disparos devolvidos' },
    ],
  },
  bolt: {
    practice,mastery:defeatMastery,
    key: '7',
    name: 'Raio',
    alt: 'Tempestade · salta entre quatro alvos',
    desc: 'Eletrocute uma sombra. Alvos presos pelo Laço conduzem a descarga.',
    targetRangeM:22,chainHopM:8,
    color: '#83aaff',
    ranks: [28, 36, 44].map((damage, i) => ({
      damage,
      cost: 17 - i,
      cooldown: 1.25 - i * 0.12,
      tip: damage + ' de dano elétrico · alcance de 22 m',
    })),
  },
  gust: {
    practice,mastery:defeatMastery,
    key: '8',
    name: 'Vendaval',
    // Separate authored environmental packet, not derived from combat damage.
    // Root/cover interaction only; no branch witness is fabricated for an area.
    areaStimulus:{
      tap:{mode:'impact',energyJ:240,radiusM:10,durationTicks:0,halfAngleRad:.85,heightM:2.4},
      hold:{mode:'impact',energyJ:650,radiusM:10,durationTicks:0,halfAngleRad:Math.PI,heightM:2.4},
    },
    alt: 'Tufão · arremessa em todas as direções',
    desc: 'Afaste inimigos à frente. Quebre a Geada para causar dano extra.',
    areaM:10,
    color: '#9cffe2',
    ranks: [5, 7, 9].map((range, i) => ({
      range,
      cost: 19 - i,
      cooldown: 2.8 - i * 0.3,
      damage: 18 + i * 5,
      tip: 'Área de 10 m · empurrão de até ' + range + ' m',
    })),
  },
  drain: {
    practice,mastery:defeatMastery,
    key: '9',
    name: 'Eclipse',
    alt: 'Colheita · drena as sombras ao redor',
    desc: 'Absorva parte da vida roubada de um alvo.',
    targetRangeM:22,chargedAreaM:10,
    color: '#ff7ca9',
    ranks: [24, 32, 40].map((damage, i) => ({
      damage,
      cost: 24 - i,
      cooldown: 4 - i * 0.4,
      tip: damage + ' de dano e até ' + damage / 2 + ' de vida · alcance de 22 m',
    })),
  },
}
