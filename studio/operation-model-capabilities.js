// Studio-owned eligibility over the native GLB asset registry. This module
// does not load a second model, create a collider, commit an interaction,
// or change history. The existing loader and world interaction host own those.
import {validateGLB} from '@travessia/engine/assets'

const none=Object.freeze([])
const push=Object.freeze(['push'])
const checkpoint=Object.freeze(['checkpoint-switch'])
const validAsset=id=>typeof id==='string'&&/^glb-\d+$/.test(id)
const plain=v=>v!==null&&typeof v==='object'&&Object.getPrototypeOf(v)===Object.prototype
const denied=reason=>Object.freeze({ready:false,reason})
const decodedCache=new WeakMap() // registry entry lifetime, shared by editor/import/runtime resolvers

/** Structural validation only, before imported GLBs have been decoded.
 * A static solid GLB is a candidate, not proof of a usable interaction.
 * The second, registry-backed check is mandatory before history or play. */
export function declaredOperationActions(entity){
  if(entity?.solid!==true)return none
  if(entity.kind==='ball'||entity.kind==='block'&&entity.dynamic===true)return push
  if((entity.kind==='block'||entity.kind==='target')&&entity.dynamic!==true)return checkpoint
  if(entity.kind==='glb'&&entity.dynamic===undefined&&entity.wind!==true&&validAsset(entity.asset))return checkpoint
  return none
}

// validateGLB is the existing native document parser/validator. Its
// embedded-collider validation has already checked shape and dimensions.
// Select the same canonical fields returned by native loadGLB; don't
// introduce a second collider schema or derive dimensions from a mesh.
function explicitCollider(bytes){
  const buffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)
  const doc=validateGLB(buffer)
  const c=doc.asset.extras?.travessia?.collider
  if(c===undefined)return undefined
  return Object.freeze(c.shape==='box'
    ?{shape:c.shape,height:c.height,halfX:c.halfX,halfZ:c.halfZ}
    :{shape:c.shape,height:c.height,radius:c.radius})
}
function sameCollider(actual,expected){
  if(!plain(actual)||Object.keys(actual).length!==Object.keys(expected).length)return false
  return Object.entries(expected).every(([k,v])=>{
    const field=Object.getOwnPropertyDescriptor(actual,k)
    return !!field&&Object.hasOwn(field,'value')&&field.value===v
  })
}

/** The host supplies its actual asset map lookup. The map key is the
 * authority: during import an old document key legitimately points to a
 * staged entry with a different remapped `id`. This resolver never
 * matches by mesh name or trusts a collider descriptor in the scene JSON.
 *
 * Bounded native GLB validation is cached once per registry entry /
 * model / bytes identity, while current decoded metadata is rechecked
 * for every authorization. The registry owns immutable loaded bytes;
 * replacing a model or bytes invalidates that cache entry. */
export function createOperationAssetResolver(assetFor){
  if(typeof assetFor!=='function')throw TypeError('Registro de modelos obrigatório.')
  return function resolve(assetId){
    if(!validAsset(assetId))return denied('invalid-asset-id')
    const entry=assetFor(assetId)
    if(!entry||typeof entry!=='object'||!entry.model?.isObject3D||
      typeof entry.model.traverse!=='function'||!(entry.bytes instanceof Uint8Array))return denied('missing-model')
    let observed=decodedCache.get(entry)
    if(!observed||observed.bytes!==entry.bytes||observed.model!==entry.model){
      try{
        const expected=explicitCollider(entry.bytes)
        observed={bytes:entry.bytes,model:entry.model,expected,
          reason:expected===undefined?'no-explicit-collider':null}
      }catch{
        observed={bytes:entry.bytes,model:entry.model,reason:'invalid-model'}
      }
      decodedCache.set(entry,observed)
    }
    if(observed.reason)return denied(observed.reason)
    if(!sameCollider(entry.model.userData?.collider,observed.expected))return denied('collider-mismatch')
    return Object.freeze({ready:true,assetId,collider:observed.expected})
  }
}

/** Use in the inspector and runtime host, never the structural candidate
 * alone. Old native block/target/ball behavior needs no asset lookup. */
export function resolvedOperationActions(entity,resolveAsset){
  const actions=declaredOperationActions(entity)
  if(entity?.kind!=='glb'||actions!==checkpoint)return actions
  return typeof resolveAsset==='function'&&resolveAsset(entity.asset)?.ready===true?checkpoint:none
}

export function canActivateCheckpoint(entity,resolveAsset){
  return resolvedOperationActions(entity,resolveAsset).includes('checkpoint-switch')
}

/** Second-stage authoring validation after the existing native loader has
 * prepared the models and before the edit enters document history. Applies
 * only to declared targets; unbound decorative GLBs stay legal. A caller
 * may run this against the staged import map, then against the remapped
 * final map; the entity IDs/operation IDs are not remapped. No mutation. */
export function requireOperationModelBindings(doc,resolveAsset){
  // The existing structural validator owns malformed graphs, missing
  // references and native legacy target errors. This second layer only
  // examines actual asset-backed targets, preserving legacy diagnostics.
  if(!Array.isArray(doc?.operations?.targets))return
  for(const target of doc.operations.targets){
    const entity=doc.entities.find(e=>e.id===target?.entityId)
    if(entity?.kind==='glb'){
      if(!declaredOperationActions(entity).includes(target.actionId))
        throw Error('A entidade #'+target.entityId+' não suporta '+target.actionId+'.')
      const resolved=typeof resolveAsset==='function'?resolveAsset(entity.asset):denied('missing-model')
      if(resolved?.ready!==true)throw Error('Modelo GLB #'+entity.id+' sem colisor explícito validado ('+(resolved?.reason??'missing-model')+').')
    }
  }
}
