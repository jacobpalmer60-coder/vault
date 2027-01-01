/* ============================================================
   VAULT NAV — Mobile-first application shell
   Four primary destinations (League, Trade, Players, Market) in
   the phone bottom bar, a persistent desktop sidebar and a
   searchable header tool directory with every older destination.
   Requires vault-core.js to be loaded first.
   Usage: <div id="vault-nav"></div> then <script src="vault-nav.js"></script>
   ============================================================ */
(function () {
  // Document registry also powers the sign-in gate and safe return links.
  const RESEARCH={key:'lab',label:'Trade Lab · research',href:'trade_lab.html'};
  const TABS=[
    {key:'today',label:'League overview',href:'today.html'},
    {key:'trade_home',label:'Trade',href:'trade_home.html'},
    {key:'players',label:'Players',href:'players.html'},
    {key:'market',label:'Market',href:'market.html'},
    {key:'recap',label:'Weekly Recap',href:'weekly_recap.html'},
    {key:'overview',label:'Standings',href:'app.html'},
    {key:'playoffs',label:'Playoffs',href:'playoffs.html'},
    {key:'draft',label:'Draft',href:'draft.html'},
    {key:'transition',label:'Commissioner transition',href:'transition.html'},
    {key:'trade',label:'Build a trade',href:'trade.html'},
    {key:'database',label:'Trade database',href:'trade_database.html'},
    {key:'lab',label:'Strategy Lab',href:'trade_lab.html'},
    {key:'grades',label:'Trade Grades',href:'trade_grades.html'},
    {key:'activity',label:'League Activity',href:'activity.html'},
    {key:'managers',label:'Managers',href:'managers.html'},
    {key:'analyzer',label:'Team overview',href:'team-analyzer.html'},
    {key:'history',label:'League History',href:'league_history.html'},
    {key:'rankings',label:'Player Rankings',href:'player_rankings.html'},
    {key:'compare',label:'Compare Players',href:'compare.html'}
  ];
  // Public tools work without a league, so they are never gated or redirected.
  const PUBLIC_TOOLS=[
    {key:'grade',label:'Quick Trade Check',href:'grade.html'}
  ];
  const INFO=[
    {key:'method',label:'How We Grade',href:'how_we_grade.html'},
    {key:'proof',label:'Does It Work?',href:'proof.html'},
    {key:'patch',label:'Patch Notes',href:'patch_notes.html'},
    {key:'status',label:'Control Center',href:'status.html'}
  ];
  const ICONS={
    Home:'<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>',
    Trade:'<path d="M4 8h13M13 4l4 4-4 4M20 16H7M11 12l-4 4 4 4"/>',
    Grades:'<path d="M4 19h16M6 16l4-5 4 3 5-8M15 6h4v4"/>',
    Managers:'<circle cx="12" cy="8" r="3.2"/><path d="M5 21a7 7 0 0 1 14 0"/>',
    League:'<path d="M7 4h10v5a5 5 0 0 1-10 0V4ZM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3M12 14v4M8 21h8"/>',
    Players:'<circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0M16 5.5a3 3 0 0 1 0 5.8M18 20a5.5 5.5 0 0 0-3-4.9"/>',
    Market:'<path d="M4 19h16M6 15l4-5 4 3 5-7"/>',
    More:'<path d="M9 5h11M9 12h11M9 19h11M4 4h1v3M4 11h2l-2 3h2M4 18h2v3H4"/>',
    Research:'<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5zM4 5.5v16M8 7h8M8 11h6"/>'
  };

  function currentPage() {
    // Normalize both sides to extension-less basenames before comparing — some
    // static hosts (the local "serve" dev server included) redirect ".html" URLs
    // to a clean-URL form, so location.pathname doesn't reliably end in ".html".
    const file = (location.pathname.split('/').pop() || 'index.html').replace(/\.html$/, '');
    const found = [...TABS, ...PUBLIC_TOOLS, ...INFO].find(t => t.href.replace(/\.html$/, '') === file);
    return found?.key || (file === 'index' || file === '' ? 'home' : '');
  }

  // Every tool needs your league and your team (user, 2026-10-20): the home page is
  // the way in. A tool opened without both (no league in the link or saved, or no
  // team saved for that league) goes to the home page, which asks for them and comes
  // back here. The home page, info pages and public quick check stay open to anyone.
  const isTool = TABS.some(t => t.key === currentPage());
  if (isTool) {
    const lid = Vault.getLeagueId();
    // An offer link (Copy offer link) opens on the trade for whoever gets it, saved team or not.
    const q = new URLSearchParams(location.search);
    const offerLink = /\/trade(\.html)?$/.test(location.pathname) && q.get('a') && q.get('b') && q.get('by');
    if (!lid || (!Vault.getMyTeamId(lid) && !offerLink)) {
      location.replace(Vault.pickLeagueLink());
      return;
    }
  }

  // The Trade chooser is the phone entry point. On desktop, Trade opens the Calculator directly.
  if (currentPage() === 'trade_home' && !matchMedia('(max-width:767px)').matches) {
    const u = new URL(location.href);
    u.pathname = u.pathname.replace(/\/trade_home(?:\.html)?$/, '/trade.html');
    location.replace(u.toString());
    return;
  }

  // A line under the nav: an old season, or an IDP league.
  const notice = (inner, id = '') => `<div ${id ? `id="${id}"` : ''} class="card rounded-vault-sm px-4 py-3 text-[13px] text-zinc-300 flex flex-wrap items-center gap-x-3 gap-y-2">${inner}</div>`;

  function render() {
    const mount = document.getElementById('vault-nav');
    if (!mount) return;
    const active = currentPage();
    const leagueId = Vault.getLeagueId();

    // One canonical catalog for the desktop sidebar, all-tools directory and
    // contextual destination tabs. Every document stays directly addressable.
    const allPages=[...TABS,...PUBLIC_TOOLS,...INFO];
    const shell=isTool||!!(leagueId&&Vault.getMyTeamId(leagueId)&&allPages.some(t=>t.key===active));
    const mobileCategories=[
      {name:'League',icon:'League',workspaces:[
        {key:'today',name:'League overview',aliases:'league home overview big picture my team today dashboard record roster value'},
        {key:'analyzer',name:'Team overview',aliases:'team overview roster profile my team analysis team analyzer'},
        {key:'managers',name:'Managers',aliases:'manager center managers manager performance report card strategy effectiveness scouting'},
        {key:'overview',name:'Standings',aliases:'standings league overview dynasty value roster rankings teams power rankings team rankings'},
        {key:'draft',name:'Draft',aliases:'rookie draft picks capital order draft center'},
        {key:'playoffs',name:'Playoffs',aliases:'playoff race odds bracket'},
        {key:'history',name:'League history',aliases:'past seasons champions history'},
        {key:'recap',name:'Weekly recap',aliases:'weekly recap results matchups week'},
        {key:'activity',name:'League activity',aliases:'transactions waivers adds drops timeline'},
        {key:'transition',name:'Commissioner transition',aliases:'commissioner transition contraction expansion dispersal auction vacancy board'}
      ]},
      {name:'Trade',icon:'Trade',workspaces:[
        {key:'trade_home',name:'Trade',aliases:'trade home chooser menu build trade resume offer'},
        {key:'trade',name:'Build a trade',aliases:'trade calculator build trade coach discover offer negotiation counteroffers'},
        {key:'grades',name:'Trade Grades',aliases:'trade grades completed trades evaluations then vs now trade outcomes'},
        {key:'trade_history',name:'Trade History',href:'trade_grades.html',section:'history',aliases:'trade history completed transactions archive find trades'},
        {key:'trade_lineage',name:'Trade Lineage',href:'trade_grades.html',section:'lineage',aliases:'trade lineage follow assets trace chain history'},
        {key:'lab',name:'Strategy Lab',aliases:'strategy lab optimizer scenarios research evidence trade lab'},
        {key:'database',name:'Trade database',aliases:'trade archive historical comparable exchanges database'},
        {key:'grade',name:'Quick trade check',aliases:'quick trade check single deal no league'}
      ]},
      {name:'Players',icon:'Players',workspaces:[
        {key:'players',name:'Players',aliases:'players list search find player lookup profiles'},
        {key:'rankings',name:'Rankings',aliases:'player rankings projections rankings'},
        {key:'compare',name:'Compare players',aliases:'compare players head to head player comparison'}
      ]},
      {name:'Market',icon:'Market',workspaces:[
        {key:'market',name:'Market overview',aliases:'market values prices history comparable trades player market'}
      ]},
      {name:'More',icon:'Research',workspaces:[
        {key:'method',name:'How we grade',aliases:'research center methodology grading model'},
        {key:'proof',name:'Does it work?',aliases:'validation accuracy proof research evidence'},
        {key:'patch',name:'Patch notes',aliases:'release notes updates changes'},
        {key:'status',name:'Control center',aliases:'system health data health crawler status'}
      ]}
    ];
    // Desktop reference: the deployed PC workspace catalog. Phone keeps the four-area catalog.
    const desktopCategories=[
      {name:'Home',workspaces:[
        {key:'today',name:'Dashboard',aliases:'home my team summary',views:[
          ['today','Dashboard','my team'],['recap','Weekly recap','weekly results matchups']]}
      ]},
      {name:'League',workspaces:[
        {key:'overview',name:'Team rankings',aliases:'league overview standings dynasty value roster rankings teams power rankings',views:[
          ['overview','Team rankings','standings team rankings power rankings'],['analyzer','Team Analyzer','team analyzer profile my team rosters roster analysis']]},
        {key:'managers',name:'Managers',aliases:'manager center manager performance strategy effectiveness scouting'},
        {key:'activity',name:'Transactions',aliases:'league activity waivers adds drops transaction timeline',views:[
          ['activity','Activity','transactions'],['grades','Trade Grades','trade grades completed trades then vs now trade outcomes asset lineage']]},
        {key:'playoffs',name:'Seasons',aliases:'league performance season record',views:[
          ['playoffs','Playoffs','playoff race odds'],['history','Season history','league history past seasons']]},
        {key:'draft',name:'Draft',aliases:'draft center rookie draft picks capital order'},
        {key:'transition',name:'Commissioner transition',aliases:'commissioner transition contraction expansion dispersal auction vacancy dispersal board'}
      ]},
      {name:'Trade',workspaces:[
        {key:'trade',name:'Trade Calculator',aliases:'trade center coach discover build offer negotiation counteroffers'}
      ]},
      {name:'Market',workspaces:[
        {key:'market',name:'Player Market',aliases:'players player center player market values profiles',views:[
          ['market','Market & profiles','player market values profiles'],['rankings','Rankings','player rankings projections'],['compare','Compare players','player comparison head to head']]},
        {key:'database',name:'Trade Database',aliases:'trade search historical trades trade archive comparable exchanges'},
        {key:'lab',name:'Trade Lab',aliases:'market research trade lab evidence'}
      ]},
      {name:'More',workspaces:[
        {key:'status',name:'Control Center',aliases:'control center data health crawler progress patch notes updates',views:[
          ['status','System health','control center data health crawler status'],['patch','Patch notes','release notes updates changes']]},
        {key:'method',name:'How we grade',aliases:'research center grading model methodology',views:[
          ['method','Methodology','how we grade grading model'],['proof','Validation','does it work accuracy proof research evidence']]}
      ]}
    ];
    const phone=matchMedia('(max-width:767px)').matches;
    const categories=phone?mobileCategories:desktopCategories;
    const workspaces=categories.flatMap(c=>c.workspaces);
    const sectionParam=new URLSearchParams(location.search).get('section')||'';
    const isCurrentWorkspace=phone
      ? (w=>w.section ? (active==='grades'&&sectionParam===w.section) : (active==='grades'&&w.key==='grades' ? !['history','lineage'].includes(sectionParam) : w.key===active))
      : (w=>w.key===active||!!w.views?.some(v=>v[0]===active));
    const currentWorkspace=workspaces.find(isCurrentWorkspace)||workspaces.find(w=>w.key===active);
    const currentCategory=categories.find(c=>c.workspaces.includes(currentWorkspace));
    const primary=phone?categories.slice(0,4):categories.filter(c=>!shell||c.name!=='More');
    const pageByKey=k=>allPages.find(t=>t.key===k);
    const workspaceByKey=k=>workspaces.find(w=>w.key===k);
    const pageName=phone
      ? ((active==='grades'?({history:'Trade History',lineage:'Trade Lineage'}[sectionParam]||'Trade Grades'):null)||currentWorkspace?.name||pageByKey(active)?.label||'The Vault')
      : (()=>{const t=pageByKey(active),w=workspaces.find(w=>w.key===t?.key||w.views?.some(v=>v[0]===t?.key));return w?.name||t?.label||'The Vault';})();
    const hrefFor=(key,preserve=false)=>{
      if(phone){
        const ws=workspaceByKey(key),page=pageByKey(key);
        const href=ws?.href||page?.href; if(!href)return '#';
        const u=new URL(Vault.linkTo(href,leagueId),location.href);
        if(ws?.section)u.searchParams.set('section',ws.section);
        if(preserve){
          const from=new URLSearchParams(location.search);
          if(['grades','trade_history','trade_lineage','activity','managers','analyzer','history'].includes(key)){
            const team=from.get('team');if(team&&/^(?:mine|all|[0-9]{1,24})$/.test(team)&&team!=='all')u.searchParams.set('team',team);
          }
          if(['market','rankings','compare','players'].includes(key)){
            const p=from.get('p');if(p){const first=p.split(',').filter(Boolean)[0];if(key==='market'&&first)u.searchParams.set('p',first);else if(key==='compare')u.searchParams.set('p',p);else if(key==='rankings'&&first)u.searchParams.set('p',first);else if(key==='players'&&first)u.searchParams.set('p',first);}
          }
        }
        return u.href;
      }
      const page=pageByKey(key); if(!page)return '#';
      const u=new URL(Vault.linkTo(page.href,leagueId),location.href);
      if(preserve){
        const from=new URLSearchParams(location.search);
        if(['grades','activity','managers','analyzer'].includes(key)){
          const team=from.get('team');if(team&&/^(?:mine|all|[0-9]{1,24})$/.test(team)&&team!=='all')u.searchParams.set('team',team);
        }
        if(currentWorkspace?.key==='market'&&['market','compare'].includes(key)){
          const p=from.get('p');if(p){const first=p.split(',').filter(Boolean)[0];if(key==='market'&&first)u.searchParams.set('p',first);else if(key==='compare')u.searchParams.set('p',p);}
        }
      }
      return u.href;
    };

    // Mobile bottom bar and tablet top tabs: four destinations with icon + label.
    const primaryHref=g=>hrefFor(g.workspaces[0].key);
    const tabsHtml=phone
      ? primary.map(g=>{
          const on=g===currentCategory;
          return `<a href="${Vault.escapeHtml(primaryHref(g))}" ${on?'aria-current="page"':''} class="relative px-3 py-1.5 rounded-lg text-[13px] font-semibold whitespace-nowrap shrink-0 ${on?'text-white bg-white/[0.07]':'text-zinc-400 hover:text-white'}"><svg class="vn-group-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[g.icon]}</svg><span>${g.name}</span></a>`;
        }).join('')
      : primary.map(g=>`<a href="${Vault.escapeHtml(primaryHref(g))}" ${g===currentCategory?'aria-current="page"':''} class="relative px-3 py-1.5 rounded-lg text-[14px] font-medium whitespace-nowrap shrink-0 ${g===currentCategory?'text-white bg-white/[0.07]':'text-zinc-400 hover:text-white'}"><svg class="vn-group-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">${ICONS[g.name]}</svg><span>${g.name}</span></a>`).join('');
    const barHtml=phone?`<nav class="vn-bar" aria-label="Main navigation">${primary.map(g=>{
      const on=g===currentCategory;
      return `<a href="${Vault.escapeHtml(primaryHref(g))}" data-destination="${g.name}" ${on?'aria-current="page"':''} class="${on?'is-active':''}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[g.icon]||ICONS[g.name]}</svg><span>${g.name}</span></a>`;
    }).join('')}</nav>`:'';

    // Directory / sidebar links. Each workspace stays directly addressable.
    const navLink=w=>`<a data-workspace-key="${w.key}" data-nav-search="${Vault.escapeHtml(w.aliases||'')}" class="v2-destination" href="${Vault.escapeHtml(hrefFor(w.key,phone))}" ${isCurrentWorkspace(w)?'aria-current="page"':''}>${Vault.escapeHtml(w.name)}</a>`;
    const destinationSections=categories.map(c=>`<section class="v2-nav-section" aria-label="${c.name}"><h2>${c.name}</h2>${c.workspaces.map(navLink).join('')}</section>`).join('');

    // Desktop workspace views restore the deployed contextual tabs; phones keep the mobile flow.
    const categoryViews=phone?[]:(currentCategory?.workspaces||[]).map(w=>[w.key,w.key==='overview'?'Teams':w.name]);
    const workspaceViews=phone?[]:(currentWorkspace?.views||[]);
    const viewLinks=(views,kind)=>views.map(([key,label])=>`<a data-workspace-view="${key}" href="${Vault.escapeHtml(hrefFor(key,true))}" ${(kind==='category'?(key===active||key===currentWorkspace?.key):active===key)?'aria-current="page"':''}>${Vault.escapeHtml(label)}</a>`).join('');
    const workspaceInner=(categoryViews.length>1?`<div class="vn-workspace vn-category"><nav class="vn-workspace-tabs" aria-label="${Vault.escapeHtml(currentCategory.name)} tools">${viewLinks(categoryViews,'category')}</nav></div>`:'')+(workspaceViews.length>1?`<div class="vn-workspace vn-local-views"><div class="vn-workspace-label">${Vault.escapeHtml(currentWorkspace.name)}</div><nav class="vn-workspace-tabs" aria-label="${Vault.escapeHtml(currentWorkspace.name)} views">${viewLinks(workspaceViews,'local')}</nav></div>`:'');
    const workspaceHtml=phone?'':(workspaceInner?`<div class="vn-workspace-scope" role="navigation" aria-label="Workspace views">${workspaceInner}</div>`:'');

    const sidebarHtml=shell?`<aside class="vn-sidebar v2-sidebar" aria-label="Desktop workspaces"><a class="v2-brand" href="${leagueId ? Vault.linkTo('today.html',leagueId) : 'index.html'}"><img src="brand/vault-dial-128.png" alt="" width="32" height="32"><span><strong>The Vault</strong><small>DYNASTY FRONT OFFICE</small></span></a><nav aria-label="Workspaces">${destinationSections}</nav><a class="v2-switch" href="index.html">Switch league <span aria-hidden="true">›</span></a></aside>`:'';

    const directoryHtml=shell?(phone?`<dialog id="v2Directory" aria-labelledby="v2DirectoryTitle">
      <div class="v2-directory-head"><div><h2 id="v2DirectoryTitle" tabindex="-1">All tools &amp; settings</h2><p class="ds-caption">Jump to any destination, player or team.</p></div><button type="button" id="v2DirectoryClose" aria-label="Close all tools">✕</button></div>
      <label for="v2DirectorySearch" class="sr-only">Find a destination, player or team</label>
      <div class="ds-search"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input id="v2DirectorySearch" type="search" placeholder="Search tools, players or teams" autocomplete="off" enterkeyhint="go"></div>
      <div id="v2DirectoryResults">${destinationSections}</div>
      <p id="v2DirectoryEmpty" hidden>No matching destination, player or team.</p>
      <div class="vn-help-note" aria-label="Quick tips"><strong>Quick tips</strong><span>Tap any player or team name for its card. Dotted words and a small ? explain terms. Press <kbd>Alt</kbd>+<kbd>K</kbd> to open this directory.</span></div>
      <div class="v2-directory-foot"><button class="btn-ghost" id="vnSettings" type="button">Settings</button><a class="vault-link" href="offline.html">Offline access</a></div>
      <div id="v3EntityResults" aria-live="polite"></div>
      <a class="v2-switch" href="index.html">Switch league <span aria-hidden="true">›</span></a>
    </dialog>`:`<dialog id="v2Directory" aria-labelledby="v2DirectoryTitle"><div class="v2-directory-head"><h2 id="v2DirectoryTitle" tabindex="-1">More</h2><button type="button" id="v2DirectoryClose" aria-label="Close workspace directory">✕</button></div><label for="v2DirectorySearch" class="sr-only">Find a workspace</label><input id="v2DirectorySearch" type="search" placeholder="Find tools, players, teams, or ‘trades player’…" autocomplete="off"><div id="v2DirectoryResults">${destinationSections}</div><p id="v2DirectoryEmpty" hidden>No matching workspace, player or team.</p><div class="vn-help-note" aria-label="Quick tips"><strong>Quick tips</strong><span>Click or tap any player or team name for its card. Dotted words and a small ? explain terms. Press <kbd>Alt</kbd>+<kbd>K</kbd> for tools and search.</span></div><div class="flex gap-3 items-center"><button class="btn-ghost" id="vnSettings" type="button">Settings</button><a class="vault-link" href="offline.html">Offline access</a></div><div id="v3EntityResults" aria-live="polite"></div><a class="v2-switch" href="index.html">Switch league <span aria-hidden="true">›</span></a></dialog>`):'';

    document.body.classList.toggle('vn-app-shell',shell);
    document.body.classList.toggle('vault-v2',shell);

    // How We Grade, Patch Notes, Data status and Switch League sit behind one button.
    const switchLink = `<a href="${leagueId ? 'index.html' : Vault.escapeHtml(Vault.pickLeagueLink())}" class="block px-3 py-2.5 sm:py-2 rounded-lg text-[14px] sm:text-[13px] text-zinc-200 hover:bg-white/[0.05]">${leagueId ? 'Switch League' : 'Pick your league'}</a>`;
    const moreHtml = `
      <div class="relative shrink-0">
        <button id="vnMore" type="button" aria-label="More pages and settings" aria-expanded="false" aria-controls="vnMoreMenu" class="btn-ghost size-9 grid place-items-center"><svg class="size-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg></button>
        <div id="vnMoreMenu" class="hidden absolute right-0 top-full mt-2 z-50 w-[210px] rounded-xl border border-white/10 bg-[#14161a] shadow-2xl p-1.5">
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

    // Self-contained shell styles: right after a deploy a browser can pair this
    // script with a cached older stylesheet, and the nav must still show and work.
    if (!document.getElementById('vn-style')) {
      const st = document.createElement('style');
      st.id = 'vn-style';
      st.textContent = `
.vn-tabs{display:none}
.vn-bar{position:fixed;left:0;right:0;bottom:0;z-index:45;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));padding-bottom:env(safe-area-inset-bottom);background:rgba(16,17,20,.97);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);border-top:1px solid var(--v-border-strong,#33363d)}
.vn-bar a{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;min-height:58px;padding:8px 0 7px;font-size:11px;font-weight:650;letter-spacing:.01em;line-height:1;color:var(--v-text-3,#9298a4);text-decoration:none;transition:color .14s ease}
.vn-bar a svg{width:22px;height:22px;flex:none}
.vn-bar a:hover{color:var(--v-text,#F5F2EB)}
.vn-bar a[aria-current="page"],.vn-bar a.is-active{color:var(--v-gold-hi,#EAC97E);font-weight:750}
.vn-bar a[aria-current="page"]::before,.vn-bar a.is-active::before{content:"";position:absolute;top:0;left:50%;width:30px;height:3px;border-radius:0 0 3px 3px;background:var(--v-gold,#D4AF57);transform:translateX(-50%)}
.vn-bar a[aria-current="page"],.vn-bar a.is-active{background:var(--v-gold-soft,rgba(212,175,87,.12))}
.vn-bar a[aria-current="page"] span::after,.vn-bar a.is-active span::after{content:" •";font-size:10px;line-height:1}
.vn-bar a:active{background:rgba(255,255,255,.04)}
.vn-bar a:focus-visible,.vn-tabs a:focus-visible{outline:2px solid var(--v-gold-hi,#EAC97E);outline-offset:-2px;border-radius:8px}
body{padding-bottom:calc(62px + env(safe-area-inset-bottom))}
#verdictDock{bottom:calc(66px + env(safe-area-inset-bottom))}
.scrollbar-none{scrollbar-width:none}.scrollbar-none::-webkit-scrollbar{display:none}
.vn-group-icon{width:18px;height:18px;flex:none}
.vn-tabs{padding:3px;background:rgba(0,0,0,.22);border:1px solid var(--v-border,rgba(255,255,255,.08));border-radius:12px}
.vn-tabs>a{gap:7px;min-height:38px;display:inline-flex;align-items:center}
.vn-tabs>a[aria-current]{background:var(--v-gold-soft,rgba(212,175,87,.12));color:var(--v-gold-hi,#EAC97E);box-shadow:inset 0 0 0 1px var(--v-gold-line,rgba(212,175,87,.32))}
@media (min-width:768px){
  .vn-tabs{display:flex}
  .vn-bar{display:none}
  body{padding-bottom:0}
  #verdictDock{bottom:12px}
}
@media (min-width:768px) and (max-width:1050px){.vn-group-icon{display:none}.vn-tabs>a{padding-inline:9px}}
@media print{.vn-bar{display:none}body.vn-app-shell{padding-left:0}.vn-sidebar{display:none!important}}

/* Header */
.vault-v2 #vault-nav .v2-header{position:sticky;top:0;z-index:40;background:rgba(16,17,20,.94);-webkit-backdrop-filter:saturate(130%) blur(14px);backdrop-filter:saturate(130%) blur(14px);border-bottom:1px solid var(--v-border,rgba(255,255,255,.08))}
.vault-v2 #vault-nav .v2-header>div:first-child{max-width:1440px;margin:0 auto;min-height:56px;padding:7px 18px;gap:12px;display:flex;align-items:center}
.v2-current{display:flex;flex-direction:column;gap:1px;min-width:0;flex:1}
.v2-current strong,.v2-current span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.v2-current strong{color:var(--v-text,#F5F2EB);font-size:13.5px;font-weight:650;letter-spacing:-.01em;line-height:1.25}
.v2-current span{font-size:11px;color:var(--v-text-3,#9298a4);line-height:1.25}
.v2-top-brand{flex:none;text-decoration:none}
.v2-top-brand img{width:30px;height:30px;display:block}
.v2-top-brand span{font-size:15px;font-weight:700;letter-spacing:-.015em;color:var(--v-text,#F5F2EB)}
.v2-header-actions{display:flex;align-items:center;justify-content:flex-end;gap:6px;min-width:0;flex:none}
.v2-go{min-height:38px;border:1px solid var(--v-border-strong,rgba(255,255,255,.14));border-radius:10px;color:var(--v-text-2,#B9BDC6);padding:0 11px;display:inline-flex;align-items:center;gap:8px;white-space:nowrap;font-size:12px;font-weight:600;background:var(--v-surface,#1C1E23);cursor:pointer;transition:background .14s ease,border-color .14s ease}
.v2-go:hover{background:var(--v-surface-2,#292B30);color:var(--v-text,#F5F2EB)}
.v2-go kbd{font:10px Inter,system-ui,sans-serif;color:var(--v-text-3,#9298a4);background:rgba(0,0,0,.28);padding:2px 5px;border-radius:5px;border:1px solid var(--v-border,rgba(255,255,255,.08))}
#myTeamPick{min-width:0;max-width:168px;min-height:38px;background:var(--v-surface,#1C1E23);border:1px solid var(--v-border-strong,rgba(255,255,255,.14));border-radius:10px;padding:0 7px;font-size:12px;color:var(--v-text,#F5F2EB);text-overflow:ellipsis}
#myTeamPick:focus-visible{outline:2px solid var(--v-gold-hi,#EAC97E);outline-offset:1px}
#vault-nav .v2-header .btn-ghost{min-width:36px;min-height:36px;border-radius:9px;display:inline-grid;place-items:center;color:var(--v-text-2,#B9BDC6);background:transparent;border:0}
#vault-nav .v2-header .btn-ghost:hover{background:rgba(255,255,255,.06);color:var(--v-text,#F5F2EB)}
#vnSearch{width:36px;height:36px;flex:none}
#vnAllTools{display:none;flex-direction:column;align-items:center;justify-content:center;gap:2px;width:46px;height:46px;flex:none;border-radius:11px;border:1px solid var(--v-border,rgba(255,255,255,.08));background:var(--v-surface,#1C1E23);color:var(--v-text-2,#B9BDC6);font-size:9.5px;font-weight:650;line-height:1;padding:0;cursor:pointer}
#vnAllTools svg{width:18px;height:18px}
#vnAllTools:hover,#vnAllTools[aria-expanded="true"]{color:var(--v-text,#F5F2EB);border-color:var(--v-border-strong,rgba(255,255,255,.14));background:var(--v-surface-2,#292B30)}
#vnAllTools.is-active{color:var(--v-gold-hi,#EAC97E);border-color:var(--v-gold-line,rgba(212,175,87,.32));background:var(--v-gold-soft,rgba(212,175,87,.12))}
#vnAllTools:focus-visible{outline:2px solid var(--v-gold-hi,#EAC97E);outline-offset:1px}

/* Sidebar (full desktop) */
.vn-sidebar{display:none}
@media (min-width:1280px){
  body.vn-app-shell{padding-left:232px}
  .vn-app-shell #vault-nav .vn-tabs{display:none}
  body.vn-app-shell.vn-sidebar-collapsed{padding-left:0}
  .vn-app-shell.vn-sidebar-collapsed .vn-sidebar{display:none!important}
  .vn-app-shell.vn-sidebar-collapsed #vault-nav .vn-tabs{display:flex}
  .vn-app-shell .vn-sidebar{display:block;position:fixed;left:0;top:0;bottom:0;width:232px;z-index:35;overflow-y:auto;overscroll-behavior:contain;background:var(--v-surface,#1C1E23);border-right:1px solid var(--v-border,rgba(255,255,255,.08));padding:14px 10px 24px}
  .vn-sidebar .v2-brand{display:flex;align-items:center;gap:10px;padding:4px 8px 14px;margin-bottom:10px;border-bottom:1px solid var(--v-border,rgba(255,255,255,.08));text-decoration:none;min-height:0}
  .vn-sidebar .v2-brand img{width:32px;height:32px;flex:none}
  .vn-sidebar .v2-brand strong{display:block;font-size:15px;font-weight:700;letter-spacing:-.015em;color:var(--v-text,#F5F2EB);line-height:1.2}
  .vn-sidebar .v2-brand small{display:block;font-size:8.5px;font-weight:650;letter-spacing:.12em;color:var(--v-text-3,#9298a4);margin-top:2px}
  .v2-side-context{display:flex;flex-direction:column;gap:1px;min-width:0;margin:0 2px 10px;padding:9px 10px;border:1px solid var(--v-border,rgba(255,255,255,.08));border-radius:12px;background:rgba(0,0,0,.18)}
  .v2-side-league-label{font-size:9.5px;font-weight:650;letter-spacing:.1em;text-transform:uppercase;color:var(--v-text-3,#9298a4)}
  .v2-side-context strong{font-size:13px;font-weight:650;color:var(--v-text,#F5F2EB);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.3}
  .v2-side-context .v2-side-team{font-size:11px;color:var(--v-text-2,#B9BDC6);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;line-height:1.3}
  .vn-sidebar nav .v2-nav-section{padding:0;margin:0 0 8px}
  .vn-sidebar nav .v2-nav-section h2{padding:8px 10px 4px;font-size:9.5px;font-weight:650;letter-spacing:.1em;text-transform:uppercase;color:var(--v-text-3,#9298a4)}
  .vn-sidebar nav .v2-nav-section:nth-child(5){border-top:1px solid var(--v-border,rgba(255,255,255,.08));padding-top:6px;margin-top:6px}
  .vn-sidebar nav{padding-bottom:6px}
  .vn-sidebar .v2-destination{display:flex;align-items:center;min-height:34px;padding:6px 10px;color:var(--v-text-2,#B9BDC6);border-radius:8px;font-size:13px;font-weight:500;text-decoration:none;line-height:1.3;transition:background .12s ease,color .12s ease}
  .vn-sidebar .v2-destination:hover{background:rgba(255,255,255,.05);color:var(--v-text,#F5F2EB)}
  .vn-sidebar .v2-destination[aria-current="page"]{background:var(--v-gold-soft,rgba(212,175,87,.12));color:var(--v-gold-hi,#EAC97E);font-weight:650;box-shadow:inset 2px 0 0 var(--v-gold,#D4AF57)}
  .vn-sidebar .v2-side-foot{border-top:1px solid var(--v-border,rgba(255,255,255,.08));padding-top:8px;margin-top:4px}
  .vn-sidebar .v2-switch{display:flex;align-items:center;justify-content:space-between;min-height:38px;border:0;border-radius:8px;padding:8px 10px;font-size:12.5px;font-weight:550;color:var(--v-text-2,#B9BDC6);text-decoration:none}
  .vn-sidebar .v2-switch:hover{background:rgba(255,255,255,.05);color:var(--v-text,#F5F2EB)}
  .vn-sidebar a:focus-visible{outline:2px solid var(--v-gold-hi,#EAC97E);outline-offset:-2px}
  .vn-app-shell .trade-workspace #tradeBar,.vn-app-shell .trade-workspace .trade-placeholder{top:16px;max-height:calc(100dvh - 32px)}
}

/* Preferences popover */
.vn-preferences{display:grid;gap:6px;padding:8px;border-top:1px solid var(--v-border,rgba(255,255,255,.08));font-size:12px;color:var(--v-text-2,#B9BDC6)}
.vn-preferences select,.vn-preferences button{width:100%;font-size:12px;min-height:36px;border-radius:8px;border:1px solid var(--v-border-strong,rgba(255,255,255,.14));background:var(--v-surface,#1C1E23);color:var(--v-text,#F5F2EB);padding:5px}
.vn-desktop-only{display:none}
@media(min-width:1280px){.vn-preferences .vn-desktop-only{display:block}}

/* Shared local view navigation matches the deployed desktop workspace tabs. */
.vn-workspace-scope{background:rgba(16,17,20,.92);border-bottom:1px solid var(--v-border,rgba(255,255,255,.08))}
.vn-workspace{max-width:1400px;margin:0 auto;padding:12px 18px 4px;display:flex;align-items:center;gap:16px;flex-wrap:wrap}
.vn-workspace-label{font-size:13px;font-weight:650;color:var(--gold-hi,#e3b04b)}
.vn-workspace-tabs{display:flex;flex-wrap:wrap;gap:6px;min-width:0}
.vn-workspace-tabs a{display:flex;align-items:center;justify-content:center;min-height:42px;padding:8px 14px;border:1px solid var(--line-strong,rgba(255,255,255,.18));border-radius:8px;color:var(--text-2,#a9b4c3);font-size:13px;text-decoration:none;line-height:1.3}
.vn-workspace-tabs a[aria-current=page]{background:var(--surface-2,#232d39);border-color:var(--gold,#e3b04b);color:var(--gold-hi,#e3b04b);font-weight:650}
.vn-workspace-tabs a:focus-visible{outline:2px solid #e3b04b;outline-offset:2px}
@media print{.vn-workspace-scope{display:none}}
/* Desktop restores the deployed PC header and sidebar measurements. */
@media(min-width:768px){
  .vault-v2 #vault-nav .v2-header{background:rgba(16,20,27,.96);border-bottom-color:var(--v-border,rgba(255,255,255,.08));-webkit-backdrop-filter:saturate(120%) blur(10px);backdrop-filter:saturate(120%) blur(10px)}
  .vault-v2 #vault-nav .v2-header>div:first-child{max-width:none;min-height:60px;padding:10px 18px;gap:12px}
  .v2-current strong{font-size:14px;line-height:1.2}
  .v2-current span{font-size:11.5px;line-height:1.25}
  .vault-v2 #vault-nav .v2-go{min-height:36px;padding:7px 12px;font-size:13px;gap:12px}
}
@media(min-width:1280px){
  body.vault-v2.vn-app-shell{padding-left:218px}
  .vault-v2 #vault-nav .v2-sidebar{width:218px;padding:0 10px 14px;background:#141a23}
  .vault-v2 #vault-nav .vn-sidebar .v2-brand{min-height:68px;display:flex;align-items:center;gap:9px;padding:12px 9px;border-bottom:1px solid var(--line,rgba(255,255,255,.1));margin-bottom:8px;text-decoration:none}
  .vault-v2 #vault-nav .vn-sidebar .v2-brand img{width:32px;height:32px;flex:none}
  .vault-v2 #vault-nav .vn-sidebar .v2-brand strong{font-size:16px;line-height:1.2;letter-spacing:0}
  .vault-v2 #vault-nav .vn-sidebar .v2-brand small{font-size:9px;letter-spacing:.07em}
  .vault-v2 #vault-nav .vn-sidebar nav .v2-nav-section{padding:6px 0;margin:0 0 3px;border:0}
  .vault-v2 #vault-nav .vn-sidebar nav .v2-nav-section h2{padding:4px 10px;font-size:10px;letter-spacing:.06em;color:var(--text-2,#a9b4c3);font-weight:650}
  .vault-v2 #vault-nav .vn-sidebar .v2-destination{min-height:32px;padding:6px 10px;border-radius:6px;font-size:13px;border-left:2px solid transparent;box-shadow:none;background:transparent;color:var(--text-2,#a9b4c3);font-weight:400}
  .vault-v2 #vault-nav .vn-sidebar .v2-destination:hover{background:var(--surface-2,#232d39);color:var(--text,#e8edf5)}
  .vault-v2 #vault-nav .vn-sidebar .v2-destination[aria-current="page"]{background:var(--surface-2,#232d39);color:var(--gold-hi,#e3b04b);border-left-color:var(--gold,#e3b04b);font-weight:600;box-shadow:none}
  .vault-v2 #vault-nav .vn-sidebar .v2-switch{display:flex;justify-content:space-between;align-items:center;border-top:1px solid var(--line,rgba(255,255,255,.1));min-height:0;padding:10px;font-size:13px;font-weight:400;border-radius:0}
}

/* Mobile header */
@media (max-width:767px){
  .vault-v2 #vault-nav .v2-header>div:first-child{padding:6px 10px;gap:6px;min-height:56px}
  .vault-v2 #vault-nav .v2-top-brand img{width:28px;height:28px}
  .vault-v2 #vault-nav .v2-current strong{font-size:12.5px}
  .vault-v2 #vault-nav .v2-current span{font-size:10.5px}
  .vault-v2 #vault-nav #v2DirectoryOpen{display:none}
  .vault-v2 #vault-nav #vnAllTools{display:flex}
  .vault-v2 #vault-nav .vn-tabs{display:none}
  .vault-v2 #vault-nav .v2-header-actions{gap:4px}
  .vault-v2 #vault-nav #myTeamPick{max-width:92px;min-height:40px;font-size:11.5px;padding:0 4px;border-radius:9px}
  .vault-v2 #vault-nav #vnSearch{width:40px;height:40px;min-width:40px;min-height:40px}
  .vault-v2 #vault-nav #vnMore{width:36px;height:40px;min-width:36px;min-height:40px}
  .vault-v2 #vault-nav #v2Directory{position:fixed;inset:auto 0 0 0;margin:0;width:100%;max-width:100%;max-height:calc(100dvh - max(12px,env(safe-area-inset-top)));padding:14px 14px calc(14px + env(safe-area-inset-bottom));border-radius:18px 18px 0 0;border-bottom:0;overscroll-behavior:contain}
  #v2Directory .v2-directory-head{margin-bottom:8px}
  #v2Directory .v2-directory-head p{display:none}
  #v2DirectoryClose{min-width:44px;min-height:44px;font-size:17px}
  #v2DirectorySearch{font-size:16px;min-height:46px}
  #v2DirectoryResults{grid-template-columns:minmax(0,1fr);max-height:none}
  #v2Directory .v2-nav-section{padding:6px 0;margin-bottom:2px;border-bottom:1px solid var(--v-border,rgba(255,255,255,.08))}
  #v2Directory .v2-nav-section h2{padding:5px 8px;font-size:10px;color:var(--v-gold-hi,#EAC97E)}
  #v2Directory .v2-destination{min-height:44px;font-size:14.5px;justify-content:space-between;gap:8px;padding:8px 10px}
  #v2Directory .v2-destination::after{content:'›';color:var(--v-text-3,#9298a4)}
  #v2Directory .v2-switch{border-top:1px solid var(--v-border,rgba(255,255,255,.08));min-height:46px;padding:10px 8px;margin-top:6px}
  .v2-directory-foot{display:flex;gap:14px;align-items:center;padding:10px 8px 2px}
  .vn-help-note{font-size:11px;color:var(--v-text-3,#9298a4);padding:8px 8px 0;line-height:1.5}
  .vn-help-note strong{display:block;color:var(--v-text-2,#B9BDC6);margin-bottom:2px}
  .vn-help-note kbd{font:10px Inter,sans-serif;padding:1px 4px;border:1px solid var(--v-border-strong,rgba(255,255,255,.14));border-radius:4px}
}
@media (max-width:380px){
  .vault-v2 #vault-nav #vnSearch{display:none}
  .vault-v2 #vault-nav #myTeamPick{max-width:82px}
  .vault-v2 #vault-nav .v2-header>div:first-child{gap:5px;padding:6px 8px}
}
@media (min-width:768px){
  .v2-top-brand span{display:inline}
  .v2-directory-foot{display:flex;gap:14px;align-items:center;padding:10px 2px 2px}
  .vn-help-note{font-size:11.5px;color:var(--v-text-3,#9298a4);padding:10px 2px 0;line-height:1.5}
  .vn-help-note strong{display:block;color:var(--v-text-2,#B9BDC6);margin-bottom:2px}
  .vn-help-note kbd{font:10px Inter,sans-serif;padding:1px 4px;border:1px solid var(--v-border-strong,rgba(255,255,255,.14));border-radius:4px}
  #v2DirectoryResults{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 14px}
  #v2Directory{margin:auto;inset:0;width:min(680px,calc(100vw - 32px));max-height:min(82dvh,760px);overflow-y:auto}
  #v2Directory .v2-directory-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:12px}
  #v2Directory h2#v2DirectoryTitle{font-size:20px;font-weight:650;letter-spacing:-.02em;outline:none}
  #v2DirectoryClose{min-width:40px;min-height:40px;border-radius:10px;background:var(--v-surface-2,#292B30);color:var(--v-text-2,#B9BDC6);border:1px solid var(--v-border,rgba(255,255,255,.08));cursor:pointer}
  #v2DirectorySearch{width:100%;background:var(--v-surface,#1C1E23);border:1px solid var(--v-border-strong,rgba(255,255,255,.14));border-radius:12px;padding:12px;font-size:15px;color:var(--v-text,#F5F2EB)}
  #v2DirectorySearch:focus{outline:none;border-color:var(--v-gold-line,rgba(212,175,87,.32));box-shadow:0 0 0 3px rgba(212,175,87,.14)}
  #v2DirectoryResults{margin-top:12px}
  #v2Directory .v2-nav-section h2{padding:6px 6px 3px;font-size:10px;letter-spacing:.09em;text-transform:uppercase;color:var(--v-text-3,#9298a4);font-weight:650}
  #v2Directory .v2-destination{min-height:36px;padding:6px 8px;border-radius:8px}
}
@media (max-width:767px){
  #v2Directory #v2DirectorySearch{background:var(--v-surface,#1C1E23);border:1px solid var(--v-border-strong,rgba(255,255,255,.14));border-radius:12px;padding:11px 12px;color:var(--v-text,#F5F2EB);width:100%}
  #v2Directory #v2DirectorySearch:focus{outline:none;border-color:var(--v-gold-line,rgba(212,175,87,.32));box-shadow:0 0 0 3px rgba(212,175,87,.14)}
  #v2DirectoryResults{margin-top:8px}
  #v2Directory .v2-directory-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
  #v2DirectoryTitle{font-size:18px;font-weight:650;outline:none}
  #v2DirectoryClose{background:var(--v-surface-2,#292B30);color:var(--v-text-2,#B9BDC6);border:1px solid var(--v-border,rgba(255,255,255,.08));border-radius:10px;cursor:pointer}
  #v2DirectoryEmpty{padding:16px 4px;color:var(--v-text-2,#B9BDC6);font-size:13px}
  #v3EntityResults .v2-nav-section h2{color:var(--v-text-2,#B9BDC6)}
}
`;
      document.head.appendChild(st);
    }

    // Preserve the active league when contextual links connect the tools.
    document.querySelectorAll('a[data-vault-page]').forEach(a => { a.href = Vault.linkTo(a.dataset.vaultPage, leagueId); });
    document.querySelectorAll('a[data-vault-coach]').forEach(a => { a.href = Vault.linkTo('trade.html', leagueId) + '&coach=discover'; });
    mount.innerHTML = `
      <header class="v2-header z-40 border-b border-white/[0.07]">
        <div class="max-w-[1400px] mx-auto px-4 sm:px-6 py-2 flex items-center gap-2 sm:gap-3">
          <a href="${leagueId && Vault.getMyTeamId(leagueId) ? Vault.linkTo('today.html',leagueId) : 'index.html'}" class="v2-top-brand flex items-center gap-2 shrink-0" aria-label="The Vault home">
            <img src="brand/vault-dial-128.png" alt="" width="30" height="30">
            <span class="hidden sm:inline text-[15px] font-semibold tracking-[-0.01em] text-zinc-100 whitespace-nowrap">The Vault</span>
          </a>
          ${shell?`<div class="v2-current"><strong id="vnLeagueName">Your league</strong><span id="vnPageName">${Vault.escapeHtml(pageName)}</span></div>`:''}
          ${shell?'<button id="v2DirectoryOpen" type="button" class="v2-go" aria-haspopup="dialog" aria-controls="v2Directory" aria-expanded="false">More <kbd>Alt K</kbd></button>':''}
          <nav aria-label="Primary destinations" class="vn-tabs flex-1 min-w-0 items-center gap-0.5 overflow-x-auto scrollbar-none">${tabsHtml}</nav>
          <div class="v2-header-actions flex items-center justify-end gap-2">
            ${typeof PlayerCard !== 'undefined' ? '<button id="vnSearch" type="button" aria-label="Find a player or team" title="Find a player or team (Ctrl+K)" class="btn-ghost size-9 shrink-0 grid place-items-center"><svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg></button>' : ''}
            <select id="myTeamPick" data-search="Your team…" aria-label="Your team" title="Your team — pages open on it and mark it with a You tag" class="hidden min-w-0 bg-[#14161a] border border-white/10 rounded-lg px-2 py-1.5 text-[12px] text-zinc-200"></select>
            ${shell?`<button id="vnAllTools" type="button" aria-label="Tools and settings" aria-haspopup="dialog" aria-controls="v2Directory" aria-expanded="false" class="${currentCategory && !primary.includes(currentCategory)?'is-active':''}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.6"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.6"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.6"/></svg><span>Tools</span></button>`:''}
            ${moreHtml}
          </div>
        </div>
      </header>
      ${workspaceHtml}
      <div id="vnNotices" class="max-w-[1400px] mx-auto px-4 sm:px-6 empty:hidden flex flex-col gap-2 pt-3"></div>
      ${sidebarHtml}${barHtml}${directoryHtml}`;
    // Recompute safe view context at click time (Compare Players updates its URL).
    mount.addEventListener('click',e=>{const link=e.target.closest('a[data-workspace-view]');if(link)link.href=hrefFor(link.dataset.workspaceView,true);});
    const directory=document.getElementById('v2Directory'),openDirectory=document.getElementById('v2DirectoryOpen'),mobileMenu=document.getElementById('vnAllTools');
    if(directory&&(openDirectory||mobileMenu)){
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
            const show=matches(section.getAttribute('aria-label')+' '+w.name+' '+(w.aliases||''))||views.length>0;
            const direct=views.length===1?views[0]:null;
            link.href=hrefFor(direct?direct[0]:w.key,true);
            link.textContent=w.name+(direct?' · '+direct[1]:'');
            link.hidden=!show;
            if(show)count++;
          }
          section.hidden=count===0;found+=count;
        }
        empty.hidden=found!==0;
      };
      let opener=openDirectory||mobileMenu;
      const show=(trigger=opener)=>{if(directory.open)return;opener=trigger||opener;search.value='';filter();if(trigger)trigger.setAttribute('aria-expanded','true');directory.showModal();directory.scrollTop=0;if(matchMedia('(max-width:767px)').matches)document.getElementById('v2DirectoryTitle').focus({preventScroll:true});else search.focus();};
      if(openDirectory)openDirectory.onclick=()=>show(openDirectory);
      if(mobileMenu)mobileMenu.onclick=()=>show(mobileMenu);
      document.getElementById('v2DirectoryClose').onclick=()=>directory.close();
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
          empty.hidden=true;const section=document.createElement('section');section.className='v2-nav-section';const h=document.createElement('h2');h.textContent='Players, teams & picks';section.append(h);
          for(const item of items.slice(0,12)){const a=document.createElement('a');a.className='v2-destination';a.href=item.href;a.textContent=item.name+' · '+item.kind;section.append(a)}entityBox.append(section);
        }
      }
      search.oninput=()=>{filter();++entitySearch;clearTimeout(entityTimer);entityBox.replaceChildren();entityTimer=setTimeout(entities,180)};
      directory.addEventListener('close',()=>{++entitySearch;clearTimeout(entityTimer);entityBox.replaceChildren()});
      directory.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();directory.close();}});
      search.addEventListener('keydown',e=>{if(e.key==='Enter'){const hit=[...directory.querySelectorAll('.v2-destination')].find(a=>!a.hidden&&!a.closest('[hidden]'));if(hit){e.preventDefault();hit.click();}}});
      directory.addEventListener('close',()=>{mobileMenu?.setAttribute('aria-expanded','false');openDirectory?.setAttribute('aria-expanded','false');if(opener&&document.contains(opener))opener.focus({preventScroll:true});});
      document.addEventListener('keydown',e=>{if(e.altKey&&e.key.toLowerCase()==='k'){e.preventDefault();show(matchMedia('(max-width:767px)').matches&&mobileMenu?mobileMenu:openDirectory);}});
      document.getElementById('vnSettings')?.addEventListener('click',()=>{
        directory.addEventListener('close',()=>{
          setOpen(true);
          document.getElementById('vnDensity')?.focus();
        },{once:true});
        directory.close();
      });
    }
    // Between phone and full desktop the row can still overflow: start it at the current tab.
    for (const row of mount.querySelectorAll('.vn-tabs,.vn-workspace-tabs')) {
      const cur = row.querySelector('[aria-current="page"]');
      if (cur && row.scrollWidth > row.clientWidth) row.scrollLeft = Math.max(0, cur.offsetLeft - row.offsetLeft - 16);
    }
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
    if (typeof Vault.fetchKtcValues !== 'function' || typeof Vault.fetchProjections !== 'function') return;
    const box = document.getElementById('vnNotices');
    if (!box) return;
    const [ktc, proj] = await Promise.all([Vault.fetchKtcValues().catch(()=>null),Vault.fetchProjections().catch(()=>null)]);
    const days = iso => (iso ? (Date.now() - new Date(iso).getTime()) / 864e5 : 0);
    const old = [['KTC values', days(ktc?.updated)], ['Projections', days(proj?.updated)]].filter(([, d]) => d > 2);
    if (old.length) box.insertAdjacentHTML('beforeend', notice(`<span>${old.map(([what, d]) => `${what} are ${Math.floor(d)} days old`).join(', ')}: the daily update is behind, so numbers here may be out of date.</span><a href="status.html" class="text-amber-200 hover:text-amber-100 underline underline-offset-2 decoration-amber-200/30">Data status</a>`));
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
      const contextName=document.getElementById('vnLeagueName'),sideLeague=document.getElementById('vnSideLeague');
      if(league?.name){if(contextName)contextName.textContent=league.name;if(sideLeague)sideLeague.textContent=league.name;}
      const userById = new Map((users || []).map(u => [u.user_id, u]));
      const teams = (rosters || []).map(r => {
        const u = userById.get(r.owner_id) || {};
        return { rosterId: r.roster_id, ownerId: r.owner_id, name: Vault.teamLabel(u, r.roster_id) };
      }).sort((a, b) => a.name.localeCompare(b.name));
      if (!teams.length) return; // no such league: the page says so itself
      const mine = Vault.myTeam(teams, leagueId);
      sel.innerHTML = `<option value="" disabled>Your team…</option>` + teams.map(t => `<option value="${t.rosterId}" ${mine && mine.rosterId === t.rosterId ? 'selected' : ''}>${Vault.escapeHtml(t.name)}</option>`).join('');
      sel.classList.remove('hidden');
      const sideTeam=document.getElementById('vnSideTeam'); if(sideTeam&&mine)sideTeam.textContent=mine.name;
      document.getElementById('vnPageName')?.setAttribute('title', league.name + (mine ? ' · ' + mine.name : ''));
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

  // Scroll memory: return to where you were when you come back to a page.
  // Session-only, same-tab, never uploaded. Skips pages with open dialogs/popups.
  (() => {
    try { if ('scrollRestoration' in history) history.scrollRestoration = 'auto'; } catch {}
    const key = 'vault2_scroll_v1';
    const id = () => location.pathname + location.search;
    const read = () => { try { return JSON.parse(sessionStorage.getItem(key) || '{}') || {}; } catch { return {}; } };
    const write = all => { try { sessionStorage.setItem(key, JSON.stringify(all)); } catch {} };
    let current = null;
    const remember = () => {
      if (!current || Vault.popupOpen?.() || document.getElementById('v2Directory')?.open) return;
      const all = read();
      all[current.id] = { y: Math.round(scrollY), t: Date.now(), path: id() };
      const keys = Object.keys(all).sort((a, b) => (all[b].t || 0) - (all[a].t || 0));
      keys.slice(24).forEach(k => delete all[k]);
      write(all);
    };
    addEventListener('scroll', () => { if (current) current.y = Math.round(scrollY); }, { passive: true });
    addEventListener('pagehide', remember);
    document.addEventListener('click', e => { const a = e.target.closest?.('a[href]'); if (a && !a.target && !a.hasAttribute('download') && a.origin === location.origin && a.pathname !== location.pathname) { current = { id: id(), y: Math.round(scrollY) }; remember(); } }, true);
    document.addEventListener('DOMContentLoaded', () => {
      current = { id: id(), y: Math.round(scrollY) };
      const saved = read()[id()];
      if (!saved || !saved.y || Date.now() - saved.t > 6 * 36e5 || location.hash) return;
      let cancelled = false, tries = 0;
      const cancel = () => { cancelled = true; };
      ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(ev => addEventListener(ev, cancel, { passive: true, once: true }));
      const attempt = () => {
        if (cancelled) return;
        if (document.querySelector('#v2Directory[open]') || Vault.popupOpen?.()) { if (++tries < 180) requestAnimationFrame(attempt); return; }
        const max = document.documentElement.scrollHeight - innerHeight;
        if (max >= saved.y - 4 || tries > 45) { scrollTo(0, Math.min(saved.y, Math.max(0, max))); return; }
        tries++;
        if (tries < 180) requestAnimationFrame(attempt);
      };
      requestAnimationFrame(attempt);
    });
  })();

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
    const allowed=new Set([...TABS,...PUBLIC_TOOLS,...INFO].map(t=>t.href));
    function target(e){
      const a=e.target.closest?.('a[href]');if(!a||a.target==='_blank'||a.hasAttribute('download'))return null;
      try{const u=new URL(a.href,location.href),file=u.pathname.split('/').pop();
        if(u.origin!==location.origin||u.pathname.slice(0,u.pathname.lastIndexOf('/')+1)!==location.pathname.slice(0,location.pathname.lastIndexOf('/')+1)||!allowed.has(file)||u.href===location.href||u.hash)return null;
        // Never prefetch offer URLs or arbitrary parameters.
        for(const k of u.searchParams.keys())if(!['league','leagueId','league_id','team'].includes(k))return null;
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

  // Vault accessibility: one keyboard skip link for every page using the shared nav.
  function installSkipLink() {
    try {
      if (document.querySelector('.skip-link')) return;
      const main = document.querySelector('main, #main, [role="main"], #leagueRankingPage');
      if (!main) return;
      if (!main.id) main.id = 'vaultMainContent';
      if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
      main.style.outline = 'none';
      const link = document.createElement('a');
      link.className = 'skip-link'; link.href = '#' + main.id; link.textContent = 'Skip to main content';
      document.body.prepend(link);
    } catch {}
  }
  // The age check waits its turn: it reads files the page is already fetching, and those win.
  document.addEventListener('DOMContentLoaded', () => { render(); installSkipLink(); mountMyTeamPicker(); enhance(); setTimeout(dataAgeNotice, 6000); });
})();
