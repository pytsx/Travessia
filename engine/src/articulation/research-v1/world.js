import {rigidWorld} from '../../rigid-bodies.js'
import {bodyPool} from './dynamics.js'
const backend=Object.freeze({id:'motor-research-v1',createPool:bodyPool})
export const motorResearchWorld=(field,options={})=>rigidWorld(field,{...options,articulationBackend:backend})
