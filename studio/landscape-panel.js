import {vegetationCatalogue} from '@travessia/engine/vegetation-catalogue'

export function landscapePanel({run,replace}){
  const panel=document.createElement('div')
  panel.id='lab-landscape'
  panel.innerHTML=`
    <div id="land-scene" class="studio-compose">
      <b>Paisagem</b>
      <label>Bioma<select id="land-biome"><option value="dark-forest">Floresta</option><option value="rocky">Serra rochosa</option></select></label>
      <label>Relevo (m)<input id="land-amplitude" type="number" value="6" min="0" max="32" step=".5"></label>
      <button data-land="terrain">Criar terreno</button>
      <label>Largura (m)<input id="land-width" type="number" value="6" min="1" max="16" step=".5"></label>
      <button data-land="river">Rio e ponte</button><button data-land="path">Trilha livre</button>
      <b>Vegetação</b>
      <label>Espécie<select id="land-asset"><option value="mixed">Bosque misto</option></select></label>
      <label>Raio (m)<input id="land-radius" type="number" value="23" min="1" max="48"></label>
      <label>Quantidade<input id="land-count" type="number" value="38" min="1" max="80"></label>
      <button data-land="brush">Pincel local</button><button data-land="grove">Distribuir</button>
      <b>Posicionar no mapa</b>
      <button data-land="spawn">Entrada</button><button data-land="arch">Arco</button>
      <small id="land-hint">O rio inclui ponte e leito físico. Trace uma trilha para manter a faixa livre ao distribuir plantas.</small>
    </div>
    <div class="studio-compose" id="land-tree" hidden>
      <label>Espécie<select id="land-species"></select></label>
      <label>Raio do tronco (m)<input type="number" id="land-trunk" min="0" max="1" step=".01"></label>
    </div>
    <output id="land-error" role="alert"></output>`
  const get=k=>panel.querySelector('#land-'+k),error=get('error')
  for(const [key,{label}] of Object.entries(vegetationCatalogue)){
    for(const select of ['asset','species'])get(select).add(new Option(label.split(' · ')[0],key))
  }
  panel.onclick=async event=>{
    const tool=event.target.dataset.land
    if(!tool)return
    error.value=''
    try{
      const options={biome:get('biome').value,asset:get('asset').value}
      for(const k of ['amplitude','width','radius','count']){
        const el=get(k)
        if(!el.reportValidity()||!Number.isFinite(el.valueAsNumber))throw Error('Confira os valores da paisagem.')
        options[k]=el.valueAsNumber
      }
      await run(tool,options)
    }catch(e){error.value=e.message}
  }
  for(const key of ['species','trunk'])get(key).onchange=()=>{
    try{replace(get('species').value,get('trunk').valueAsNumber);error.value=''}catch(e){error.value=e.message}
  }
  let current
  return {panel,sync(entity,doc){
    if(current!==entity?.id){error.value='';current=entity?.id}
    panel.hidden=!!entity&&entity.kind!=='vegetation'||!!doc.voxelTerrain
    get('scene').hidden=!!entity
    get('tree').hidden=entity?.kind!=='vegetation'
    if(entity?.kind==='vegetation'){
      get('species').value=entity.asset
      get('trunk').value=entity.trunk??0
      get('trunk').parentElement.hidden=!vegetationCatalogue[entity.asset].procedural
    }
    if(doc.terrainProfile&&['dark-forest','rocky'].includes(doc.terrainProfile.biome))get('biome').value=doc.terrainProfile.biome
  }}
}
