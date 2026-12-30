import { embedded } from '@travessia/engine/scene'
import { schema } from '../schema.js'

export const edition=embedded(schema)
export const start=edition?.entities.find(q=>q.kind==='start')
