// Test-only observation of the standalone native game. Published worlds
// are immutable authored documents; only Studio admits authoring commands.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
const forbidden=['#ws','#lab-tools','#lab-menu','#lab-command','#lab-command-line','#lab-selection','#lab-transform','#lab-file','#lab-save','#lab-open','#lab-publish','#lab-run','#studio-game-package','#divina-comedia','#titanic']
export async function publishedSnapshot(page,expected,before){
 const raw=await page.locator('#travessia-world').textContent()
 const document=JSON.parse(raw),sha256=createHash('sha256').update(raw).digest('hex')
 assert.deepEqual(document,expected)
 if(before)assert.equal(sha256,before.sha256,'published document bytes unchanged')
 for(const selector of forbidden)assert.equal(await page.locator(selector).count(),0,selector)
 assert.equal(await page.locator('#lab-panel').evaluate(n=>typeof n.workspacePort),'undefined')
 return {document,sha256}
}
export async function publishedReturned(page){
 await page.waitForSelector('#lab-panel[data-session="replay"] #lab-authored-session-menu[data-menu-state="replay"]:not([hidden])')
 assert.equal(await page.locator('#lab-player-motion').isVisible(),false,'native player left before replay menu')
 assert.equal(await page.locator('#lab-exit-player').isVisible(),false)
}
export async function leaveStudioOrPublished(page){
 await page.keyboard.press('Escape')
 if(await page.locator('#ws').count())await page.waitForSelector('#ws:not([data-play])')
 else await publishedReturned(page)
}
