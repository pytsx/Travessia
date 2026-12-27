export const style = `
:is(#hand-panel,#ws:is([data-document=hands],[data-document=body],[data-document=face])) {
  --mint:#85dcc7;--hs-edge:#344044;--hs-dark:#151c20;
  font-size:13px;color:#e1e9ec;background:var(--hs-dark);
  & :is(button,input,select){font-size:13px;padding:6px 9px}
  & input{accent-color:var(--gold);font-variant-numeric:tabular-nums}
  & input[type=range]{margin:0;padding:0}
  & :is(button,input,select):focus-visible{outline:2px solid var(--mint);outline-offset:1px}
  & :is(button,select){white-space:nowrap}
  & label{margin:0;font-size:12px;color:#b6c4ca;gap:4px}
  & h2{color:var(--gold);margin:0;font-size:11px}
  & aside{min-width:0;background:#191f23;padding:15px;overflow:auto;scrollbar-width:thin}
  & p{color:var(--dim);line-height:1.5}
  & .hs-spacer{flex:1}
  & :is(.hs-bar,.hs-row){display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  & .hs-bar{padding:9px 18px;border-block:1px solid var(--hs-edge)}
  & .hs-bar strong{font-weight:550}
  & :is(.hs-bar,.hs-tools,.hs-options,#hand-transport) label{display:flex;align-items:center}
  & .hs-work{display:grid;grid-template-columns:clamp(218px,18vw,302px) minmax(0,1fr) clamp(248px,20vw,310px);
    height:clamp(340px,calc(100dvh - 430px),860px)}
  & .hs-shelf{display:flex;flex-direction:column;gap:10px;border-right:1px solid var(--hs-edge)}
  & .hs-shelf .hs-row{justify-content:space-between}
  & .hs-center{position:relative;display:flex;flex-direction:column;min-width:0;overflow:hidden}
  & .hs-tools{padding:9px 14px}
  & .hs-views{display:flex;position:absolute;top:64px;left:0;width:100%;pointer-events:none;justify-content:space-around}
  & .hs-views span{background:#10191fd6;border-radius:4px;padding:4px 10px;font-size:11px;letter-spacing:.08em;text-transform:uppercase}
  & .hs-note{padding:9px 14px;color:var(--dim);font-size:12px;justify-content:space-between}
  & .hs-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 10px}
  & .hs-grid label{min-width:0}
  & .hs-grid :is(input,select){width:100%;color:#f2f5f6}
  & .hs-gain{margin:10px 0;grid-template-columns:1fr auto}
  & .hs-gain input{grid-column:1/-1;width:100%}
  & .hs-bottom{border-top:1px solid var(--hs-edge);padding:0 16px 12px}
  & .hs-options{padding:8px 0;color:var(--dim);font-size:12px}
  & .hs-options input[type=number]{width:64px}
  & dialog{background:#1c252a;border-radius:12px;color:#eef2f5;padding:24px;border:1px solid #45555e;width:min(450px,94vw)}
  & dialog::backdrop{background:#03090cb0}
  & dialog :is(label,h2){margin:0 0 14px}
  & dialog .hs-row{justify-content:flex-end;margin-top:16px}
}
#hand-id{width:175px}
#hand-revision{width:54px}
#hand-library{max-width:215px}
#hand-count,#hand-summary{color:var(--dim);font-variant-numeric:tabular-nums}
#hand-list{overflow-y:auto;flex:1;scrollbar-width:thin}
#hand-list button{width:100%;text-align:left;display:flex;gap:8px;align-items:center;background:transparent;border-color:transparent;
  padding:8px 5px;white-space:normal;font-size:13px}
#hand-list button:hover{background:#283438;border-color:#405157}
#hand-list button::before{content:"＋";color:var(--mint);font-size:15px}
#hand-list small{color:#94a8b2;margin-left:auto;white-space:nowrap}
#hand-list h3{font-size:11px;letter-spacing:.1em;font-weight:500;color:#86b0bb;text-transform:uppercase;margin:10px 0 6px;border-bottom:1px solid var(--line);padding-bottom:6px}
#hand-screen{flex:1;min-height:0;background:linear-gradient(90deg,#192832 50%,#23323a 50%);display:grid;grid-template-rows:minmax(0,1fr);place-items:center;overflow:hidden}
#hand-screen canvas{display:block;max-width:100%;max-height:100%;width:100%;height:100%;object-fit:contain}
#hand-status{color:var(--mint);font-weight:550}
#hand-status[data-error]{color:#ffb6a2}
#hand-inspector{border-left:1px solid var(--hs-edge)}
#hand-inspector .hs-row{justify-content:space-between}
#hand-fields{border:0;padding:0;margin:0;min-width:0}
#hand-title{display:block;margin:8px 0 12px;font-size:16px;font-weight:550;overflow-wrap:anywhere}
#hand-angle,#hand-zoom{width:80px}
#hand-mask{display:grid;gap:5px;margin-top:8px}
#hand-mask div{display:grid;grid-template-columns:1fr 30px 30px 30px;gap:5px}
#hand-mask button{font-size:11px;padding:4px 6px}
:is(#hand-panel,#ws:is([data-document=hands],[data-document=body],[data-document=face])) button[aria-pressed=true]{background:#254941;color:#abeddd;border-color:#46877a}
#hand-transport{padding:10px 0;border-bottom:1px solid var(--line)}
#hand-play{min-width:100px}
#hand-clock{min-width:110px;font-variant-numeric:tabular-nums;text-align:right}
#hand-phase{flex:1}
#hand-timeline{overflow:auto;max-height:235px;scrollbar-width:thin;--gutter:105px;--row:29px}
#hand-timeline .hs-sheet{position:relative;padding:0 2px 0 var(--gutter);min-width:600px}
#hand-timeline .hs-lane{position:relative;height:var(--row);background-color:#192227;border-top:1px solid #303d43;
  background-image:linear-gradient(90deg,#37434a 1px,transparent 1px)}
#hand-timeline .hs-label{position:sticky;left:0;background:#151c20;color:#c4d0d6;display:block;width:var(--gutter);
  margin-left:calc(-1 * var(--gutter));padding:6px 0;height:100%;font-size:12px;z-index:3}
#hand-timeline .hs-ruler{height:39px;background:none;cursor:crosshair}
#hand-timeline .hs-tick{position:absolute;top:1px;font-size:11px;color:#a2b3ba;pointer-events:none;font-variant-numeric:tabular-nums}
#hand-timeline .hs-marker{position:absolute;top:17px;transform:translateX(-5px);border:0;background:none;color:var(--gold);font-size:11px;padding:1px}
#hand-timeline .hs-clip{position:absolute;top:3px;bottom:3px;display:flex;align-items:center;padding:0 9px;
  border:1px solid #48897e;background:#234e48;color:#bcf1e4;border-radius:5px;cursor:grab;user-select:none;touch-action:none;min-width:6px}
#hand-timeline .hs-clip span{pointer-events:none;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-size:12px;font-weight:550}
#hand-timeline .hs-clip i{position:absolute;right:0;height:100%;width:10px;cursor:ew-resize}
#hand-timeline .hs-clip i:after{content:"";position:absolute;right:3px;top:25%;height:50%;border-right:2px solid currentColor;opacity:.55}
#hand-timeline [data-lane="r"] button{background:#263e59;color:#bfdcfc;border-color:#466d99}
#hand-timeline [data-lane="base"] button{background:#2d393f;color:#c8dbe1;border-color:#46585f}
#hand-timeline [data-lane="wrist"] button{background:#343647;color:#d2cfea;border-color:#575879}
#hand-timeline [data-lane="digits"] button{background:#4a3352;color:#f7d3ff;border-color:#895e92}
#hand-timeline .hs-clip[aria-current=true]{outline:2px solid var(--gold);outline-offset:0;color:#fff0cc;z-index:1}
#hand-head{position:absolute;pointer-events:none;width:2px;background:var(--gold);top:0;bottom:0;z-index:2}
#hand-head::before{content:"";position:absolute;top:0;left:-4px;width:10px;height:8px;clip-path:polygon(0 0,100% 0,50% 100%,0 100%);background:var(--gold)}
@media(max-width:1050px){:is(#hand-panel,#ws:is([data-document=hands],[data-document=body],[data-document=face])) .hs-work{grid-template-columns:200px minmax(0,1fr) 230px}:is(#hand-panel,#ws:is([data-document=hands],[data-document=body],[data-document=face])) .hs-views{top:96px}}
@media(max-width:900px){:is(#hand-panel,#ws:is([data-document=hands],[data-document=body],[data-document=face])) .hs-work{grid-template-columns:1fr 1fr;height:auto}:is(#hand-panel,#ws:is([data-document=hands],[data-document=body],[data-document=face])) .hs-center{grid-column:1/-1;grid-row:1}:is(#hand-panel,#ws:is([data-document=hands],[data-document=body],[data-document=face])) aside{height:410px}:is(#hand-panel,#ws:is([data-document=hands],[data-document=body],[data-document=face])) .hs-views{top:95px}}
`
