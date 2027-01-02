'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');

test('hidden discussions are reversible and excluded from the normal list', () => {
  assert.match(html, /var showHiddenChats=false/);
  assert.match(html, /\(\!\!c\.hidden\)===showHiddenChats/);
  assert.match(html, /Masquer cette discussion/);
  assert.match(html, /Réafficher cette discussion/);
});

test('international country calling codes include broad regional coverage', () => {
  for (const code of ['+237', '+33', '+234', '+212', '+225', '+254', '+27', '+91', '+81', '+61', '+55', '+971']) {
    assert.ok(html.includes(code), 'missing calling code ' + code);
  }
});

test('push logout deletes the server subscription before clearing the session', () => {
  assert.match(html, /var token=ac\.token/);
  assert.match(html, /fetch\("\/api\/push\/subscription",\{method:"DELETE"/);
  assert.match(html, /refreshTokenMemory=null/);
});

test('production chat does not expose the fake incoming-message simulator', () => {
  assert.doesNotMatch(html, /id="sim"|function simulate\(\)|var FAKE=/);
  assert.match(html, /\$\("sd"\)\.onclick=send/);
  assert.match(html, /\$\("mn"\)\.onclick=chatMenu/);
});


test('the reference drawer contains only the requested group, contact and hidden-chat actions', () => {
  const drawer = html.slice(html.indexOf("function buildDr"), html.indexOf("(function(){var tx=0;", html.indexOf("function buildDr")));
  assert.match(drawer, /Créer un nouveau groupe/);
  assert.match(drawer, /Nouveau contact/);
  assert.doesNotMatch(drawer, /Discussions masquées|\"lock\",\"Discussions masquées\"/);
  assert.doesNotMatch(drawer, /Communautés|Cercles/);
});

test('main navigation is a single bottom bar with four destinations and no duplicate quick links', () => {
  assert.match(html, /function referenceQuickNav\(active\)/);
  assert.match(html, /function bindReferenceQuickNav\(\)/);
  for (const label of ['Discussions','Statuts','Communautés','Appels']) assert.ok(html.includes(label));
  const shell = html.slice(html.indexOf('function shell('), html.indexOf('function mainMenu('));
  assert.match(shell, /referenceQuickNav\(tab\)/);
  assert.doesNotMatch(shell, /referenceQuickNav\(tab\)[\s\S]*referenceQuickNav\(tab\)/);
  assert.match(html, /function mainMenu\(\)\{openDr\(\);\}/);
});

test('hidden discussions open only through the logo long-press and PIN gate', () => {
  assert.match(html, /Accès discret aux discussions masquées/);
  assert.match(html, /hiddenPressTimer=setTimeout\(function\(\)\{/);
  assert.match(html, /hiddenGate\(\)/);
  assert.match(html, /function submitHiddenPin\(\)/);
  assert.match(html, /hiddenPinHash\(pin,S\.cfg\.hiddenPinSalt\)/);
  const hiddenDrawer = html.slice(html.indexOf("function buildDr()"), html.indexOf("(function(){var tx=0;", html.indexOf("function buildDr()")));
  assert.doesNotMatch(hiddenDrawer, /Discussions masquées/);
  assert.doesNotMatch(html, /id="vh"/);
  assert.match(html, /showHiddenChats\?"DISCUSSIONS MASQUÉES":"MES DISCUSSIONS"/);
});


test('status screen has no color palette and accepts TikTok video links', () => {
  assert.match(html, /id="sturl"/);
  assert.match(html, /Ouvrir la vidéo TikTok/);
  assert.ok(html.includes("tiktok\\.com"));
  assert.doesNotMatch(html, /class="status-colors"/);
  assert.doesNotMatch(html, /var SC=/);
  assert.match(html, /Récents/);
});

test('personalization offers an expanded palette while preserving the fixed brand logo', () => {
  assert.match(html, /Rouge corail/);
  assert.match(html, /Bleu profond/);
  assert.ok(html.includes("--bubble-out"));
  assert.match(html, /aria-label="Logo MARKEZ MESSAGE"/);
});

test('calls navigation uses a classic handset outline icon', () => {
  assert.match(html, /class="nav-phone"/);
  assert.match(html, /stroke-linecap="round"/);
});


test('each conversation can keep its own selected color from the expanded palette', () => {
  assert.match(html, /function chatColorMenu\(c\)/);
  assert.match(html, /Couleur de la discussion/);
  assert.match(html, /a\.style\.setProperty\("--bubble-out",c\.color/);
  assert.match(html, /Couleur par défaut/);
});

test('social feed is removed from the frontend while the separate channels screen remains', () => {
  assert.match(html, /function renderChannels/);
  assert.doesNotMatch(html, /📰 Fil d’actualité/);
  assert.doesNotMatch(html, /function renderFeed|function loadFeed|\/api\/feed|\/api\/post/);
});

test('server indicator checks the HTTP health endpoint independently from realtime chats', () => {
  assert.match(html, /fetch\("\/api\/health"/);
  assert.match(html, /SERVER_STATE/);
  assert.match(html, /LIVE=true;upd\(\)/);
});

test('reference palette preserves the logo artwork while matching its cyan and navy colors', () => {
  assert.match(html, /#00d8f4/);
  assert.match(html, /#06152f/);
  assert.match(html, /aria-label="Logo MARKEZ MESSAGE"/);
  assert.match(html, /var LOGO=.*#06152f.*#00d8f4/);
});

test('hidden conversations require a locally configured PIN keypad', () => {
  assert.match(html, /class="hidden-keypad"/);
  assert.match(html, /function hiddenPinHash\(pin,salt\)/);
  assert.match(html, /hiddenPinSalt/);
  assert.match(html, /hiddenPinMode==="confirm"/);
});

test('health status separates a reachable API from database availability', () => {
  assert.match(html, /SERVER_STATE="online"/);
  assert.match(html, /DB_STATE=j\.database\|\|"unknown"/);
  assert.match(html, /accessible · base déconnectée/);
  assert.match(html, /HEALTH_ERROR/);
});


test('reference menu keeps BitChat Premium and the latest screenshot menu order', () => {
  const drawer = html.slice(html.indexOf('function buildDr()'), html.indexOf('(function(){var tx=0;', html.indexOf('function buildDr()')));
  assert.match(drawer, /drawer-profile/);
  assert.match(drawer, /BitChat Premium/);
  assert.match(drawer, /Créer un nouveau groupe/);
  assert.match(drawer, /Nouveau contact/);
  assert.doesNotMatch(drawer, /Discussions masquées/);
  assert.match(drawer, /Paramètres/);
  assert.match(drawer, /Changer de profil/);
  assert.match(drawer, /Aide & Support/);
  assert.match(html, /total>=3/);
  assert.match(html, /Limite atteinte \(3\/3\)/);
});


test('reference drawer groups profile, premium and account actions', () => {
  assert.match(html, /Profitez de plus d’avantages/);
  assert.match(html, /drawer-premium/);
  assert.match(html, /data-v="premium"/);
  assert.match(html, /"user","Changer de profil","acct"/);
  assert.match(html, /"settings","Paramètres","settings"/);
  const hiddenDrawer = html.slice(html.indexOf("function buildDr()"), html.indexOf("(function(){var tx=0;", html.indexOf("function buildDr()")));
  assert.doesNotMatch(hiddenDrawer, /Discussions masquées/);
});


test('responsive layout preserves the four navigation entries across phone tablet and desktop', () => {
  assert.match(html, /@media \(min-width: 1024px\)/);
  assert.match(html, /@media \(min-width: 640px\) and \(max-width: 1023px\)/);
  assert.match(html, /@media \(max-width: 639px\)/);
  assert.match(html, /@media \(max-width: 380px\)/);
  assert.match(html, /@media \(max-height: 520px\) and \(orientation: landscape\)/);
  assert.match(html, /width:100%;max-width:1600px/);
  assert.match(html, /flex-direction:column/);
  assert.match(html, /Discussions/);
  assert.match(html, /Statuts/);
  assert.match(html, /Communautés/);
  assert.match(html, /Appels/);
});

test('reference interface promotes the three-dot control and opens the right-side drawer', () => {
  assert.match(html, /class="ib main-menu-btn" id="mainMenu"/);
  assert.match(html, /function mainMenu\(\)\{openDr\(\);\}/);
  assert.match(html, /reference-drawer-layout/);
  assert.match(html, /"Paramètres","settings"/);
});

test('hidden discussions use a tactile long press with clear feedback and a PIN gate', () => {
  assert.match(html, /aria-label","Appui long pour ouvrir les discussions masquées"/);
  assert.match(html, /logoTarget\.classList\.add\("hidden-pressing"\)/);
  assert.match(html, /},650\)/);
  assert.match(html, /hiddenGate\(\)/);
  assert.match(html, /class="hidden-keypad"/);
  assert.match(html, /function submitHiddenPin\(\)/);
});

test('reference visual treatment reaches the chat screen and message composer', () => {
  assert.match(html, /Harmonisation des écrans secondaires avec la même maquette/);
  assert.match(html, /\.bubble\.sent\{background:linear-gradient/);
  assert.match(html, /\.bubble\.received\{background:linear-gradient/);
  assert.match(html, /\.bar textarea:focus/);
  assert.match(html, /\.bar \.send\{width:44px/);
  assert.match(html, /\.ch\{background:linear-gradient/);
});

test('reference main layout opens the right-side profile drawer from the three-dot control', () => {
  assert.match(html, /class="ib main-menu-btn" id="mainMenu"/);
  assert.match(html, /function mainMenu\(\)\{openDr\(\);\}/);
  assert.match(html, /reference-drawer-layout/);
  assert.match(html, /drawer-profile/);
});

test('reference header includes a working search shortcut and chat audio/video actions', () => {
  assert.match(html, /id="headerSearch"/);
  assert.match(html, /search\.onclick=function\(\)/);
  assert.match(html, /id="callAudio"/);
  assert.match(html, /id="callVideo"/);
  assert.match(html, /startCall\(c,false\)/);
  assert.match(html, /startCall\(c,true\)/);
});

test('reference menu opens as a branded side panel and chat deletion is available in chat actions', () => {
  assert.match(html, /class="drawer-profile"/);
  assert.match(html, /width:min\(390px,91vw\)/);
  assert.match(html, /Supprimer la discussion/);
  assert.doesNotMatch(html, /id="del" title="Supprimer"/);
});

test('hidden PIN view is a dedicated reference screen without the main bottom navigation', () => {
  assert.match(html, /class="hidden-screen"/);
  assert.match(html, /id="hiddenBackTop"/);
  assert.match(html, /id="hiddenMenu"/);
  assert.match(html, /Vos discussions masquées/);
  assert.match(html, /\.hidden-keypad button\[data-key="valider"\]/);
});

test('reference drawer sign-out action uses the existing account logout flow', () => {
  assert.match(html, /function logoutAccount\(\)/);
  assert.match(html, /data-v="logout"/);
  assert.match(html, /Se déconnecter de MARKEZ MESSAGE \?/);
});

test('reference chat composer is compact and opens photo/file choices from one attachment control', () => {
  assert.match(html, /id="em"/);
  assert.match(html, /id="tx" rows="1" placeholder="Écrire un message/);
  assert.match(html, /id="at"/);
  assert.match(html, /id="cam"/);
  assert.match(html, /id="mic"/);
  assert.match(html, /id="sd" aria-label="Envoyer"/);
  assert.match(html, /function emojiPicker\(tx\)/);
  assert.match(html, /Photo ou vidéo/);
  assert.match(html, /Tous les fichiers/);
});

test('reference drawer uses a dedicated premium banner and no generic menu sheet', () => {
  assert.match(html, /drawer-premium/);
  assert.match(html, /Messagerie maillée Bluetooth/);
  assert.match(html, /data-v="premium"/);
  assert.doesNotMatch(html, /sheet\("MENU PRINCIPAL"/);
});

test('reference conversation controls use matching phone, video, camera and voice icons', () => {
  assert.ok(html.includes('id="callAudio"') && html.includes('<path d="M5 3h4l2 5'));
  assert.ok(html.includes('id="callVideo"') && html.includes('<rect x="3" y="6" width="13" height="12"'));
  assert.ok(html.includes('id="cam" title="Photo ou vidéo"'));
  assert.ok(html.includes('id="mic" title="Message vocal"'));
});

test('read receipts update the sender message and red arrows are reserved for read state', () => {
  assert.ok(html.includes('if((m.serverId||m.sid)!==u.id)return'));
  assert.ok(html.includes('read-arrows'));
  assert.ok(html.includes('title="Message lu">↗↙'));
});

test('peer profile photos are shared to conversation participants and refreshed live', () => {
  assert.ok(html.includes('if(x.other_avatar)c.photo=x.other_avatar'));
  assert.ok(html.includes("profile:updated"));
});

test('reference composer has a compact five-column layout with safe small-screen sizing', () => {
  assert.match(html, /id="reference-clean-composer"/);
  assert.match(html, /grid-template-columns:34px minmax\(0,1fr\) 34px 34px 44px/);
  assert.match(html, /grid-template-columns:29px minmax\(0,1fr\) 29px 29px 40px/);
  assert.match(html, /#app:has\(#mm\)>\.bar #tx/);
});

test('audio and video capture use processed audio and adaptive 24-to-30 fps video constraints', () => {
  assert.match(html, /echoCancellation:true,noiseSuppression:true,autoGainControl:true/);
  assert.match(html, /width:\{ideal:640,max:960\}/);
  assert.match(html, /height:\{ideal:360,max:540\}/);
  assert.match(html, /frameRate:\{ideal:24,max:30\}/);
});

test('hidden PIN changes require the current PIN before accepting a replacement', () => {
  assert.match(html, /Entre d’abord ton code secret actuel/);
  assert.match(html, /Code actuel incorrect : modification refusée/);
  assert.match(html, /Confirme ton nouveau code secret/);
});

test('global accent palette drives the chat theme and the default chat uses the reference night wallpaper', () => {
  assert.match(html, /id="unified-theme-and-reference-chat"/);
  assert.match(html, /background-color:#04132b!important/);
  assert.match(html, /id="reference-night-wallpaper"/);
  assert.match(html, /var\(--mm-accent\)/);
  assert.match(html, /c\.accent=this\.value;save\(\);applyCfg\(\)/);
});

test('discussion screen mirrors the latest four-tab reference navigation', () => {
  assert.match(html, /function referenceQuickNav\(active\)/);
  for (const label of ['Discussions','Statuts','Communautés','Appels']) assert.ok(html.includes(label));
  assert.doesNotMatch(html.slice(html.indexOf('function referenceQuickNav(active)'),html.indexOf('function bindReferenceQuickNav')),/Chaînes/);
  assert.match(html, /reference-quick-navigation/);
  assert.match(html, /latest-reference-screen-alignment/);
});

test('functional controls use neutral symbols rather than decorative animal or object emojis', () => {
  const menu = html.slice(html.indexOf('function chatMenu()'), html.indexOf('function toggleBlock', html.indexOf('function chatMenu()')));
  assert.match(menu, /Masquer cette discussion/);
  assert.match(menu, /Bloquer ce contact/);
  assert.match(menu, /Signaler ce contact/);
  assert.match(menu, /Supprimer la discussion/);
  assert.doesNotMatch(menu, /[🐵🙈🐒🚩🗑📡⭐]/u);
});


test('latest reference secondary screens keep the status, community and call layouts', () => {
  assert.match(html, /class="status-own"/);
  assert.match(html, /class="community-empty"/);
  assert.match(html, /class="community-illustration"/);
  assert.match(html, /class="row call-row"/);
  assert.match(html, /class="meta call-meta"/);
  assert.match(html, /id="reference-hidden-pin-refinement"/);
});


test('reference menu and application accents use vector icons and live profile counts', () => {
  assert.match(html, /function referenceDrawerIcon\(name\)/);
  assert.match(html, /drawer-crown/);
  assert.match(html, /drawerProfileCount/);
  assert.match(html, /api\("\/api\/profiles"\)/);
  assert.match(html, /id="reference-global-accent-sync"/);
  assert.match(html, /id="reference-vector-icons"/);
});

test('reference search and status actions stay compact until requested', () => {
  assert.match(html, /id="reference-search-shortcut"/);
  assert.match(html, /id="statusFab"/);
  assert.match(html, /id="statusComposer" style="display:none"/);
  assert.match(html, /showCommunityForm/);
});


test('conversation previews distinguish read arrows from delivered checks', () => {
  assert.match(html, /l\.st==="rd"\?/);
  assert.match(html, /class="read-arrows"/);
  assert.match(html, /class="preview-checks"/);
});


test('voice recording has no free or premium duration cutoff', () => {
  assert.match(html, /function recToggle\(\)/);
  assert.match(html, /mr\.start\(1000\)/);
  assert.doesNotMatch(html, /setInterval\(function\(\)\{if\(Date\.now\(\)-t0>=/);
  assert.doesNotMatch(html, /plan==="premium"\?300000:180000/);
});

test('status cards open a full-screen viewer with previous and next navigation', () => {
  assert.match(html, /function openStatusViewer\(list,id\)/);
  assert.match(html, /data-open-status=/);
  assert.match(html, /status-viewer-prev/);
  assert.match(html, /status-viewer-next/);
  assert.match(html, /\/api\/statuses\//);
  assert.match(html, /expire après 24 h/);
});

test('Creator dashboard has a direct main-header shortcut only for the Creator account', () => {
  assert.match(html, /creatorShortcut=S\.acc&&S\.acc\.plan===\"creator\"/);
  assert.match(html, /id=\"creatorShortcut\"/);
  assert.match(html, /creatorBtn\.onclick=function\(\)\{view=\"creator\";render\(\);\}/);
  const drawer = html.slice(html.indexOf('function buildDr()'), html.indexOf('(function(){var tx=0;', html.indexOf('function buildDr()')));
  assert.match(drawer, /if\(isCreator\)go\.splice\(4,0,\[\"user\",\"Espace Créateur\",\"creator\"\]\)/);
});
