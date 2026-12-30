// Small original line illustrations used by the game HUD. No external assets.
const shapes={
 hand:'<path d="M8 12V5a1.5 1.5 0 0 1 3 0v6-7a1.5 1.5 0 0 1 3 0v7-5a1.5 1.5 0 0 1 3 0v6-3a1.5 1.5 0 0 1 3 0v5c0 4.2-2.7 7-6.5 7H12c-2.3 0-3.9-1.5-5-3.3l-3-4.5a1.5 1.5 0 0 1 2.4-1.8l1.6 2.1Z"/>',
 axe:'<path d="m5 21 10-13 3 2L8 23Z" class="handle"/><path d="M11 4c4-2 8-1 11 2l-3 8-5-3-1-5-3 1Z" class="metal"/>',
 pick:'<path d="m5 21 10-14 2 2L8 23Z" class="handle"/><path d="M3 9C8 2 16 1 23 7l-1 2c-6-3-12-2-18 2Z" class="metal"/>',
 hoe:'<path d="m5 20 12-15 2 2L8 22Z" class="handle"/><path d="m4 13 7 5 3 3-2 2-8-3-3-4Z" class="metal"/>',
 place:'<path d="m3 8 9-5 9 5-9 5Z M3 8v9l9 5 9-5V8M12 13v9"/><path d="m12 1v6m-3-3 3 3 3-3" class="accent"/>',
 till:'<path d="m4 17 4-2 4 2 4-2 4 2M3 21h18M15 3l3 2-8 12-2-2Z" class="handle"/><path d="m5 11 7 4-2 5-7-3Z" class="metal"/>',
 seed:'<path d="M12 22v-9M12 15C5 15 3 11 4 6c5 0 8 3 8 9Zm0-4C13 5 17 3 21 3c1 5-3 9-9 8Z" class="plant"/><path d="M8 22h8"/>',
 flask:'<path d="M11 3h4v4l4 4v9H5v-9l5-4V3Z"/><path d="M9 3h7M8 16c2-1 3 1 5 0s3-1 4 0M5 13l-2 1v4l2 1" class="accent"/>',
 shed:'<path d="m2 10 10-7 10 7M5 10v11h14V10M9 21v-8h6v8" class="handle"/><path d="M3 10h18" class="accent"/>',
 twig:'<path d="m4 21 13-17M8 16 4 9M12 12l8-1M15 7l-1-4" class="handle"/>',
 stone:'<path d="m3 15 3-7 7-4 7 5 1 8-8 4-8-2Z" class="metal"/><path d="m6 8 7 5 7-4M13 13v8"/>',
 wood:'<path d="m4 6 10-3 6 3v12l-10 3-6-3Z" class="handle"/><path d="m4 6 6 3 10-3M10 9v12M7 13l-1 4m7-6 5-2m-5 6 5-2"/>',
 grain:'<path d="M12 22V4M12 9c-4 0-6-2-6-5 4 0 6 2 6 5Zm0 5c-4 0-6-2-6-5 4 0 6 2 6 5Zm0 5c-4 0-6-2-6-5 4 0 6 2 6 5ZM12 9c4 0 6-2 6-5-4 0-6 2-6 5Zm0 5c4 0 6-2 6-5-4 0-6 2-6 5Zm0 5c4 0 6-2 6-5-4 0-6 2-6 5Z" class="accent"/>',
 board:'<path d="m3 6 14-3 4 3-14 3Z M3 6v5l4 3 14-3V6M7 9v5M3 15l14-3 4 3-14 3Z M3 15v4l4 3 14-3v-4M7 18v4" class="handle"/>',
 fence:'<path d="M4 5v16m8-16v16m8-16v16M2 9h20M2 16h20" class="handle"/>',
 room:'<path d="m2 12 10-7 10 7-10 7Z M2 12v5l10 5 10-5v-5M12 19v3" class="accent"/>',
 floor:'<path d="m2 9 10-5 10 5-10 5Z M2 9v4l10 5 10-5V9M12 14v4" class="handle"/>',
 wall:'<path d="M3 4h18v16H3zM3 9h18M3 14h18M9 4v5m6 0v5m-6 0v6" class="metal"/>',
 door:'<path d="M5 21V3h14v18M8 21V6h8v15m-3-8h1" class="handle"/>',
 window:'<path d="M3 5h18v14H3zM12 5v14M3 12h18" class="metal"/>',
 stairs:'<path d="M3 21v-5h6v-5h6V6h6v15Z M3 21h18" class="handle"/>',
 roof:'<path d="m2 12 10-8 10 8-10 8Z M12 4v16M6 9l11 8" class="accent"/>',
 erase:'<path d="m4 14 10-10 6 6-10 10H7Z M9 9l6 6M12 20h9"/>',
 pack:'<path d="M8 6V4a4 4 0 0 1 8 0v2M7 6h10l3 4v11H4V10ZM4 12h16M9 12v4h6v-4"/>',
 map:'<path d="m3 5 6-2 6 3 6-2v15l-6 2-6-3-6 2ZM9 3v15m6-12v15"/>',
 save:'<path d="M4 4h13l3 3v13H4Z M8 4v6h8V4M8 20v-6h8v6"/>',
 help:'<path d="M9 8a3 3 0 1 1 5 2c-1 1-2 2-2 4m0 3h.01"/><circle cx="12" cy="12" r="10"/>',
 box:'<path d="m3 8 9-5 9 5-9 5ZM3 8v9l9 5 9-5V8M12 13v9"/>',
}
export function hudIcon(name){
 const shape=shapes[name]??shapes.box
 return '<svg class="hud-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round">'+shape+'</svg>'
}
