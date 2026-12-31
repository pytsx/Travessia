import { Channel } from '@travessia/engine'
import { dist, marks } from './mundo.js'
import { gifts, aligned } from './dons.js'

const sphereKeys = ['fire', 'ice', 'pull', 'ward']
const rites = [
  'Pare e defenda com 1 + direito por 2 s',
  'Ofereça 25 de mana com E',
  'Mire com Z sem atacar por 2 s',
  'Esquive através da marca',
  'Ofereça 40 de energia com E',
  'Salte sobre a marca',
  'Defenda com 1 + direito ou Véu por 2 s',
]
const voices = [
  [
    'Um farol ardeu antes que você chegasse. O Eco conhece o caminho.',
    'Ele deixou pegadas na cinza. São do tamanho das suas.',
    'Três fogos. Quatro sombras. Vamos ao rio.',
  ],
  [
    'Eu morri sem dizer adeus. Guarde meu lugar junto à proa.',
    'Aquele que usava seu nome me deixou na correnteza.',
    'Reconheço seu rosto. Foi a sua mão que me puxou da água.',
  ],
  [
    'Começa com dois leitores. Ninguém os obrigou a abrir o livro.',
    'Na margem há uma frase escrita pela sua mão.',
    'O Eco apagou a última palavra. Deixe Francesca escolher outra.',
  ],
  [
    'O ferro guarda a voz de quem o forjou.',
    'Há alguém respirando debaixo do gelo.',
    'Ele se soltou. Cuidado com a segunda ruptura!',
  ],
  [
    'Erga os olhos. A montanha ficou mais baixa.',
    'O que você deu ilumina os passos de outro.',
    'A ira passou sem deixar uma ferida.',
    'Seus pés já não esperam minha ordem.',
    'A mão que se abre também pode receber.',
    'Falta uma marca. Depois, não poderei seguir.',
    'Daqui eu vejo o jardim. Não verei você entrar.',
  ],
  [
    'O Lete levou o rosto. Conduza a lembrança à outra fonte.',
    'Agora me lembro. Você voltou para buscar quem ficou na água.',
  ],
  [
    'Ouço de novo o crepitar da selva.',
    'O lago se parte uma segunda vez.',
    'As páginas voltaram às mãos de Francesca.',
    'Ele conhece seus golpes. Será que conhece a sua misericórdia?',
  ],
  [
    'Primeiro vejo o poeta, parado à porta do jardim.',
    'Depois, três passageiros num barco sem remos.',
    'O último rosto é o seu. Agora fale com Bernardo.',
  ],
]
export class Trial {
  constructor(g) {
    this.g = g
    this.channel = new Channel()
    this.fraction = 0
    if (g.i === 1)
      for (const o of g.items) {
        o.x = g.region.landmarks?.[o.id]?.fixed ? g.region.landmarks[o.id].x : [-21, -31, -41][o.id]
        o.z = g.field.river(o.x)
      }
    if (g.i === 2)
      for (const o of g.items) {
        o.baseX = o.x
        o.baseZ = o.z
      }
    if (g.i === 5 && g.level.taken.includes(0) && !g.level.taken.includes(1)) this.follow()
  }
  follow() {
    const { p } = this.g
    this.memory = { x: p.x, z: p.z }
  }
  get point() {
    return this.g.mission.remaining[0]?.point
  }
  get objective() {
    const g = this.g,
      o = this.point
    if (!o || o.kind !== 'item') return ''
    switch (g.i) {
      case 0:
        return !g.mission.completed
          ? 'Acenda o primeiro farol · E'
          : 'Aponte para o farol e use ' +
              gifts[g.data.origin].name +
              ' · ' +
              gifts[g.data.origin].key +
              ' + clique'
      case 1:
        return !g.mount.rider
          ? 'Embarque na barca · E'
          : (o.x < g.p.x ? 'S' : 'W') + ' · Recolha a alma no rio'
      case 2:
        return 'Puxe a página com 4 ou congele com 3 · clique'
      case 3:
        return o.brittle > g.time
          ? 'Quebre o elo com a espada · 1 + clique'
          : 'Congele o elo com Geada · 3 + clique'
      case 4:
        return marks[o.id] + ' · ' + rites[o.id]
      case 5:
        return !o.id
          ? 'Beba do Lete · E'
          : this.memory && dist(g.p, this.memory) > 6
            ? 'Volte à luz para que ela o siga'
            : 'Caminhe com T até o Eunoé e use 5 + clique'
      case 6: {
        const gift = gifts[sphereKeys[o.id]]
        return 'Sintonize com ' + gift.name + ' · ' + gift.key + ' + clique'
      }
      case 7:
        return 'Mantenha a mira no círculo · segure Z'
    }
  }
  get prompt() {
    const g = this.g,
      o = this.point
    if (o?.kind !== 'item') return null
    if (g.i === 3 && o.brittle > g.time) return 'Espada · ' + Math.ceil(o.brittle - g.time) + ' s'
    if (g.i === 2 && o.frozen > g.time) return 'Recolher página · E'
    return this.objective
  }
  complete(o) {
    const g = this.g
    if (o !== this.point || o.taken) return
    this.fraction = this.channel.update(null, 0, 1)
    if (g.i === 5) {
      if (!o.id) this.follow()
      else this.memory = null
    }
    g.collect(o)
    let line = voices[g.i][o.id]
    if (g.i === 5 && o.id === 1)
      line =
        g.data.choices[2] === 1
          ? 'Francesca me pediu que lhe devolvesse esta página. Leio nela o seu nome.'
          : 'O livro desapareceu no vento, mas você ainda se lembra de quem o leu.'
    if (g.i === 1 && o.id === 2) line += ' Desembarque e procure Caronte.'
    if (g.i === 7 && o.id === 1 && g.data.choices[2] === 1)
      line = 'Vejo Francesca. Ainda lê o livro que você guardou.'
    g.say(line, g.i === 1 ? 6 : g.i === 2 ? 3 : g.guide.face, true)
  }
  use(o) {
    const g = this.g
    if (o !== this.point) {
      g.send('toast', g.goal)
      return
    }
    if (
      (g.i === 0 && !g.mission.completed) ||
      (g.i === 2 && o.frozen > g.time) ||
      (g.i === 5 && !o.id)
    )
      return this.complete(o)
    if (g.i === 4 && (o.id === 1 || o.id === 4)) {
      const [resource, cost] = o.id === 1 ? ['mana', 25] : ['energy', 40]
      if (g.p[resource] >= cost) {
        g.p[resource] -= cost
        return this.complete(o)
      }
    }
    g.send('toast', this.prompt)
  }
  spell(id, r,presentation) {
    const g = this.g,
      o = this.point
    if (o?.kind !== 'item') return false
    const range = id === 'ice' ? r.radius : id === 'pull' ? r.range : id === 'fire' ? 24 : 5
    const aimed =
      id === 'ice' || id === 'ward' || id === 'heal'
        ? dist(g.p, o) <= range && g.canSee(g.p, o)
        : aligned(g, o, range)
    if (!aimed) return false
    const ready =
      (g.i === 0 && id === g.data.origin) ||
      (g.i === 2 && id === 'pull') ||
      (g.i === 6 && id === sphereKeys[o.id]) ||
      (g.i === 5 && o.id === 1 && id === 'heal' && this.memory && dist(this.memory, o) < 5)
    if (ready) {
      g.tether(o, id === 'heal' ? 'holy' : id,null,presentation)
      this.complete(o)
      return true
    }
    if (id === 'ice' && [2, 3].includes(g.i)) {
      if (g.i === 2) o.frozen = g.time + 6
      else o.brittle = g.time + 6
      g.sparks(o, 'ice', 35,undefined,presentation)
      // The nova still affects nearby enemies.
    }
    return false
  }
  strike() {
    const g = this.g,
      o = this.point
    if (g.i === 3 && o?.brittle > g.time && aligned(g, o, 3, 0.9)) this.complete(o)
  }
  tick(dt) {
    const g = this.g,
      p = g.p,
      o = this.point
    if (o?.kind !== 'item') return
    const d = dist(p, o)
    if (g.i === 1 && g.mount.rider && d < 2.3) this.complete(o)
    if (g.i === 2 && !(o.frozen > g.time)) {
      o.x = o.baseX + Math.sin(g.time * 1.34) * 1.55
      o.z = o.baseZ + Math.cos(g.time * 1.6) * 0.75
    }
    if (g.i === 4) {
      const test =
        (o.id === 0 && p.shield && p.moving < 0.45) ||
        (o.id === 2 && p.aim && p.swing <= 0 && p.cast <= 0 && !p.shield) ||
        (o.id === 6 && (p.shield || p.wardUntil > g.time))
      this.fraction = this.channel.update(d < 3 && test ? o : null, dt, 2)
      if (
        this.fraction >= 1 ||
        (d < 2.8 && ((o.id === 3 && p.dash > 0) || (o.id === 5 && p.y > 0.35)))
      )
        this.complete(o)
    }
    if (g.i === 5 && this.memory) {
      const m = this.memory,
        gap = dist(p, m)
      if (gap > 1 && gap <= 6) {
        const fraction = Math.min(1, (dt * 4.6) / gap)
        m.x += (p.x - m.x) * fraction
        m.z += (p.z - m.z) * fraction
      }
    }
    if (g.i === 7) {
      this.fraction = this.channel.update(p.aim && aligned(g, o, 14, 0.12) ? o : null, dt, 1.65)
      if (this.fraction >= 1) this.complete(o)
    }
  }
}
