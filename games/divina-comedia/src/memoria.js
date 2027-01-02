import {production} from './adventure-content.js'
import { checkpointStorage } from '@travessia/engine'
import { gifts } from './dons.js'
import { storageScope } from '../campaign.js'
import { campaign, names, regions, stars } from './mundo.js'

export const clean = (str) =>
  str
    .normalize('NFC')
    .replace(/[^\p{L}\p{M}0-9 ’'-]/gu, '')
    .trim()
    .replace(/ +/g, ' ')
    .slice(0, 22) || 'Dante'
// Normal saves keep their original keys. Preserve the isolated prototype
// namespace only for players explicitly reopening its old URL, never merge profiles.
const pilot=typeof location!=='undefined'&&new URLSearchParams(location.search).get('mastery')==='defeats'
const scope = (pilot?'mastery-defeats.':'')+storageScope(production??campaign)
export const key = (name, free, openWorld=false) =>
  'comedia.1.' + (openWorld ? 'mundo.' : free ? 'livre.' : 'campanha.') + clean(name).toLocaleLowerCase('pt-BR')
export function fresh(name, free = false, openWorld=false) {
  return {
    ...(openWorld?{openWorld:true}:{}),
    ...(production?{seeds:production.regions.map(r=>r.seed)}:{}),
    name: clean(name),
    free,
    chapter: 0,
    kills: 0,
    assists: 0,
    deaths: 0,
    blades: 0,
    spells: 0,
    parries: 0,
    stars: [],
    choices: {},
    done: false,
    levels: {},
    blessing: '',
    difficulty: 1,
  }
}
// Keep the published raw slot/profile/settings keys and JSON representation.
const record=v=>!!v&&typeof v==='object'&&!Array.isArray(v)&&(v.version===undefined||v.version===1)
const profileList=v=>Array.isArray(v)&&v.every(n=>typeof n==='string')
const campaignStore=checkpointStorage({
  storage:()=>globalThis.localStorage,app:'divina-comedia',schema:'campaign',revision:scope||'official',type:'legacy',
  validate:record,allowLegacyKey:k=>k===scope+'comedia.names'||k.startsWith(scope+'comedia.1.campanha.')||k.startsWith(scope+'comedia.1.livre.')||k.startsWith(scope+'comedia.1.mundo.')
})
const settingsStore=checkpointStorage({
  storage:()=>globalThis.localStorage,app:'divina-comedia',schema:'preferences',revision:'global',type:'legacy',
  validate:record,allowLegacyKey:k=>k==='comedia.settings'
})
export function remember(slot) {
  const read=slot==='comedia.settings'?settingsStore.readLegacy(slot):campaignStore.readLegacy(scope+slot,slot==='comedia.names'?profileList:record)
  return read.status==='ok'?read.value:null
}
export function saveSettings(settings){
  return settingsStore.writeLegacy([{key:'comedia.settings',value:settings}]).status==='ok'
}
// The real profile chooser admits an owner against exactly the bytes it
// observed, even if the player explicitly chooses to restart. Game retains
// the same data object across chapter/atlas/seed transitions. Do not add
// owner metadata to legacy saves or silently re-admit a stale data object.
const owners=new WeakMap()
export function openCampaignSlot(name,free=false,openWorld=false){
  const slot=scope+key(name,free,openWorld),entry=campaignStore.readLegacy(slot)
  return Object.freeze({
    value:entry.status==='ok'?entry.value:null,
    admit(data){
      if(!record(data)||typeof data.name!=='string'||scope+key(data.name,data.free,data.openWorld)!==slot)
        throw Error('Perfil de campanha incompatível.')
      if(!owners.has(data))owners.set(data,{slot,raw:entry.raw??null,
        blocked:['missing','ok'].includes(entry.status)?null:entry.status})
      return data
    }
  })
}
function saveRecord(data,owner=null) {
  if(!record(data)||typeof data.name!=='string')return 'invalid'
  const slot=scope+key(data.name,data.free,data.openWorld)
  if(owner&&(owner.slot!==slot||owner.blocked))return owner.blocked??'invalid'
  // Recovery is explicit on save, never on inspection. The exact
  // predecessor must still belong to this owner after recovery, before
  // any new journal/slot or profile list is written. Not a cross-tab lock.
  const recovered=campaignStore.recoverLegacy()
  if(recovered.status!=='ok')return recovered.status
  let expected
  if(owner){
    const current=campaignStore.readLegacy(slot)
    if(!['missing','ok'].includes(current.status))return current.status
    if((current.raw??null)!==owner.raw)return owner.blocked='conflict'
    try{expected=JSON.stringify(data)}catch{return 'invalid'}
  }
  const names=campaignStore.readLegacy(scope+'comedia.names',profileList)
  if(!['missing','ok'].includes(names.status))return names.status
  const profiles=names.value??[]
  const result=campaignStore.writeLegacy([
    {key:slot,value:data},
    {key:scope+'comedia.names',value:[data.name,...profiles.filter(n=>n!==data.name)],validate:profileList}
  ])
  if(result.status!=='ok'||!owner)return result.status
  // The legacy journal retains its existing rollback/retry behavior. On a
  // successful commit, however, an uncertain receipt cannot authorize a
  // later overwrite. Reopen the slot instead of accepting a stale owner.
  const written=campaignStore.readLegacy(slot)
  if(written.status!=='ok')return owner.blocked=written.status==='missing'?'conflict':written.status
  if(written.raw!==expected)return owner.blocked='conflict'
  owner.raw=written.raw
  return 'ok'
}
// Preserve non-owner legacy callers; the production Game dispatch explicitly
// uses the owned admission contract for every ordinary campaign/atlas visit.
export function save(data){return saveRecord(data)==='ok'}
export function saveOwnedCampaign(data){
  const owner=owners.get(data)
  return owner?saveRecord(data,owner):'unavailable'
}
export function count(n, one, many) {
  return n + ' ' + (n === 1 ? one : many)
}
export const total = (s) =>
  s.kills === 0
    ? 'Você ainda não derrotou nenhuma sombra.'
    : 'Você derrotou ' + count(s.kills, 'sombra', 'sombras') + '.'
export const style = (s) => (s.spells > s.blades ? 'magia' : 'espada')
export function memory(s, topic) {
  const address = s.name + ', '
  switch (topic) {
    case 'count':
      return (
        address +
        total(s).replace(/^V/, 'v') +
        ' ' +
        (s.assists
          ? 'Eu vi seus aliados vencerem mais ' + s.assists + '.'
          : 'Eu me lembro de cada passo.')
      )
    case 'star':
      if (!s.stars?.includes(s.chapter))
        return address + stars[s.chapter][3].replace(/^./, (c) => c.toLowerCase())
      if (s.stars.length === 8)
        return (
          address + 'as oito estrelas voltaram a brilhar. Nem o Eco saberia refazer esse caminho.'
        )
      return (
        address +
        'você resgatou ' +
        count(s.stars.length, 'estrela', 'estrelas') +
        '. Ainda faltam ' +
        (8 - s.stars.length) +
        '.'
      )
    case 'past':
      if (s.choices[2])
        return (
          address +
          (s.choices[2] === 1
            ? 'você guardou a história de Francesca. Até aqui eu ouvi a voz dela.'
            : 'você deixou o livro cair. Ainda ouço o som daquelas páginas.')
        )
      if (s.choices[1])
        return (
          address +
          (s.choices[1] === 1
            ? 'você disse seu nome ao barqueiro. Ele ouviu duas respostas.'
            : 'você atravessou em silêncio. O Eco falou por você.')
        )
      return (
        address +
        (s.deaths
          ? 'você já voltou da morte ' + count(s.deaths, 'vez', 'vezes') + '. O que ainda procura?'
          : 'é a sua primeira travessia. Preste atenção em quem chama por você.')
      )
    case 'style':
      if (!s.spells && !s.blades)
        return (
          address +
          'a lâmina está limpa. Experimente o dom de ' +
          (gifts[s.origin]?.name || 'Brasa') +
          '.'
        )
      return (
        address +
        'você prefere a ' +
        style(s) +
        '. Foram ' +
        count(s.blades, 'golpe', 'golpes') +
        ' e ' +
        count(s.spells, 'feitiço', 'feitiços') +
        '.'
      )
    case 'arrival':
      return (
        address +
        (s.deaths
          ? 'você voltou. Desta vez estamos juntos.'
          : s.chapter === 0
            ? 'quando chamei por você, dois responderam. Acenda o farol. Quero ver quantas sombras você projeta.'
            : [
                '',
                'o outro deixou três almas no rio. Tome a barca e traga as três.',
                s.choices[1] === 1
                  ? 'o vento repete o nome que você confiou a Caronte. Puxe as páginas de volta.'
                  : 'o vento sabe o nome que você calou. Não deixe que ele leve as páginas.',
                'o ferro ainda queima. Congele os elos e despedace cada um com a lâmina.',
                'cada marca pede um gesto. A primeira pede que pare de avançar.',
                s.choices[2] === 1
                  ? 'você guardou a história de Francesca. Mas o que escolheu esquecer da sua?'
                  : 'quando o livro caiu, você tentou segurá-lo. Traga essa lembrança até mim.',
                'as esferas guardam seus gestos. Repita cada um e o Eco virá.',
                'deixe a espada descansar. Olhe para cada círculo até reconhecer um rosto.',
              ][s.chapter])
      )
    case 'echo':
      return (
        s.name +
        '. Conheço sua ' +
        style(s) +
        '. Sei quantas sombras você derrubou. ' +
        s.kills +
        '.'
      )
    case 'end':
      return address + (production?.ending??'seu nome voltou inteiro.') + ' ' + total(s) + ' Agora conte aos vivos o que viu.'
  }
}
import {decisions} from './adventure-content.js'
export function dialogue(s, speaker, quest = false) {
  const options = decisions[s.chapter]
  if (quest && options) {
    return {
      speaker,
      who: names[speaker],
      line: options[0],
      answers: options.slice(1, 3).map((label, id) => ({
        label,
        result: options[3 + id].replace('{n}', s.name),
        choice: id + 1,
      })),
    }
  }
  return {
    speaker,
    who: names[speaker],
    line: production?.regions[s.chapter].greeting||memory(s, 'arrival'),
    answers: [
      { label: 'Quantas sombras derrotei?', result: memory(s, 'count') },
      { label: 'Como tenho lutado?', result: memory(s, 'style') },
      { label: 'O que você recorda de mim?', result: memory(s, 'past') },
      { label: 'As estrelas perdidas', result: memory(s, 'star') },
      { label: 'Que lugar é este?', result: regions[s.chapter].lore },
    ],
  }
}
