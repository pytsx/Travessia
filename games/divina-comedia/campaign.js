import { scene } from '@travessia/engine/scene'
import { schema } from './schema.js'

export const chapterCount = 8
export function readCampaign(raw) {
  const project = typeof raw === 'string' ? JSON.parse(raw) : raw
  if (
    project?.version !== 1 ||
    project.game !== schema.game ||
    project.type !== 'campaign' ||
    !Array.isArray(project.chapters) ||
    project.chapters.length !== chapterCount
  )
    throw Error('Projeto de campanha inválido.')
  return {
    version: 1,
    game: schema.game,
    type: 'campaign',
    chapters: project.chapters.map((chapter) =>
      chapter === null ? null : scene(schema).load(chapter),
    ),
  }
}

export function embeddedCampaign() {
  const node = globalThis.document?.getElementById('travessia-campaign')
  return node ? readCampaign(node.textContent) : null
}

export function storageScope(project) {
  if (!project) return ''
  // Stable revision ID for local saves. Chapter edits can change objective IDs.
  let hash = 2166136261
  for (const char of JSON.stringify(project)) hash = Math.imul(hash ^ char.codePointAt(0), 16777619)
  return 'studio.' + (hash >>> 0).toString(36) + '.'
}
