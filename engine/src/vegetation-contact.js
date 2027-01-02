import {rockContactVertices,rockContactIndices} from './stone-contact-mesh.js'
import {rockContacts} from './rock-contacts.js'
export {rockVegetationPose} from './rock-contacts.js'
export const {contact:rockVegetationContact,overhang:rockVegetationContactOverhang}=rockContacts(rockContactVertices,rockContactIndices)
