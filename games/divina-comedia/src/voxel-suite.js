// Presentation-only entry and physical-touch profiles. Simulation, ingress,
// actions and saved terrain remain owned by the existing Divina Game.
const entries=Object.freeze([
  Object.freeze({entry:'surface',label:'Prévia · superfície de areia'}),
  Object.freeze({entry:'cave',label:'Prévia · caverna de pedra'}),
  Object.freeze({entry:'playground',label:'Laboratório · atrito dos materiais'})
])
export function voxelMenuEntries({suite=false,playground=false,voxel=false}={}){
  return suite?entries:playground?entries.slice(2):voxel?entries.slice(0,2):[]
}
export function voxelTouchProfile({voxel=false,playground=false}={}){
  return [
    {button:7,label:playground?'Impulso':voxel?'Escavar':'Atacar',mode:'edge'},
    ...(!voxel?[{button:4,label:'Carregar',mode:'hold'}]:[]),
    {button:0,label:'Pular',mode:'edge'},
    ...(!playground?[{button:2,label:voxel?'Preencher':'Interagir',mode:'edge'}]:[]),
    {button:1,label:'Esquivar',mode:'edge'},{button:10,label:'Correr',mode:'hold'},
    ...(!playground?[{button:15,label:voxel?'Ferramenta':'Próximo dom',mode:'edge'}]:[]),
    {button:9,label:'Pausa',mode:'edge'}
  ]
}
