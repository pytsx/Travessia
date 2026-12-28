import {history} from './history.js'
import {studioSceneCollectionCodec} from './scene-collection-authoring.js'

// A collection is a distinct project document, not metadata spliced into the
// currently edited world. The existing history owns validated atomic commits.
const codec={load(value){return {collection:value.collection===null?null:studioSceneCollectionCodec.load(value.collection)}},validate(value){if(value.collection!==null)studioSceneCollectionCodec.validate(value.collection)}}
export function sceneCollectionRegistry(){
 const edits=history({collection:null},codec);let revision=0
 return {get revision(){return revision},get document(){return edits.document.collection},get canUndo(){return edits.canUndo},get canRedo(){return edits.canRedo},
  commit(document){const accepted=studioSceneCollectionCodec.load(document);edits.edit(d=>{d.collection=accepted});revision++},undo(){if(edits.canUndo){edits.undo();revision++}},redo(){if(edits.canRedo){edits.redo();revision++}}}
}
