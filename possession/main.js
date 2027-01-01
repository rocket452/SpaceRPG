import {nextLiving,rifleOrder} from './boarding.js';
import {enableAudio,tone,damageAudio} from './audio.js';
import { config } from './config.js';
import { possess, look, roomAt } from './deck.js';
import { createView } from './view.js';

import {bindTerminal,renderTerminal} from './terminal-ui.js';
import {activeBay,buildAction} from './grid.js';
import {use} from './engineering.js';
import {createGame,order,tick,atConsole} from './battle.js';
import {combatHud,endScreen} from './hud.js';
let game=createGame(), deck=game.deck;
let started=false;
function restart(settings) {
  game=createGame(settings);
  deck=game.deck;
  keys.clear();
  find('#end').hidden=true;
  enter();
}
const keys = new Set();
const find = selector => document.querySelector(selector);
const canvas = find('#world');
const draw = createView(canvas);
const icons = [
  '<path d="M3 12 12 5l9 7M3 19l9-7 9 7"/>',
  '<circle cx="12" cy="12" r="8"/><path d="M12 1v6m0 10v6M1 12h6m10 0h6"/><circle cx="12" cy="12" r="1"/>',
  '<path d="M14 3a6 6 0 0 0-5 8L3 17a3 3 0 0 0 4 4l6-6a6 6 0 0 0 8-7l-4 4-4-1-1-4 4-4Z"/>',
  '<path d="M12 2 3 6v5q0 7 9 11 9-4 9-11V6Z"/><path d="M12 8v8m-4-4h8"/>'
].map(shape => '<svg aria-hidden="true" viewBox="0 0 24 24">'+shape+'</svg>');

function selectCrew(index) {
  if (!started || game.result || game.terminal.open || deck.transfer || deck.paused || !deck.bodies[index]?.hp || index === deck.active) return;
  game.panel=false;
  possess(deck,index);
  tone(330,990,0.38);
  keys.clear();
}

const slots = config.crew.map(({name,color},i) => {
  const button = document.createElement('button');
  button.style.setProperty('--role',color);
  button.innerHTML = '<kbd>'+(i+1)+'</kbd><span class="symbol">'+icons[i]+
    '</span><div><strong>'+name+'</strong><small></small></div>';
  button.onclick = () => selectCrew(i);
  find('nav').append(button);
  return button;
});

let lastRole, lastView, lastRoom;
function updateHud() {
  const {active,exterior,transfer,bodies} = deck;
  if (lastRole !== active) {
    document.body.style.setProperty('--role',config.crew[active].color);
    find('#role').textContent = config.crew[active].name;
    find('#emblem').innerHTML = icons[active];
    slots.forEach((button,i) => button.setAttribute('aria-pressed',String(i===active)));
    lastRole = active;
    lastRoom = null;
  }
  const room = roomAt(bodies[active]);
  if (room !== lastRoom || lastView !== exterior) {
    find('#room').textContent = exterior ? 'Exterior view' : room;

    find('#view span').textContent = exterior ? 'Return to crew' : 'Exterior view';
    find('#dot').hidden = exterior;
    canvas.setAttribute('aria-label',exterior ? 'Both ships' : room);
    lastRoom = room;
    lastView = exterior;
  }
  const message = find('#transfer');
  if (transfer) {
    if (message.hidden) {
      const role = config.crew[transfer.to];
      find('#transferText').textContent = 'Transferring to '+role.name;
      message.style.setProperty('--dest',role.color);
    }
    document.body.style.setProperty('--link',config.crew[transfer.to].color);
    document.body.style.setProperty('--fade',Math.sin(Math.PI*transfer.left/config.transfer));
    find('#progress i').style.transform = 'scaleX('+(1-transfer.left/config.transfer)+')';
  }
  message.hidden = !transfer;
}

let dragMode = false;
let pendingPlacement;
const locked = () => document.pointerLockElement === canvas;

function pause() {
  if (game.result || !started) return;
  keys.clear();
  deck.paused = true;
  find('#pause').hidden = false;
  if (locked()) document.exitPointerLock();
}

function dragFallback() {
  dragMode = true;
  find('#fallback').hidden = false;
}

async function enter() {
  started=true;
  enableAudio();
  previous = performance.now();
  deck.paused = false;
  find('#pause').hidden = true;
  find('#enter').hidden = true;
  if (locked() || dragMode) return;
  try {
    await canvas.requestPointerLock();
  } catch {
    dragFallback();
  }
}

document.addEventListener('pointerlockchange', () => {
  if (!locked() && !game.terminal.open) pause();
  else {
    dragMode = false;
    find('#fallback').hidden = true;
  }
});
document.addEventListener('pointerlockerror',dragFallback);
document.addEventListener('mousemove',e => {
  if(pendingPlacement && Math.hypot(e.clientX-pendingPlacement.x,e.clientY-pendingPlacement.y)>config.grid.dragTolerance) pendingPlacement=null;
  if (locked() || (dragMode && e.buttons===1)) look(deck,e.movementX,e.movementY);
});
window.addEventListener('blur',() => keys.clear());
function openTerminal() {
  keys.clear();
  game.terminal.open=true;
  find('#keys').hidden=true;
  if(locked()) document.exitPointerLock();
  renderTerminal(game);
  find('#input').focus();
}
bindTerminal(()=>game,()=>{
  game.terminal.open=false;
  find('#input').blur();
  renderTerminal(game);
  enter();
});
canvas.oncontextmenu=e=>{if(game.build) e.preventDefault();};
canvas.addEventListener('mousedown',e=>{
  pendingPlacement=null;
  if(game.build && activeBay(game)) {
    if(dragMode && e.button===0) {
      pendingPlacement={x:e.clientX,y:e.clientY};
      return;
    }
    if(e.button===0 || e.button===2) buildAction(game,e.button===0?'place':'remove');
    return;
  }
  if(started && e.button===0 && (locked() || dragMode) && rifleOrder(game,'Shoot')) tone(220,42,0.15,0.14);
});
window.addEventListener('mouseup',e=>{
  if(pendingPlacement && e.button===0 && e.target===canvas) buildAction(game,'place');
  pendingPlacement=null;
});
canvas.onclick = ()=>{ if(!game.terminal.open && !locked() && !dragMode) enter(); };
find('#enter').onclick = enter;
find('#resume').onclick = enter;
function switchView() {
  deck.exterior = !deck.exterior;
  keys.clear();
}
function controls() {
  find('#keys').hidden = !find('#keys').hidden;
}
find('#view').onclick = switchView;
find('#help').onclick = controls;
window.addEventListener('keydown',e => {
  if (game.terminal.open || !started || game.result || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.code === 'Tab') e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'Escape') {
    if (deck.paused) enter();
    else pause();
    return;
  }
  if (deck.paused) return;
  if(e.code==='KeyB' && (game.build || activeBay(game))) {
    game.build=!game.build;
    game.supportMode=false;
    return;
  }
  if(game.build && e.code==='KeyF') {
    game.supportMode=!game.supportMode;
    return;
  }
  if(game.build && e.code==='KeyE' && activeBay(game)===game.home.net.reactor) return buildAction(game,'priority');
  if(game.build && e.code==='KeyR') return buildAction(game,'rotate');
  if(e.code==='KeyC' && !deck.transfer && atConsole(deck,1)) {e.preventDefault();return openTerminal();}
  if (/^Digit[1-4]$/.test(e.code)) selectCrew(Number(e.code.at(-1))-1);
  else if (e.code==='Tab') selectCrew(nextLiving(deck));
  else if (e.code==='KeyV') switchView();
  else if (e.code==='KeyH') controls();
  else { if(e.code==='KeyE' && use(game)) return; if(rifleOrder(game,e.code)) return; order(game,e.code); keys.add(e.code); }
});
window.addEventListener('keyup',e=>{
  keys.delete(e.code);
});

let previous = performance.now();
function frame() {
  const now = performance.now();
  const elapsed = Math.max(0,(now-previous)/1000);
  previous = now;
  if (started && !game.result) {
    const typing=game.terminal.open;
    const lastHit=game.lastHit;
    tick(game,elapsed,keys);
    if (game.lastHit!==lastHit) tone(135,40,0.26,0.13);
    for(const shot of game.shots) {
      if(shot.audible) continue;
      shot.audible=true;
      if(shot.torpedo) tone(90,540,0.55);
      else tone(shot.from===game.home?720:490,105,0.33,0.035);
    }
    if(typing && !game.terminal.open) {
      find('#input').blur();
      find('#enter').textContent='Return to crew';
      find('#enter').hidden=false;
    }
    damageAudio(game);
    if (game.alarm) { tone(620,390,0.45); game.alarm=false; }
    if (game.result) {
      find('#keys').hidden=true;
      find('#enter').hidden=true;
      if (locked()) document.exitPointerLock();
      game.terminal.open=false;
      endScreen(game,restart);
    }
  }
  combatHud(game);
  renderTerminal(game);
  updateHud();
  draw(game);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
