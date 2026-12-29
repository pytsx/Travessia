// Presentation-only entry and physical-touch profiles. Simulation, ingress,
// actions and saved terrain remain owned by the existing Divina Game.
const entries=Object.freeze([
  Object.freeze({entry:'surface',label:'Prévia · superfície de areia'}),
  Object.freeze({entry:'cave',label:'Prévia · caverna de pedra'}),
  Object.freeze({entry:'playground',label:'Laboratório · atrito dos materiais'}),
  Object.freeze({entry:'streamed',label:'Prévia · terreno volumétrico extenso'})
])
// Ordinary Divina exposes two explicit, already-proven independent Selva crops.
// Dedicated preview builds retain their original menu and visit behavior.
export const ordinaryVoxelEntry=Object.freeze({entry:'selva-natural',label:'Selva voxel (experimental)'})
export const ordinaryFarVoxelEntry=Object.freeze({entry:'selva-natural-streamed-far',label:'Selva voxel · 24 m (experimental)'})
export function voxelVisitMode(dedicated,entry){
  return dedicated===true||entry===ordinaryVoxelEntry.entry||entry===ordinaryFarVoxelEntry.entry
}
export function voxelMenuEntries({suite=false,playground=false,streamed=false,selva=false,fineSelva=false,naturalSelva=false,streamedNaturalSelva=false,farSelva=false,blendSelva=false,voxel=false}={}){
  return farSelva?Object.freeze([Object.freeze({entry:'selva-natural-streamed-far',label:'Prévia · Selva Escura — cobertura distante 24 m'})]):streamedNaturalSelva?Object.freeze([Object.freeze({entry:'selva-natural-streamed',label:'Prévia · Selva Escura — escavação natural 24 m'})]):blendSelva?Object.freeze([Object.freeze({entry:'selva-natural-blend',label:'Prévia · Selva Escura — materiais integrados'})]):naturalSelva?Object.freeze([Object.freeze({entry:'selva-natural',label:'Prévia · Selva Escura — escavação natural'})]):fineSelva?Object.freeze([Object.freeze({entry:'selva-fine',label:'Prévia · Selva Escura — escavação refinada'})]):selva?Object.freeze([Object.freeze({entry:'selva',label:'Prévia · Selva Escura volumétrica'})]):suite?entries:streamed?entries.slice(3,4):playground?entries.slice(2,3):voxel?entries.slice(0,2):[]
}
export function voxelTouchProfile({voxel=false,playground=false,farSpells=false}={}){
  return [
    {button:7,label:playground?'Impulso':voxel?'Escavar':'Atacar',mode:'edge'},
    ...(!voxel||farSpells?[{button:4,label:'Carregar',mode:'hold'}]:[]),
    {button:0,label:'Pular',mode:'edge'},
    ...(!playground?[{button:2,label:voxel?'Preencher':'Interagir',mode:'edge'}]:[]),
    {button:1,label:'Esquivar',mode:'edge'},{button:10,label:'Correr',mode:'hold'},
    ...(!playground?[{button:15,label:voxel?'Ferramenta':'Próximo dom',mode:'edge'}]:[]),
    {button:9,label:'Pausa',mode:'edge'}
  ]
}
