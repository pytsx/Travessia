// The production workspace relocates the existing Lab controls into its sole
// document shell. Drive visible native workspace routes, never a hidden old UI.
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
export async function openStudioWorkspace(page,query=''){
  await page.goto(pathToFileURL('dist/test-workspace.html').href+query,{waitUntil:'domcontentloaded'})
  await page.waitForSelector('#ws:not([inert])');await page.click('#ws-panels')
  assert.equal(await page.locator('#ws').count(),1)
  assert.equal(await page.locator('#studio-bar').isVisible(),false)
}
export async function studioDrawer(page,name){
  const pane=page.locator('#ws-'+name+'-page')
  if(!await pane.isVisible())await page.click('#ws-'+name)
  await pane.waitFor({state:'visible'})
}
export async function studioPane(page,name){
  if(!await page.locator('#ws-right').isVisible())await page.click('#ws-show-right')
  if(!await page.locator('#ws-'+name+'-page').isVisible())await page.click('#ws-'+name)
  await page.locator('#ws-'+name+'-page').waitFor({state:'visible'})
}
export async function studioControl(page,selector,pane){
  if(pane)await studioPane(page,pane)
  const control=page.locator(selector)
  // Open enclosing native details via their visible summary, from outside in.
  const closed=control.locator('xpath=ancestor::details[not(@open)]')
  while(await closed.count())await closed.first().locator(':scope > summary').click()
  await control.waitFor({state:'visible'})
  return control
}
export async function studioChoose(page,id){
  if(!await page.locator('#ws-left').isVisible())await page.click('#ws-show-left')
  if(id==='')await page.click('#ws-unselect')
  else await page.locator(`[data-entity="${id}"]`).click()
  assert.equal(await page.inputValue('#lab-selection'),String(id))
  await studioPane(page,'inspector')
}
export async function studioCommand(page,text){
  await studioDrawer(page,'console')
  await page.fill('#lab-command-line',text)
  await page.press('#lab-command-line','Enter')
}
export async function studioTerrainClick(page,x=.5,y=.5){
  const canvas=page.locator('#lab-canvas'),rect=await canvas.boundingBox()
  assert.ok(rect&&rect.width>0&&rect.height>0,'actual workspace native terrain viewport')
  await canvas.click({position:{x:rect.width*x,y:rect.height*y}})
}
export async function studioInsert(page,key,x=.5,y=.5){
  await studioDrawer(page,'content')
  await page.locator(`[data-insert="${key}"]`).click()
  await page.getByText(/Clique no terreno para inserir/).waitFor()
  await studioTerrainClick(page,x,y)
}
export async function studioGameDocument(page,title='Selva Escura'){
  await page.locator('#ws-project-files button',{hasText:title}).click()
  await page.waitForSelector('#ws[data-document=game] #map')
}
export async function studioSceneDocument(page){
  await page.click('#ws-documents [data-document=scene] [role=tab]')
  await page.waitForSelector('#ws:not([data-document]) #lab-canvas')
}
