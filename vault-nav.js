/* ============================================================
   VAULT NAV
   Injects one consistent header/nav into every page.
   Requires vault-core.js to be loaded first.
   Usage: <div id="vault-nav"></div> then <script src="vault-nav.js"></script>
   ============================================================ */
(function () {
  // Five tabs (user, 2026-10-20: "a little convoluted"): the main row is one tab per
  // group, opening its first page; a group with more than one page shows them as a
  // second row under it. Start/Sit, Waivers, Playoff Schedule and Rookie Draft were
  // removed; Season Report and the contend-or-rebuild plan live in the team view.
  // Workspaces are organized around user tasks, not implementation modules.
  const GROUPS = [
    {label:'My Team',tabs:[{key:'today',short:'Dashboard',label:'My Team',href:'today.html'}]},
    {label:'League',tabs:[
      {key:'overview',short:'Teams & standings',label:'League',href:'app.html'},
      {key:'analyzer',short:'Team profile',label:'Team profile',href:'team-analyzer.html'},
      {key:'activity',short:'Transactions',label:'League Activity',href:'activity.html'},
      {key:'playoffs',short:'Playoffs',label:'Playoff Race',href:'playoffs.html'},
      {key:'recap',short:'Weekly results',label:'Weekly Recap',href:'weekly_recap.html'},
      {key:'history',short:'History',label:'League History',href:'league_history.html'}
    ]},
    {label:'Trades',tabs:[{key:'trade',short:'Build a trade',label:'Trade Calculator & Coach',href:'trade.html'},{key:'grades',short:'Trade grades',label:'Trade Grades',href:'trade_grades.html'},{key:'managers',short:'Managers',label:'Manager performance',href:'managers.html'},{key:'database',short:'Trade search',label:'Trade Database',href:'trade_database.html'}]},
    {label:'Market',tabs:[
      {key:'market',short:'Players',label:'Player Market',href:'market.html'},
      {key:'rankings',short:'Rankings',label:'Player Rankings',href:'player_rankings.html'},
      {key:'compare',short:'Compare',label:'Compare Players',href:'compare.html'}
    ]},
    {label:'Draft',tabs:[{key:'draft',short:'Draft center',label:'Draft Center',href:'draft.html'}]}
  ];
  const RESEARCH={key:'lab',label:'Trade Lab · research',href:'trade_lab.html'};
  const TABS=[...GROUPS.flatMap(g=>g.tabs),RESEARCH];
  const ICONS={
    'My Team':'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    League:'<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4ZM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3"/>',
    Trades:'<path d="M4 8h13M13 4l4 4-4 4M20 16H7M11 12l-4 4 4 4"/>',
    Market:'<path d="M4 19h16M6 15l4-5 4 3 5-7"/>',
    Draft:'<path d="M9 5h11M9 12h11M9 19h11M4 4h1v3M4 11h2l-2 3h2M4 18h2v3H4"/>'
  };
  const TAB_NAME={'My Team':'My Team',Trades:'Trade Center'};
  const INFO=[
    {key:'method',label:'How We Grade',href:'how_we_grade.html'},
    {key:'proof',label:'Does It Work?',href:'proof.html'},
    {key:'patch',label:'Patch Notes',href:'patch_notes.html'},
    {key:'status',label:'Control Center',href:'status.html'}
  ];

  function currentPage() {
    // Normalize both sides to extension-less basenames before comparing — some
    // static hosts (the local "serve" dev server included) redirect ".html" URLs
    // to a clean-URL form, so location.pathname doesn't reliably end in ".html".
    const file = (location.pathname.split('/').pop() || 'index.html').replace(/\.html$/, '');
    const found = [...TABS, ...INFO].find(t => t.href.replace(/\.html$/, '') === file);
    return found?.key || (file === 'index' || file === '' ? 'home' : '');
  }

  // Every tool needs your league and your team (user, 2026-10-20): the home page is
  // the way in. A tool opened without both (no league in the link or saved, or no
  // team saved for that league) goes to the home page, which asks for them and comes
  // back here. The home page and the info pages stay open to anyone.
  const isTool = TABS.some(t => t.key === currentPage());
  if (isTool) {
    const lid = Vault.getLeagueId();
    // An offer link (Copy offer link) opens on the trade for whoever gets it, saved team or not.
    const q = new URLSearchParams(location.search);
    const offerLink = /\/trade(\.html)?$/.test(location.pathname) && q.get('a') && q.get('b') && q.get('by');
    if (!lid || (!Vault.getMyTeamId(lid) && !offerLink)) {
      // This document can be replaced before its first paint. A cross-document
      // transition has no old frame to capture on a cold deep link.
      const style = document.createElement('style');
      style.textContent = '@view-transition { navigation: none; }';
      document.head.append(style);
      location.replace(Vault.pickLeagueLink());
      return;
    }
  }

  // A line under the nav: an old season, or an IDP league.
  const notice = (inner, id = '') => `<div ${id ? `id="${id}"` : ''} class="card rounded-vault-sm px-4 py-3 text-[13px] text-zinc-300 flex flex-wrap items-center gap-x-3 gap-y-2">${inner}</div>`;

  function render() {
    const mount = document.getElementById('vault-nav');
    if (!mount) return;
    const active = currentPage();
    const leagueId = Vault.getLeagueId();

    // One canonical workspace catalog, used by the desktop sidebar, phone directory
    // and local workspace view navigation. Existing documents remain addressable.
    const shell=isTool||!!(leagueId&&Vault.getMyTeamId(leagueId)&&INFO.some(t=>t.key===active));
    const allPages=[...TABS,...INFO];
    const categories=[
      {name:'Home',group:'My Team',workspaces:[
        {key:'today',name:'Dashboard',aliases:'home my team summary'},
        {key:'analyzer',name:'Team Analyzer',aliases:'my team rosters team profile roster analysis'}
      ]},
      {name:'League',group:'League',workspaces:[
        {key:'overview',name:'Team Rankings',aliases:'league overview standings dynasty value roster rankings teams'},
        {key:'activity',name:'Transactions',aliases:'league activity waivers adds drops transaction timeline'},
        {key:'playoffs',name:'League Performance',aliases:'playoff race weekly results league history season record',views:[['playoffs','Playoffs','playoff race odds'],['recap','Weekly results','weekly recap matchups'],['history','Season history','league history past seasons']]},
        {key:'draft',name:'Draft Center',aliases:'rookie draft picks capital order'}
      ]},
      {name:'Trade',group:'Trades',workspaces:[
        {key:'trade',name:'Trade Center',aliases:'trade calculator coach build offer negotiations trade grades completed trades trade outcomes lineage',views:[['trade','Calculator','trade calculator coach build offer negotiations'],['grades','Trade Grades','trade grades league trades completed trades then vs now trade outcomes asset lineage']]},
        {key:'managers',name:'Manager Center',aliases:'manager performance trade impact scouting'},
        {key:'database',name:'Trade Database',aliases:'trade search historical trades trade archive'}
      ]},
      {name:'Market',group:'Market',workspaces:[
        {key:'market',name:'Player Center',aliases:'player market player values player rankings compare players',views:[['market','Market & profiles','player market values profiles'],['rankings','Rankings','player rankings projections'],['compare','Compare players','player comparison head to head']]}
      ]},
      {name:'Research & support',group:null,workspaces:[
        {key:'lab',name:'Research Center',aliases:'trade lab how we grade does it work methodology accuracy proof validation research',views:[['lab','Trade Lab','research trade lab evidence'],['method','Methodology','how we grade grading model'],['proof','Validation','does it work accuracy proof']]},
        {key:'status',name:'Control Center',aliases:'control center data health crawler progress patch notes updates',views:[['status','System health','control center data health crawler status'],['patch','Patch notes','release notes updates changes']]}
      ]}
    ];
    const workspaces=categories.flatMap(c=>c.workspaces);
    const currentWorkspace=workspaces.find(w=>w.key===active||w.views?.some(v=>v[0]===active));
    const currentCategory=categories.find(c=>c.workspaces.includes(currentWorkspace));
    const activeGroup=GROUPS.find(g=>g.label===currentCategory?.group);
    const pageByKey=k=>allPages.find(t=>t.key===k);
    const pageName=t=>{const w=workspaces.find(w=>w.key===t?.key||w.views?.some(v=>v[0]===t?.key));return w?.name||t?.label||'The Vault';};
    const hrefFor=(key,preserve=false)=>{
      const page=pageByKey(key);if(!page)return '#';
      const u=new URL(Vault.linkTo(page.href,leagueId),location.href);
      if(preserve){
        const from=new URLSearchParams(location.search);
        if(['grades','activity','managers'].includes(key)){
          const team=from.get('team');if(team&&/^(?:mine|all|[0-9]{1,24})$/.test(team)&&team!=='all')u.searchParams.set('team',team);
        }
        if(currentWorkspace.key==='market'&&['market','compare'].includes(key)){
          const p=from.get('p');if(p){const first=p.split(',').filter(Boolean)[0];if(key==='market'&&first)u.searchParams.set('p',first);else if(key==='compare')u.searchParams.set('p',p);}
        }
      }
      return u.href;
    };
    const groupLabel=g=>g.label==='My Team'?'Home':g.label==='Trades'?'Trade':g.label;
    const tabsHtml=GROUPS.filter(g=>!shell||g.label!=='Draft').map(g=>`<a href="${Vault.escapeHtml(Vault.linkTo(g.tabs[0].href,leagueId))}" ${g===activeGroup?'aria-current="page"':''} class="relative px-3 py-1.5 rounded-lg text-[14px] font-medium whitespace-nowrap shrink-0 ${g===activeGroup?'text-white bg-white/[0.07]':'text-zinc-400 hover:text-white'}"><svg class="vn-group-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">${ICONS[g.label]}</svg><span>${groupLabel(g)}</span></a>`).join('');
    const navLink=w=>`<a data-workspace-key="${w.key}" data-nav-search="${Vault.escapeHtml(w.aliases||'')}" class="v2-destination" href="${Vault.escapeHtml(hrefFor(w.key))}" ${w===currentWorkspace?'aria-current="page"':''}>${Vault.escapeHtml(w.name)}</a>`;
    const destinationSections=categories.map(c=>`<section class="v2-nav-section" aria-label="${c.name}"><h2>${c.name}</h2>${c.workspaces.map(navLink).join('')}</section>`).join('');
    // Every bottom-tab destination immediately exposes its sibling tools. Trade
    // Center's calculator and completed trade grades are first-class view links.
    const categoryViews=(currentCategory?.workspaces||[]).flatMap(w=>w.key==='trade'?w.views:[[w.key,w.name]]);
    const workspaceViews=currentWorkspace?.key==='trade'?[]:currentWorkspace?.views||[];
    const links=(views,kind)=>views.map(([key,label])=>`<a data-workspace-view="${key}" href="${Vault.escapeHtml(hrefFor(key,true))}" ${(kind==='category'?(key===active||key===currentWorkspace?.key&&currentWorkspace?.key!=='trade'):active===key)?'aria-current="page"':''}>${Vault.escapeHtml(label)}</a>`).join('');
    const workspaceHtml=(categoryViews.length>1?`<div class="vn-workspace vn-category"><nav class="vn-workspace-tabs" aria-label="${Vault.escapeHtml(currentCategory.name)} tools">${links(categoryViews,'category')}</nav></div>`:'')+(workspaceViews.length>1?`<div class="vn-workspace vn-local-views"><div class="vn-workspace-label">${Vault.escapeHtml(currentWorkspace.name)}</div><nav class="vn-workspace-tabs" aria-label="${Vault.escapeHtml(currentWorkspace.name)} views">${links(workspaceViews,'local')}</nav></div>`:'');
    const sidebarHtml=shell?`<aside class="vn-sidebar v2-sidebar" aria-label="Desktop workspaces"><a class="v2-brand" href="${Vault.linkTo('today.html',leagueId)}"><img src="brand/vault-dial-128.png" alt="" width="32" height="32"><span><strong>The Vault</strong><small>DYNASTY FRONT OFFICE</small></span></a><nav aria-label="Workspaces">${destinationSections}</nav><a class="v2-switch" href="index.html">Switch league <span aria-hidden="true">›</span></a></aside>`:'';
    const directoryHtml=shell?`<dialog id="v2Directory" aria-labelledby="v2DirectoryTitle"><div class="v2-directory-head"><h2 id="v2DirectoryTitle" tabindex="-1">All tools</h2><button type="button" id="v2DirectoryClose" aria-label="Close workspace directory">✕</button></div><label for="v2DirectorySearch" class="sr-only">Find a workspace</label><input id="v2DirectorySearch" type="search" placeholder="Find tools, players, teams, or ‘trades player’…" autocomplete="off"><div id="v2DirectoryResults">${destinationSections}</div><a class="v2-switch" href="index.html">Switch league <span aria-hidden="true">›</span></a><div id="v3EntityResults" aria-live="polite"></div><p id="v2DirectoryEmpty" hidden>No matching workspace, player or team.</p></dialog>`:'';
    document.body.classList.toggle('vn-app-shell',shell);
    document.body.classList.toggle('vault-v2',shell);
    const barHtml = `<nav class="vn-bar" aria-label="Pages">${GROUPS.filter(g=>!shell||g.label!=="Draft").map(g => {
      const on = g === activeGroup;
      return `<a href="${Vault.linkTo(g.tabs[0].href, leagueId)}" aria-label="${g.label}" ${on ? 'aria-current="page"' : ''} class="${on ? 'text-amber-300' : 'text-zinc-400'}"><svg class="size-[22px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[g.label]}</svg><span>${shell?(g.label==='My Team'?'Home':g.label==='Trades'?'Trade':g.label):(TAB_NAME[g.label]||g.label)}</span></a>`;
    }).join('')}${shell?`<button id="vnAllTools" type="button" aria-haspopup="dialog" aria-controls="v2Directory" aria-expanded="false" class="${currentCategory?.group==null&&currentWorkspace?'text-amber-300':'text-zinc-400'}"><svg viewBox="0 0 24 24" width="22" height="22" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg><span>All tools</span></button>`:''}</nav>`;
    // How We Grade, Patch Notes, Data status and Switch League sit behind one button.
    const switchLink = `<a href="${leagueId ? 'index.html' : Vault.escapeHtml(Vault.pickLeagueLink())}" class="block px-3 py-2.5 sm:py-2 rounded-lg text-[14px] sm:text-[13px] text-zinc-200 hover:bg-white/[0.05]">${leagueId ? 'Switch League' : 'Pick your league'}</a>`;
    const moreHtml = `
      <div class="relative shrink-0">
        <button id="vnMore" type="button" aria-label="More pages" aria-expanded="false" aria-controls="vnMoreMenu" class="btn-ghost size-8 grid place-items-center"><svg class="size-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></button>
        <div id="vnMoreMenu" class="hidden absolute right-0 top-full mt-2 z-50 w-[200px] rounded-xl border border-white/10 bg-[#14161a] shadow-2xl p-1.5">
          ${(shell?[]:[RESEARCH,...INFO]).map(t => `<a href="${Vault.linkTo(t.href, leagueId)}" ${active === t.key ? 'aria-current="page"' : ''} class="block px-3 py-2.5 sm:py-2 rounded-lg text-[14px] sm:text-[13px] ${active === t.key ? 'bg-amber-400/10 text-amber-100' : 'text-zinc-200 hover:bg-white/[0.05]'}">${t.label}</a>`).join('')}
          <div class="my-1 border-t border-white/[0.07]"></div>
          ${switchLink}
          ${shell?'<div class="vn-preferences"><label for="vnDensity">Table density</label><select id="vnDensity" class="vault-input"><option value="compact">Compact</option><option value="comfortable">Comfortable</option></select><button type="button" id="vnSidebarToggle" class="vn-desktop-only">Collapse sidebar</button></div>':''}
        </div>
      </div>`;

    // The page's content (its <main>, or the block right after the nav) is the
    // "Skip to content" target, so keyboard users don't tab through the nav on
    // every page.
    const main = document.querySelector('main') || mount.nextElementSibling;
    if (main) {
      if (!main.id) main.id = 'main';
      if (main.tagName !== 'MAIN') main.setAttribute('role', 'main');
      main.tabIndex = -1;
    }
    // Page load messages ("Loading league…", errors) are read out by screen readers.
    const status = document.getElementById('status');
    if (status && !status.hasAttribute('role')) status.setAttribute('role', 'status');

    // Which nav shows (tabs in the top row on wide screens, a bottom bar on phones) is
    // set here, not by the stylesheet: right after a deploy a browser can pair
    // this script with a cached older stylesheet, and the nav must still show.
    if (!document.getElementById('vn-style')) {
      const st = document.createElement('style');
      st.id = 'vn-style';
      st.textContent = `.vn-tabs{display:none}.vn-bar{position:fixed;left:0;right:0;bottom:0;z-index:40;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));padding-bottom:env(safe-area-inset-bottom);background:#0c0d10;border-top:1px solid rgba(255,255,255,.08)}
.vn-bar a{display:flex;flex-direction:column;align-items:center;gap:3px;padding:8px 0 7px;font-size:11px;font-weight:500;line-height:1}
body{padding-bottom:calc(60px + env(safe-area-inset-bottom))}#verdictDock{bottom:calc(68px + env(safe-area-inset-bottom))}
.scrollbar-none{scrollbar-width:none}.scrollbar-none::-webkit-scrollbar{display:none}
@media (min-width:768px){.vn-tabs{display:flex}.vn-bar{display:none}body{padding-bottom:0}#verdictDock{bottom:12px}}
@media print{.vn-bar{display:none}}
.vn-group-icon{width:18px;height:18px;flex:none}.vn-tabs>a{gap:7px}.vn-tabs{padding:4px;background:#0c1118;border:1px solid rgba(211,220,235,.10);border-radius:12px}.vn-tabs>a[aria-current]{box-shadow:inset 0 0 0 1px rgba(227,176,75,.18)}.vn-bar a{min-height:54px}.vn-bar a:focus-visible,.vn-tabs a:focus-visible{outline:2px solid #e3b04b;outline-offset:-2px}
@media(min-width:768px) and (max-width:1050px){.vn-group-icon{display:none}.vn-tabs>a{padding-inline:8px}}
.vn-sidebar{display:none}
@media(min-width:1280px){body.vn-app-shell{padding-left:204px}.vn-app-shell #vault-nav .vn-tabs,.vn-app-shell #vault-nav header [role=group]{display:none}.vn-app-shell .vn-sidebar{display:block;position:fixed;inset:0 auto 0 0;width:204px;z-index:35;overflow-y:auto;overscroll-behavior:contain;background:#10151d;border-right:1px solid #303947;padding:80px 12px 20px}.vn-app-shell .vn-side-title{font-size:10px;font-weight:650;color:#a9b4c3;letter-spacing:.08em;padding:8px 10px}.vn-side-primary,.vn-side-research,.vn-side-sub a{display:flex;align-items:center;gap:9px;padding:10px;border-radius:8px;font-size:13px;color:#c7d0dc;text-decoration:none;min-height:40px}.vn-side-primary svg{width:18px;height:18px;flex:none}.vn-side-primary.vn-active,.vn-side-sub a[aria-current],.vn-side-research[aria-current]{color:#ebc97d;background:#30291d}.vn-side-primary:hover,.vn-side-research:hover,.vn-side-sub a:hover{background:#222b37}.vn-side-sub{margin:2px 0 6px 14px;padding-left:7px;border-left:1px solid #354151}.vn-side-sub a{font-size:12px;min-height:34px;padding:7px 8px}.vn-side-advanced{margin-top:20px;border-top:1px solid #303947}.vn-sidebar a:focus-visible{outline:2px solid #e3b04b;outline-offset:-2px}.vn-app-shell .trade-workspace #tradeBar,.vn-app-shell .trade-workspace .trade-placeholder{top:16px;max-height:calc(100dvh - 32px)}}
@media print{body.vn-app-shell{padding-left:0}.vn-sidebar{display:none!important}}
.vn-preferences{display:grid;gap:6px;padding:8px;border-top:1px solid var(--line-strong);font-size:12px;color:var(--text-2)}
.vn-preferences select,.vn-preferences button{width:100%;font-size:12px;min-height:34px;border-radius:6px;border:1px solid var(--line-strong);background:var(--surface-2);color:var(--text);padding:5px}
.vn-desktop-only{display:none}
@media(min-width:1280px){
 .vn-preferences .vn-desktop-only{display:block}
 .vn-app-shell .vn-sidebar{background:var(--bg);padding-top:72px}
 .vn-app-shell .vn-side-primary,.vn-app-shell .vn-side-sub a,.vn-app-shell .vn-side-research{min-height:34px;padding-block:7px}
 body.vn-app-shell.vn-sidebar-collapsed{padding-left:0}
 .vn-app-shell.vn-sidebar-collapsed .vn-sidebar{display:none}
 .vn-app-shell.vn-sidebar-collapsed #vault-nav .vn-tabs,.vn-app-shell.vn-sidebar-collapsed #vault-nav header [role=group]{display:flex}
 .vn-app-shell .vn-side-primary.vn-active,.vn-app-shell .vn-side-sub a[aria-current]{background:var(--surface-2);color:var(--gold-hi)}
}

@media(max-width:767px){
 .vault-v2 #vault-nav .v2-header>div:first-child{padding:8px 12px;gap:8px}
 .vault-v2 #vault-nav .v2-top-brand,.vault-v2 #vault-nav #v2DirectoryOpen,.vault-v2 #vault-nav header [role=group]{display:none}
 .vault-v2 #vault-nav .v2-current span{display:block;font-size:12px}
 .vault-v2 #vault-nav .v2-current{flex:1;min-width:0}
 .vault-v2 #vault-nav .v2-header>div:first-child>div:last-child{flex:none;gap:5px}
 .vault-v2 #vault-nav #myTeamPick{max-width:100px}
 .vault-v2 #vault-nav .vn-bar button{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-height:54px;padding:8px 0 7px;font-size:11px;font-weight:600;line-height:1}
 .vault-v2 #vault-nav .vn-bar button:focus-visible{outline:2px solid #e3b04b;outline-offset:-2px}
 .vault-v2 #vault-nav #v2Directory{inset:auto 0 0;margin:0;width:100%;max-width:100%;max-height:calc(100dvh - max(12px,env(safe-area-inset-top)));padding:16px 16px calc(16px + env(safe-area-inset-bottom));border-radius:16px 16px 0 0;overscroll-behavior:contain}
 #v2Directory .v2-directory-head{margin-bottom:8px}#v2DirectoryClose{min-width:44px;min-height:44px}
 #v2DirectorySearch{font-size:16px}#v2DirectoryResults{gap:10px}
 #v2Directory .v2-nav-section{padding:8px 0;border-bottom:1px solid var(--line)}
 #v2Directory .v2-nav-section h2{font-size:11px;color:var(--gold-hi);padding:6px 10px}
 #v2Directory .v2-destination{min-height:44px;font-size:15px;justify-content:space-between;gap:8px}
 #v2Directory .v2-destination::after{content:'›';color:var(--text-2)}
}
/* Shared local view navigation remains visible on all screen sizes. */
.vn-workspace{max-width:1400px;margin:0 auto;padding:12px 18px 4px;display:flex;align-items:center;gap:16px;flex-wrap:wrap}
.vn-workspace-label{font-size:13px;font-weight:650;color:var(--gold-hi,#e3b04b)}
.vn-workspace-tabs{display:flex;flex-wrap:wrap;gap:6px;min-width:0}
.vn-workspace-tabs a{display:flex;align-items:center;justify-content:center;min-height:42px;padding:8px 14px;border:1px solid var(--line-strong,rgba(255,255,255,.18));border-radius:8px;color:var(--text-2,#a9b4c3);font-size:13px;text-decoration:none;line-height:1.3}
.vn-workspace-tabs a[aria-current=page]{background:var(--surface-2,#232d39);border-color:var(--gold,#e3b04b);color:var(--gold-hi,#e3b04b);font-weight:650}
.vn-workspace-tabs a:focus-visible{outline:2px solid #e3b04b;outline-offset:2px}
@media(max-width:767px){.vn-workspace{padding:10px 12px 4px;gap:6px;display:block}.vn-workspace-label{font-size:12px;margin-bottom:6px}.vn-workspace-tabs{display:grid;grid-template-columns:repeat(auto-fit,minmax(96px,1fr));gap:5px}.vn-workspace-tabs a{min-height:44px;padding:8px 5px;text-align:center;font-size:12px}}
@media(max-width:767px){.vn-category .vn-workspace-tabs{grid-template-columns:repeat(auto-fit,minmax(70px,1fr))}.vn-category .vn-workspace-tabs a{font-size:11px;min-height:40px}.vn-local-views{padding-top:4px}}
@media print{.vn-workspace{display:none}}
`;
      document.head.appendChild(st);
    }

    // Preserve the active league when contextual links connect the tools.
    document.querySelectorAll('a[data-vault-page]').forEach(a => { a.href = Vault.linkTo(a.dataset.vaultPage, leagueId); });
    mount.innerHTML = `
      ${main ? `<a href="#${main.id}" class="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2 focus:rounded-lg focus:bg-amber-400 focus:text-black focus:font-semibold">Skip to content</a>` : ''}
      <header class="v2-header z-40 border-b border-white/[0.07] bg-[#0c0d10]/95">
        <div class="max-w-[1400px] mx-auto px-4 sm:px-6 py-2 flex items-center gap-2 sm:gap-3">
          <a href="${leagueId && Vault.getMyTeamId(leagueId) ? Vault.linkTo('today.html',leagueId) : 'index.html'}" class="v2-top-brand flex items-center gap-2 shrink-0 md:mr-2" aria-label="The Vault home">
            <img src="brand/vault-dial-128.png" alt="" width="32" height="32" class="size-7 shrink-0">
            <span class="hidden sm:block text-[15px] font-semibold tracking-[-0.01em] text-zinc-100 whitespace-nowrap">The Vault</span>
          </a>
          ${shell?`<div class="v2-current"><strong id="vnLeagueName">Your league</strong><span>${Vault.escapeHtml(pageName(allPages.find(t=>t.key===active)))}</span></div><button id="v2DirectoryOpen" type="button" class="v2-go" aria-haspopup="dialog">All tools <kbd>Alt K</kbd></button>`:''}
          <nav aria-label="Pages" class="vn-tabs flex-1 min-w-0 items-center gap-0.5 overflow-x-auto scrollbar-none">${tabsHtml}</nav>
          <div class="flex flex-1 md:flex-none min-w-0 items-center justify-end gap-2">
            ${typeof PlayerCard !== 'undefined' ? '<button id="vnSearch" type="button" aria-label="Find a player or team" title="Find a player or team (Ctrl+K)" class="btn-ghost size-8 shrink-0 grid place-items-center"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg></button>' : ''}
            <select id="myTeamPick" data-search="Your team…" aria-label="Your team" title="Your team — pages open on it and mark it with a You tag" class="hidden min-w-0 max-w-[190px] bg-[#14161a] border border-white/10 rounded-lg px-2 py-1.5 text-[12px] text-zinc-200"></select>
            ${moreHtml}
          </div>
        </div>
        

      </header>
      ${workspaceHtml}
      <div id="vnNotices" class="max-w-[1400px] mx-auto px-4 sm:px-6 empty:hidden flex flex-col gap-2 pt-3"></div>
      ${sidebarHtml}${barHtml}${directoryHtml}`;
    // Recompute safe view context at click time (Compare Players updates its URL).
    mount.addEventListener('click',e=>{const link=e.target.closest('a[data-workspace-view]');if(link)link.href=hrefFor(link.dataset.workspaceView,true);});
    const directory=document.getElementById('v2Directory'),openDirectory=document.getElementById('v2DirectoryOpen');
    if(directory&&openDirectory){
      const search=document.getElementById('v2DirectorySearch'),empty=document.getElementById('v2DirectoryEmpty');
      const filter=()=>{
        const q=search.value.trim().toLowerCase(),words=q.split(/\s+/).filter(Boolean);
        const matches=s=>words.every(word=>s.toLowerCase().includes(word));
        let found=0;
        for(const section of directory.querySelectorAll('#v2DirectoryResults .v2-nav-section')){
          let count=0;
          for(const link of section.querySelectorAll('a[data-workspace-key]')){
            const w=workspaces.find(w=>w.key===link.dataset.workspaceKey);
            const views=words.length?(w.views||[]).filter(v=>matches(v[1]+' '+v[2])):[];
            const show=matches(section.getAttribute('aria-label')+' '+w.name+' '+w.aliases)||views.length>0;
            const direct=views.length===1?views[0]:null;
            link.href=hrefFor(direct?direct[0]:w.key);
            link.textContent=w.name+(direct?' · '+direct[1]:'');
            link.hidden=!show;
            if(show)count++;
          }
          section.hidden=count===0;found+=count;
        }
        empty.hidden=found!==0;
      };
      const mobileMenu=document.getElementById('vnAllTools');let opener=openDirectory;
      const show=(trigger=openDirectory)=>{if(directory.open)return;opener=trigger;search.value='';filter();directory.showModal();directory.scrollTop=0;mobileMenu?.setAttribute('aria-expanded','true');if(matchMedia('(max-width:767px)').matches)document.getElementById('v2DirectoryTitle').focus({preventScroll:true});else search.focus();};
      openDirectory.onclick=()=>show(openDirectory);if(mobileMenu)mobileMenu.onclick=()=>show(mobileMenu);document.getElementById('v2DirectoryClose').onclick=()=>directory.close();
      const entityBox=document.getElementById('v3EntityResults');let entitySearch=0,entityTimer=0;
      async function entities(){
        const q=search.value.trim(),generation=++entitySearch;entityBox.replaceChildren();
        if(q.length<2)return;
        const normalize=x=>Vault.normalizeName(String(x||''));
        const key=normalize(q);if(!key)return;
        const items=[];
        const archiveMatch=q.match(/^trades?\s+(.+)/i);
        if(archiveMatch){const target=new URL(Vault.linkTo('trade_database.html',leagueId),location.href);target.searchParams.set('archiveAsset',archiveMatch[1].slice(0,120));items.push({name:archiveMatch[1],kind:'Historical trade search',href:target.href});}
        const teamSelect=document.getElementById('myTeamPick');
        for(const o of teamSelect?.options||[]){if(o.value&&normalize(o.textContent).includes(key))items.push({name:o.textContent,kind:'League team',href:Vault.linkTo('team-analyzer.html',leagueId)+'&team='+encodeURIComponent(o.value)})}
        const pick=q.match(/^(20[0-9]{2})\s+(?:round\s*)?([1-9])(?:st|nd|rd|th)?$/i);
        if(pick)items.push({name:pick[1]+' round '+pick[2],kind:'Draft capital · Draft Center',href:Vault.linkTo('draft.html',leagueId)});
        try{const ktc=await Vault.fetchKtcValues();if(generation!==entitySearch||!directory.open)return;for(const p of (ktc.players||[]).filter(p=>normalize(p.name).includes(key)).slice(0,8))items.push({name:p.name,kind:'Player market · '+(p.pos||''),href:Vault.linkTo('market.html',leagueId)+'&p='+encodeURIComponent(normalize(p.name))})}catch{}
        if(generation!==entitySearch||!directory.open)return;
        if(items.length){
          empty.hidden=true;const section=document.createElement('section');section.className='v2-nav-section';const h=document.createElement('h2');h.textContent='Players & league teams';section.append(h);
          for(const item of items.slice(0,12)){const a=document.createElement('a');a.className='v2-destination';a.href=item.href;a.textContent=item.name+' · '+item.kind;section.append(a)}entityBox.append(section);
        }
      }
      search.oninput=()=>{filter();++entitySearch;clearTimeout(entityTimer);entityBox.replaceChildren();entityTimer=setTimeout(entities,180)};
      directory.addEventListener('close',()=>{++entitySearch;clearTimeout(entityTimer);entityBox.replaceChildren()});
      directory.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();directory.close();}});
      search.addEventListener('keydown',e=>{if(e.key==='Enter'){const hit=[...directory.querySelectorAll('.v2-destination')].find(a=>!a.hidden&&!a.closest('[hidden]'));if(hit){e.preventDefault();hit.click();}}});
      directory.addEventListener('close',()=>{mobileMenu?.setAttribute('aria-expanded','false');opener.focus({preventScroll:true});});
      document.addEventListener('keydown',e=>{if(e.altKey&&e.key.toLowerCase()==='k'){e.preventDefault();show(matchMedia('(max-width:767px)').matches&&mobileMenu?mobileMenu:openDirectory);}});
    }
    // Between phone and full desktop the row can still overflow: start it at the current tab.
    const row = mount.querySelector('.vn-tabs'), cur = row.querySelector('[aria-current]');
    if (cur && row.scrollWidth > row.clientWidth) row.scrollLeft = Math.max(0, cur.offsetLeft - row.offsetLeft - 24);
    const sub = mount.querySelector('header [role="group"]'), subCur = sub?.querySelector('[aria-current]');
    if (subCur && sub.scrollWidth > sub.clientWidth) sub.scrollLeft = Math.max(0, subCur.offsetLeft - sub.offsetLeft - 24);
    // The more menu opens and closes on its button, Escape, or a tap outside.
    const btn = document.getElementById('vnMore'), menu = document.getElementById('vnMoreMenu');
    const setOpen = open => { menu.classList.toggle('hidden', !open); btn.setAttribute('aria-expanded', String(open)); };
    btn.addEventListener('click', () => setOpen(menu.classList.contains('hidden')));
    const getPref=(key,fallback)=>{try{return localStorage.getItem(key)||fallback}catch{return fallback}};
    const putPref=(key,value)=>{try{localStorage.setItem(key,value)}catch{}};
    const density=document.getElementById('vnDensity'),sidebar=document.getElementById('vnSidebarToggle');
    if(density){density.value=getPref('vault_ui_density','compact')==='comfortable'?'comfortable':'compact';document.body.dataset.density=density.value;density.onchange=()=>{document.body.dataset.density=density.value;putPref('vault_ui_density',density.value)};}
    if(sidebar){const apply=closed=>{document.body.classList.toggle('vn-sidebar-collapsed',closed);sidebar.textContent=closed?'Expand sidebar':'Collapse sidebar';sidebar.setAttribute('aria-pressed',String(closed));};apply(getPref('vault_ui_sidebar','open')==='closed');sidebar.onclick=()=>{const closed=!document.body.classList.contains('vn-sidebar-collapsed');apply(closed);putPref('vault_ui_sidebar',closed?'closed':'open');};}

    document.addEventListener('click', e => { if (!menu.contains(e.target) && !btn.contains(e.target)) setOpen(false); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.classList.contains('hidden')) { setOpen(false); btn.focus(); } });
  }

  // "Your team" picker: small Sleeper calls (league, users, rosters), independent
  // of whatever the page itself loads, so it's the same on every page. Picking a
  // team saves it for this league and reloads so the page opens on it.
  const reloadOnTeam = () => {
    const u = new URL(location.href);
    // Drop a shared trade's own team params (a/b/give_a/give_b/by), or the Trade
    // Calculator would reopen on the old team from the URL.
    ['a', 'b', 'give_a', 'give_b', 'by'].forEach(k => u.searchParams.delete(k));
    location.href = u.toString();
  };
  // Sleeper starts a new league each season: an old season's league is over.
  // Find this league's current season through its owners' leagues this season
  // (each points back at last season's with previous_league_id).
  async function currentSeasonOf(league, users, season) {
    const key = 'vault_next_season_' + league.league_id;
    try { const hit = sessionStorage.getItem(key); if (hit) return hit === '-' ? null : JSON.parse(hit); } catch {}
    const get = u => fetch(u).then(r => r.json()).catch(() => null);
    let calls = 0, found = null;
    for (const u of (users || []).slice(0, 4)) {
      const ls = (await get(`https://api.sleeper.app/v1/user/${u.user_id}/leagues/nfl/${season}`)) || [];
      for (const l of ls.filter(Vault.isDynastyLeague)) {
        let prev = l.previous_league_id;
        for (let hop = 0; prev && hop < 8 && calls < 40; hop++) {
          if (prev === league.league_id) { found = { id: l.league_id, season: l.season }; break; }
          const p = await get(`https://api.sleeper.app/v1/league/${prev}`); calls++;
          if (!p || +p.season < +league.season) break;
          prev = p.previous_league_id;
        }
        if (found || calls >= 40) break;
      }
      if (found || calls >= 40) break;
    }
    try { sessionStorage.setItem(key, found ? JSON.stringify(found) : '-'); } catch {}
    return found;
  }
  // The daily jobs normally keep these under a day old. Only speaks up when one really fell behind.
  async function dataAgeNotice() {
    // The Control Center already presents these dates from a compact receipt.
    if (currentPage() === 'status') return;
    const box = document.getElementById('vnNotices');
    if (!box) return;
    const [ktc, proj] = await Promise.all([Vault.fetchKtcValues().catch(()=>null),Vault.fetchProjections().catch(()=>null)]);
    const days = iso => (iso ? (Date.now() - new Date(iso).getTime()) / 864e5 : 0);
    const old = [['KTC values', days(ktc?.updated)], ['Projections', days(proj?.updated)]].filter(([, d]) => d > 2);
    if (old.length) box.insertAdjacentHTML('beforeend', notice(`<span>${old.map(([what, d]) => `${what} are ${Math.floor(d)} days old`).join(', ')}: the daily update is behind, so numbers here may be out of date.</span><a href="status.html" class="text-amber-200 hover:text-amber-100 underline underline-offset-2 decoration-amber-200/30">Data status</a>`));
  }
  function firstVisitTips() {
    const box = document.getElementById('vnNotices'), key = 'vault_tips_seen';
    let seen = true;
    try { seen = !!localStorage.getItem(key); } catch {}
    if (!box || seen || !isTool) return;
    const act = matchMedia('(hover: none)').matches ? 'Tap' : 'Click';
    box.insertAdjacentHTML('beforeend', notice(`<span>${act} any player or team name for its card. Dotted words and a small ? explain themselves. The magnifying glass finds anyone.</span><button id="vnTipsOk" class="text-amber-200 hover:text-amber-100 underline underline-offset-2 decoration-amber-200/30">Got it</button>`, 'vnTips'));
    document.getElementById('vnTipsOk').onclick = () => { try { localStorage.setItem(key, '1'); } catch {} document.getElementById('vnTips')?.remove(); };
  }
  async function leagueNotices(league, users) {
    const box = document.getElementById('vnNotices');
    if (!box || !league) return;
    const esc = Vault.escapeHtml;
    const link = (href, text) => `<a href="${esc(href)}" class="text-amber-200 hover:text-amber-100 underline underline-offset-2 decoration-amber-200/30">${text}</a>`;
    const IDP = ['DL', 'DE', 'DT', 'LB', 'DB', 'CB', 'S', 'IDP_FLEX'];
    if ((league.roster_positions || []).some(p => IDP.includes(p))) {
      const k = 'vault_note_idp_' + league.league_id;
      let seen = false;
      try { seen = !!localStorage.getItem(k); } catch {}
      if (!seen) {
        box.insertAdjacentHTML('beforeend', notice(`<span>IDP league: defensive players have no trade values here (KeepTradeCut doesn't rank them), so team values, trades and lineups count offense only.</span><button type="button" id="vnIdpOk" class="text-[12px] text-zinc-400 hover:text-white">Got it</button>`, 'vnIdp'));
        document.getElementById('vnIdpOk').onclick = () => { try { localStorage.setItem(k, '1'); } catch {} document.getElementById('vnIdp')?.remove(); };
      }
    }
    const state = await fetch('https://api.sleeper.app/v1/state/nfl').then(r => r.json()).catch(() => null);
    const season = state?.league_season || state?.season;
    if (season && league.season && +league.season < +season) {
      box.insertAdjacentHTML('beforeend', notice(`<span>This is ${esc(league.name)}'s ${esc(String(league.season))} season, which is over: Sleeper starts a new league each season.</span><span id="vnNextSeason" class="text-zinc-500">Looking for its ${esc(String(season))} season…</span>`, 'vnOld'));
      const next = await currentSeasonOf(league, users, season);
      const el = document.getElementById('vnNextSeason');
      if (el) el.outerHTML = next ? link(Vault.linkTo(location.pathname.split('/').pop() || 'app.html', next.id), `Open the ${esc(String(next.season))} season →`) : link('index.html', 'Pick its current season on the home page →');
    }
  }
  async function mountMyTeamPicker() {
    const sel = document.getElementById('myTeamPick');
    if (!sel) return;
    const leagueId = Vault.getLeagueId();
    if (!leagueId) return;
    try {
      const [league, users, rosters] = await Promise.all([
        Vault.sleeperJson(`https://api.sleeper.app/v1/league/${leagueId}`, 0),
        Vault.sleeperJson(`https://api.sleeper.app/v1/league/${leagueId}/users`, 0),
        Vault.sleeperJson(`https://api.sleeper.app/v1/league/${leagueId}/rosters`, 0)
      ]);
      const contextName=document.getElementById('vnLeagueName');
      if(contextName&&league?.name)contextName.textContent=league.name;
      const userById = new Map((users || []).map(u => [u.user_id, u]));
      const teams = (rosters || []).map(r => {
        const u = userById.get(r.owner_id) || {};
        return { rosterId: r.roster_id, ownerId: r.owner_id, name: Vault.teamLabel(u, r.roster_id) };
      }).sort((a, b) => a.name.localeCompare(b.name));
      if (!teams.length) return; // no such league: the page says so itself
      const mine = Vault.myTeam(teams, leagueId);
      sel.innerHTML = `<option value="" disabled>Your team…</option>` + teams.map(t => `<option value="${t.rosterId}" ${mine && mine.rosterId === t.rosterId ? 'selected' : ''}>${Vault.escapeHtml(t.name)}</option>`).join('');
      sel.classList.remove('hidden');
      sel.onchange = () => { Vault.setMyTeamId(leagueId, sel.value || null); reloadOnTeam(); };
      leagueNotices(league, users);
    } catch (e) { /* the page works without the picker */ }
  }

  // Keyboard access for things that are clicked but aren't buttons or links
  // (sortable headers, expandable team rows, player rows, trade pieces): Tab
  // reaches them, and Enter or Space clicks them. Pages re-render these, so it
  // re-runs whenever the page changes.
  const NATIVE = 'a[href], button, input, select, textarea, summary, label, option, details';
  const CLICKABLE = '[onclick], th.sortable, tr.team-row, .mobile-team-card, [data-kbd], [data-player], [data-team]';
  function enableKeyboard(el) {
    if (el.hasAttribute('tabindex') || el.matches(NATIVE)) return;
    el.tabIndex = 0;
    if (!el.matches('tr, th, td') && !el.hasAttribute('role')) el.setAttribute('role', 'button');
  }
  function enhance(root = document) {
    if (root.matches?.(CLICKABLE)) enableKeyboard(root);
    root.querySelectorAll(CLICKABLE).forEach(enableKeyboard);
  }
  document.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const el = e.target;
    if (!(el instanceof Element) || el.matches(NATIVE) || !el.matches(CLICKABLE)) return;
    e.preventDefault();
    el.click();
  });
  // Chart guides and status text change frequently. Only inspect inserted elements.
  new MutationObserver(records => {
    for (const record of records) for (const node of record.addedNodes) {
      if (node.nodeType === 1 && node.isConnected) enhance(node);
    }
  }).observe(document.documentElement, { childList: true, subtree: true });

  // Free Web Analytics, separate from opt-in calculator research. No tracking
  // on offer links, query-string pages, sensitive referrers or GPC/DNT browsers.
  function startPublicAnalytics(){
    try{
      if(location.hostname!=='jacobpalmer60-coder.github.io'||location.search||location.hash||/[?#]/.test(document.referrer)||navigator.globalPrivacyControl||navigator.doNotTrack==='1'||window.doNotTrack==='1'||localStorage.getItem('vault_analytics_off')==='1')return;
      if(document.querySelector('script[data-vault-analytics]'))return;
      const script=document.createElement('script');
      script.defer=true;script.src='https://static.cloudflareinsights.com/beacon.min.js';
      script.referrerPolicy='no-referrer';script.crossOrigin='anonymous';
      script.dataset.vaultAnalytics='1';
      script.setAttribute('data-cf-beacon',JSON.stringify({token:'8b2f35164cc546a7b0f105122758ea62',spa:false}));
      document.head.appendChild(script);
    }catch{}
  }
  startPublicAnalytics();
  // Native navigation stays authoritative: no global-script collisions, no
  // speculative Sleeper requests, no reuse of stale live grading state.
  (() => {
    let timer=0,used=0;const prefetched=new Set();
    const allowed=new Set([...TABS,...INFO].map(t=>t.href));
    function target(e){
      const a=e.target.closest?.('a[href]');if(!a||a.target==='_blank'||a.hasAttribute('download'))return null;
      try{const u=new URL(a.href,location.href),file=u.pathname.split('/').pop();
        if(u.origin!==location.origin||u.pathname.slice(0,u.pathname.lastIndexOf('/')+1)!==location.pathname.slice(0,location.pathname.lastIndexOf('/')+1)||!allowed.has(file)||u.href===location.href||u.hash)return null;
        // Never prefetch offer URLs or arbitrary parameters.
        for(const k of u.searchParams.keys())if(!['league','leagueId','league_id'].includes(k))return null;
        return u;
      }catch{return null}
    }
    function queue(e){
      clearTimeout(timer);if(navigator.connection?.saveData||/^(slow-2g|2g)$/.test(navigator.connection?.effectiveType||'')||used>=2)return;
      const u=target(e);if(!u||prefetched.has(u.href))return;
      timer=setTimeout(()=>{if(document.hidden||prefetched.has(u.href)||used>=2)return;
        const hint=document.createElement('link');hint.rel='prefetch';hint.href=u.href;hint.as='document';document.head.append(hint);prefetched.add(u.href);used++;
      },300);
    }
    document.addEventListener('pointerover',e=>{if(e.pointerType==='mouse')queue(e)});
    document.addEventListener('pointerout',()=>clearTimeout(timer));
    document.addEventListener('focusin',queue);
    document.addEventListener('focusout',()=>clearTimeout(timer));
    document.addEventListener('click',e=>{if(e.defaultPrevented||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0||!target(e))return;document.documentElement.classList.add('vault-navigating')});
    addEventListener('pageshow',()=>document.documentElement.classList.remove('vault-navigating'));
  })();

  // Optional app installation and controlled updates. Never reload a live trade
  // or discard an unsaved form automatically.
  if('serviceWorker' in navigator&&location.protocol==='https:'&&location.hostname==='jacobpalmer60-coder.github.io'){
    navigator.serviceWorker.register('vault-sw.js',{scope:'./'}).then(reg=>{
      const show=()=>{
        if(!reg.waiting||document.getElementById('vaultAppUpdate'))return;
        const button=document.createElement('button');button.id='vaultAppUpdate';button.type='button';button.className='fixed z-[80] right-3 top-16 rounded-lg bg-amber-300 text-black px-3 py-2 text-[12px] font-semibold';button.textContent='App update available';
        button.onclick=()=>{if(confirm('Reload Vault? Save any unfinished work first.')){navigator.serviceWorker.addEventListener('controllerchange',()=>location.reload(),{once:true});reg.waiting?.postMessage('vault-activate-update')}};
        document.body.append(button);
      };
      show();reg.addEventListener('updatefound',()=>reg.installing?.addEventListener('statechange',show));
    }).catch(()=>{});
  }
  window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();let prompt=event;
    const mount=()=>{const menu=document.getElementById('vnMoreMenu');if(!menu||document.getElementById('vaultInstall'))return;const b=document.createElement('button');b.type='button';b.id='vaultInstall';b.className='block px-3 py-2 text-[13px] text-zinc-200';b.textContent='Install Vault';b.onclick=async()=>{if(!prompt)return;const p=prompt;prompt=null;try{await p.prompt()}catch{}b.remove()};menu.append(b)};
    if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>queueMicrotask(mount),{once:true});else mount();
  });


  // The age check waits its turn: it reads files the page is already fetching, and those win.
  document.addEventListener('DOMContentLoaded', () => { render(); mountMyTeamPicker(); enhance(); setTimeout(dataAgeNotice, 6000); firstVisitTips(); });
})();
