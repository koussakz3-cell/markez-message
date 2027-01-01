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


test('communities appear only once in the bottom navigation, not in the side drawer', () => {
  const drawer = html.slice(html.indexOf("function buildDr"), html.indexOf("function openDr"));
  assert.doesNotMatch(drawer, /Communautés/);
});

test('main navigation exposes discussions, statuses, communities and calls only', () => {
  assert.match(html, /\["list","💬","Discussions"\],\["status","◉","Statuts"\],\["comm","🌐","Communautés"\],\["calls",\x27<svg class="nav-phone"/);
  assert.match(html, /function mainMenu\(\)/);
  const menu=html.slice(html.indexOf("function mainMenu"),html.indexOf("window.addEventListener",html.indexOf("function mainMenu")));
  assert.doesNotMatch(menu, /Communautés/);
  assert.match(html, /\["⚙ Paramètres"/);
});

test('hidden discussions open through a discreet long press on the original logo', () => {
  assert.match(html, /Accès discret aux discussions masquées/);
  assert.match(html, /a\.querySelector\("header \.logo"\)/);
  assert.match(html, /hiddenPressTimer=setTimeout\(function\(\)\{/);
  assert.match(html, /hiddenGate\(\)/);
  assert.match(html, /function submitHiddenPin\(\)/);
  assert.match(html, /hiddenPinHash\(pin,S\.cfg\.hiddenPinSalt\)/);
  assert.match(html, /"🔒 Espace privé"/);
  assert.doesNotMatch(html, /id="vh"/);
  assert.match(html, /showHiddenChats\?"DISCUSSIONS MASQUÉES":"MES DISCUSSIONS"/);
});


test('status screen has no color palette and accepts TikTok video links', () => {
  assert.match(html, /id="sturl"/);
  assert.match(html, /Ouvrir la vidéo TikTok/);
  assert.ok(html.includes("tiktok\\.com"));
  assert.doesNotMatch(html, /class="status-colors"/);
  assert.doesNotMatch(html, /var SC=/);
  assert.match(html, /MISES À JOUR DE MES CONTACTS/);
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

test('social feed is removed from the frontend and channels have their own entry', () => {
  assert.match(html, /📡 Chaînes/);
  assert.doesNotMatch(html, /📰 Fil d’actualité/);
  assert.match(html, /function renderChannels/);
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


test('reference menu keeps BitChat Premium visible and exposes the three-profile manager', () => {
  const menu = html.slice(html.indexOf('function mainMenu()'), html.indexOf('window.addEventListener("online"', html.indexOf('function mainMenu()')));
  assert.match(menu, /BitChat Premium/);
  assert.match(menu, /👤 Profils/);
  assert.ok(menu.indexOf('Contacts') < menu.indexOf('BitChat Premium'));
  assert.ok(menu.indexOf('Espace privé') < menu.indexOf('BitChat Premium'));
  assert.ok(menu.indexOf('BitChat Premium') < menu.indexOf('Profils'));
  assert.match(html, /total>=3/);
  assert.match(html, /Limite atteinte \(3\/3\)/);
  assert.match(html, /Profil '\+\(i\+1\)/);
  assert.match(html, /id="profileCount"/);
});


test('reference drawer separates BitChat Premium and profile sections', () => {
  assert.match(html, /Messagerie maillée Bluetooth/);
  assert.match(html, /dr-divider/);
  assert.match(html, /data-v="premium"/);
  assert.match(html, /data-v="acct"/);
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

test('reference interface promotes the main three-dot menu and keeps settings inside it', () => {
  assert.match(html, /class="ib main-menu-btn" id="mainMenu"/);
  assert.match(html, /o\.className="sheet"\+\(kind\?/);
  assert.match(html, /sheet\("MENU PRINCIPAL",items,"main-menu-sheet"\)/);
  assert.match(html, /\.main-menu-btn\{width:56px/);
  assert.match(html, /\.main-menu-sheet>div/);
  assert.match(html, /\["⚙ Paramètres"/);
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

test('reference main layout gives the three-dot menu a prominent labelled control', () => {
  assert.match(html, /class="ib main-menu-btn" id="mainMenu"/);
  assert.match(html, /<small>MENU<\/small>/);
  assert.match(html, /MENU PRINCIPAL/);
  assert.match(html, /⚙ Paramètres/);
});

test('reference header includes a working search shortcut and chat audio/video actions', () => {
  assert.match(html, /id="headerSearch"/);
  assert.match(html, /search\.onclick=function\(\)/);
  assert.match(html, /id="callAudio"/);
  assert.match(html, /id="callVideo"/);
  assert.match(html, /startCall\(c,false\)/);
  assert.match(html, /startCall\(c,true\)/);
});

test('main menu opens as a branded side panel and chat deletion is available in chat actions', () => {
  assert.match(html, /class="menu-hero"/);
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

test('main menu sign-out action uses the existing account logout flow', () => {
  assert.match(html, /function logoutAccount\(\)/);
  assert.match(html, /if\(confirm\("Se déconnecter de MARKEZ MESSAGE \?"\)\)logoutAccount\(\)/);
  assert.match(html, /\$\("lo"\)\.onclick=logoutAccount/);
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

test('reference main menu has no generic cancel button and highlights BitChat Premium', () => {
  assert.match(html, /var cancel=kind==="main-menu-sheet"\?"":/);
  assert.match(html, /\.main-menu-sheet \.btn\[data-i="3"\]/);
  assert.match(html, /margin-top:auto/);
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

test('global accent palette drives the chat theme and the conversation background is black', () => {
  assert.match(html, /id="unified-theme-and-black-chat"/);
  assert.match(html, /background-color:#02050b!important/);
  assert.match(html, /var\(--mm-accent\)/);
  assert.match(html, /c\.accent=this\.value;save\(\);applyCfg\(\)/);
});

test('discussion screen mirrors the reference quick navigation with five icon-labelled destinations', () => {
  assert.match(html, /function referenceQuickNav\(\)/);
  for (const label of ['Discussions','Statuts','Communautés','Chaînes','Appels']) assert.ok(html.includes('>'+label+'</button>') || html.includes('>'+label+'<'));
  assert.match(html, /data-ref-view="channels"/);
  assert.match(html, /reference-quick-navigation/);
  assert.match(html, /main:has\(\.reference-quick-nav\)>.ref-screen-title/);
});

test('functional controls use neutral symbols rather than decorative animal or object emojis', () => {
  const menu = html.slice(html.indexOf('function chatMenu()'), html.indexOf('function toggleBlock', html.indexOf('function chatMenu()')));
  assert.match(menu, /Masquer cette discussion/);
  assert.match(menu, /Bloquer ce contact/);
  assert.match(menu, /Signaler ce contact/);
  assert.match(menu, /Supprimer la discussion/);
  assert.doesNotMatch(menu, /[🐵🙈🐒🚩🗑📡⭐]/u);
});
