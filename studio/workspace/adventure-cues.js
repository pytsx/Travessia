import {conditions} from './adventure-composition.js'
import {icon} from './icons.js'
export const safe=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export const button=(key,name,symbol='target')=>'<button type="button" data-act="'+key+'">'+icon(symbol)+safe(name)+'</button>'
export const pathValue=(d,p)=>p.split('/').reduce((v,k)=>v[k],d)
export function setValue(d,p,v){
 const last=p.lastIndexOf('/')
 pathValue(d,p.slice(0,last))[p.slice(last+1)]=v
}
const details=(title,body)=>'<details><summary>'+safe(title)+'</summary>'+body+'</details>'
const hint=s=>'<small>'+safe(s)+'</small>'
export const beasts=['guarda','arauto','onça','leão','loba']
const music=['Caminho','Confronto','Estrelas']
export function cues(d,i,tab,key,rank){
 const c=d.regions[i],reg='regions/'+i+'/',bio='spec/variants/'+i+'/',entries=[...d.starters,'heal','bolt','ward','gust','drain'].map(k=>[k,d.spec.abilities[k]])
 const [role,id]=key.split(':'),b=button
 const field=(name,path,options)=>{
   const v=pathValue(d,path),attrs=' data-field="'+safe(path)+'" aria-label="'+safe(name)+'"',n=typeof v==='number'
   let el
   if(options==='paragraph')el='<textarea rows="3" maxlength="360"'+attrs+'>'+safe(v)+'</textarea>'
   else if(options==='hex')el='<input type="color"'+attrs+' value="'+safe(v)+'">'
   else if(options==='color')el='<input type="color"'+attrs+' value="#'+v.toString(16).padStart(6,'0')+'">'
   else if(options?.min!==undefined)el='<input type="number"'+attrs+' value="'+v+'" min="'+options.min+'" max="'+options.max+'" step="'+(options.step??1)+'">'
   else if(options)el='<select'+attrs+'>'+options.map((o,k)=>{
      const [value,text]=Array.isArray(o)?o:[k,o]
      return '<option value="'+safe(value)+'"'+(v===value?' selected':'')+'>'+safe(text)+'</option>'
   }).join('')+'</select>'
   else el='<input type="text" maxlength="120"'+attrs+' value="'+safe(v)+'">'
   return '<label>'+safe(name)+el+'</label>'
 }
 const num=(title,path,min,max,step)=>field(title,path,{min,max,step})
 const ch=(title,path)=>field(title,path,d.regions.map(r=>r.name))
 const choices=()=>d.decisions[i]?['Pergunta','Resposta A','Resposta B','Consequência A · fala','Consequência B · fala'].map((s,k)=>field(s,'decisions/'+i+'/'+k,'paragraph')).join(''):''
 const events=()=>c.cues?.map((e,k)=>{
    const prefix=reg+'cues/'+k+'/'
    return '<fieldset>'+field('Quando',prefix+'when',[[ 'star','Coletar a estrela'],['victory','Vencer o guardião'],...c.landmarks.map((_,j)=>['item:'+j,c.action+' · '+(j+1)]),...(d.decisions[i]?[['choice:1','Escolher A'],['choice:2','Escolher B']]:[])])+
      field('Se já aconteceu',prefix+'after',[['','Sem condição'],...d.regions.flatMap((r,j)=>j<=i&&d.decisions[j]?[[''+j+':1',r.name+' · A'],[''+j+':2',r.name+' · B']]:[])])+
      field('O guia diz',prefix+'line','paragraph')+num('Memórias extras',prefix+'reward',0,8)+b('dropcue:'+k,'Remover ligação','x')+'</fieldset>'
 }).join('')??''
 const closeup=b('focus','Enquadrar','focus')
 switch(tab){
 case 'ground':return ['Neste ponto',b('paint','Pintar região','grass')+b('torch','Acender tocha','fx')+b('rock','Colocar rocha','rock')+b('add','Adicionar adversário','actor')+b('climate','Luz e clima','world')+b('story','Acontecimentos','path')]
 case 'paint':return ['Pintar região',hint('Clique ou arraste sobre o terreno. O gerador protege a entrada e os alvos.')+b('brush:grove','Arvoredo','tree')+b('brush:clear','Clareira','grass')+b('brush:rock','Rochas','rock')+'<label>Raio em metros<input data-radius type="range" min="2" max="16"></label>'+b('done','Concluir','focus')+b('climate','Relevo e densidade','hill')]
 case 'actor':{
   if(role==='prop')return ['Objeto',closeup+num('Escala',reg+'props/'+id+'/size',.5,2,.1)+b('remove','Excluir','x')]
   if(role==='mob'){
     const type=c.spawns[id][0],boss=type===c.boss,stats=d.guardians[type]?'guardians/'+type+'/stats/':'profile/'+type+'/',sense=reg+'perception/'+type+'/'
     return [type,closeup+(boss?hint('Guardião da passagem'):field('Adversário',reg+'spawns/'+id+'/0',beasts.map(x=>[x,x])))+
       field('Entrada',reg+'anchored/'+id,[[false,'Gerada pela campanha'],[true,'Preferir esta posição']])+hint('Aparece na vez do encontro. Se a posição estiver distante ou obstruída, a campanha escolhe um lugar seguro.')+
       num('Alcance dos sentidos · m',sense+'range',1,60,.5)+num('Memória · s',sense+'memory',0,60,.5)+
       details('Espécie · todas as cenas',num('Vida',stats+'0',boss?201:1,boss?5000:200)+num('Marcha',stats+'1',.1,12,.05)+num('Dano',stats+'2',0,150,.5))+
       b('story','Ao vencer','path')+(boss?'':b('remove','Retirar desta cena','x'))]
   }
   if(role==='guide'||role==='friend'){
     const face=role==='guide'?c.guide:c.stranger[0]
     return [d.names[face],closeup+field('Nome em toda a campanha','names/'+face)+(role==='guide'?
       ((c.talk==null||c.stranger)?field('Aparência e voz',reg+'guide',d.names.slice(0,6)):'')+field('Ao conversar',reg+'greeting','paragraph')+hint('Deixe em branco para usar a memória da jornada.'):'')+
       (choices()?b('talk','Editar decisão','path'):'')+b('movie','Dirigir a chegada','clock')+b('story','Acontecimentos','flag')]
   }
   const p=reg+'requirements/'+id+'/'
   const rule=role==='item'&&c.requirements?.[id]
   const controls=rule?field('Condição',p+'kind',conditions.filter(([k])=>k!=='ride'||i===1))+
      field('Dom ou alternativa',p+'gift',[['','Nenhum'],['origin','Dom inicial'],...entries.map(([k,a])=>[k,a.name])])+
      num('Custo da oferta',p+'cost',0,100,1)+num('Duração (s)',p+'seconds',.1,60,.05)+num('Alcance (m)',p+'radius',.5,24,.1):''
   return [role==='star'?'Estrela':c.action+' · '+(Number(id)+1),closeup+controls+hint(i===1&&role==='item'?'Arraste ao longo do rio.':'Arraste o marcador para mudar o lugar.')+b('trigger','Quando coletar','path')+b('story','Objetivo da cena','flag')+b('release','Voltar à geração procedural','reset')]
 }
 case 'climate':return ['Território',b('paint','Pintar nesta cena','grass')+field('Tempo',reg+'weather',[['auto','Ciclo natural'],['clear','Aberto'],['rain','Chuva'],['storm','Tempestade'],['fog','Névoa']])+num('Hora inicial',bio+'hour',0,23.99,.25)+num('Densidade',bio+'density',0,950)+
   details('Geologia e tempo',num('Semente',reg+'seed',0,4294967295)+num('Altitude',bio+'valley/amplitude',1,25,.1)+num('Raio do rio',bio+'valley/radius',2,6,.05)+num('Duração do dia · s','spec/world/daySeconds',60,7200))+
   details('Luz e névoa',num('Névoa',reg+'lighting/fog',.001,.08,.001)+num('Sol',reg+'lighting/sun',0,8,.01)+num('Ambiente',reg+'lighting/ambient',0,4,.01)+num('Recorte',reg+'lighting/rim',0,3,.01))+
   details('Paleta regional',d.colors[i].map((_,k)=>field(['Névoa','Luz indireta','Sol','Terra','Céu'][k],'colors/'+i+'/'+k,'color')).join(''))]
 case 'story':return ['Acontecimentos',field('Cena',reg+'name')+field('Objetivo',reg+'objective','paragraph')+field('Interação',reg+'action')+b('movie','Chegada','clock')+(choices()?b('talk','Escolha e respostas','path'):'')+
   details('Ondas de reforços',c.threats.map((_,k)=>field('Ordem '+(k+1),reg+'threats/'+k,beasts.map(x=>[x,x]))).join(''))+events()+b('cue','Ligar causa e efeito','plus')+details('Saída · '+(d.regions[i+1]?.name??'Epílogo'),field('Chamada',reg+'exit')+(i<7?[3,4].map((k,j)=>field('Encontro '+(j+1),'connectionSpecs/'+i+'/'+k,beasts.map(x=>[x,x]))).join(''):field('Desfecho','ending','paragraph')))]
 case 'talk':return ['Escolha e respostas',hint('Use {n} para falar o nome do jogador. As regras originais de cada decisão continuam ativas.')+choices()+b('story','Ligar consequências','path')]
 case 'movie':return ['Chegada',c.scene.map((line,j)=>{
   const path=reg+'shots/'+j+'/'
   return '<fieldset><legend>Plano '+(j+1)+' · '+(d.recordings[line][0]==='v'?d.names[0]:d.names[1])+'</legend>'+
    field('Legenda e fala','recordings/'+line+'/3','paragraph')+num('Segundos','recordings/'+line+'/2',.5,30,.1)+field('Câmera',path+'mode',[['auto','Original'],['track','Orbitar alvo']])+
    (c.shots[j].mode==='track'?field('Seguir',path+'target',[['guide','Guia'],['star','Estrela'],['first','Primeiro alvo'],['player','Jogador']])+num('Distância',path+'distance',2,26,.5)+num('Altura',path+'height',1,16,.1)+num('Ângulo inicial · rad',path+'angle',-6.3,6.3,.1)+num('Arco · rad',path+'arc',-6.3,6.3,.1)+num('Abertura',path+'fov',30,92):'')+'</fieldset>'
 }).join('')+hint('Alterar a fala substitui a gravação pela voz disponível no dispositivo.')+field('Trilha',reg+'music',music)+b('rehearse','Ensaiar chegada','play')]
 case 'player':return ['Jogador',field('Câmera','presentation/third',[[false,'Primeira pessoa'],[true,'Terceira pessoa']])+num('Campo de visão','spec/camera/fov',58,92)+num('Marcha · m/s','spec/rules/walk',.5,9,.05)+num('Corrida · m/s','spec/rules/sprint',1,15,.05)+num('Sensibilidade','presentation/sensitivity',.25,2.5,.05)+details('Guarda e câmera',num('Marcha em guarda','spec/rules/guard',.5,7,.05)+num('Resposta','spec/camera/response',1,30,.5)+num('Altura dos olhos · resposta','spec/camera/eyeResponse',2,50,.5)+num('Oscilação','spec/camera/sway',0,.04,.001))+b('gifts','Dons e progressão','fx')+b('menu','Apresentação','audio')+b('review','Movimento A/B · experimental','marks')+hint('O treino usa o corpo de pesquisa em um ensaio isolado. A publicação mantém o controlador padrão.')]
 case 'gifts':return ['Dons e progressão',hint('Ordem com a primeira escolha padrão. O primeiro dom escolhido pelo jogador vem antes dos outros dois.')+entries.map(([id,a],idx)=>b('gift:'+idx,a.name+' · '+d.regions[d.unlockChapters[idx]].name,'fx')).join('')]
 case 'gift':{
   const [id,a]=entries[+key],prefix='spec/abilities/'+id+'/',p=prefix+'ranks/'+rank+'/'
   return [a.name,b('gifts','Todos os dons','group')+field('Nome',prefix+'name')+field('Descrição',prefix+'desc','paragraph')+(+key?ch('Despertar','unlockChapters/'+key):'')+'<div class="adv-row">'+[0,1,2].map(j=>b('rank:'+j,'Grau '+(j+1),j===rank?'target':'sphere')).join('')+'</div>'+
    num('Mana',p+'cost',0,100)+num('Recarga · s',p+'cooldown',.05,60,.01)+[['range','Alcance',40],['radius','Raio',30],['hp','Recuperação',200],['seconds','Duração',45]].map(([k,n,max])=>typeof a.ranks[rank][k]==='number'?num(n,p+k,0,max,.1):'').join('')+(typeof a.ranks[rank].damage==='number'?num('Dano',p+'damage',0,500):'')+field('Dica',p+'tip','paragraph')+details('Cor e maestria',field('Cor do dom',prefix+'color','hex')+a.mastery.thresholds.map((_,j)=>num('Vitórias · '+(1+Math.floor(j/3))+'.'+(j%3+1),prefix+'mastery/thresholds/'+j,1,100000)).join('')+num('Crédito de derrota · s',prefix+'mastery/window',.1,120,.1))]
 }
 case 'menu':return ['Apresentação',field('Título','title')+field('Subtítulo','menu/subtitle')+field('Começar','menu/play')+
   details('Interface em jogo',Object.entries({objective:'Objetivo',vitals:'Vida e recursos',direction:'Direção',gifts:'Dons',reticle:'Mira',interaction:'Interação',labels:'Ação equipada'}).map(([k,n])=>field(n,'hud/'+k,[[true,'Mostrar'],[false,'Ocultar']])).join('')+field('Barras','hud/customColors',[[false,'Cores originais'],[true,'Personalizar']])+field('Vida','hud/life','hex')+field('Mana','hud/mana','hex')+field('Energia','hud/energy','hex'))+field('Pistas','presentation/hints',[[true,'Mostrar'],[false,'Ocultar']])+field('Vozes','presentation/voices',[[true,'Sim'],[false,'Não']])+num('Volume','presentation/vol',0,1,.01)+num('Música','presentation/music',0,1,.01)+field('Trilha da cena',reg+'music',music)+details('Sons da ação',Object.keys(d.mix).map((n,j)=>num(['Lâmina','Choque','Esquiva','Impacto','Conjuração','Gelo','Rugido','Ferimento','Portal','Passo','Explosão','Sino'][j],'mix/'+n,0,2,.05)).join(''))]
 }
}
