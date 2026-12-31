import {config} from './config.js';
import {find,percent} from './hud.js';
import {command,completion} from './terminal.js';

export function renderTerminal(g) {
  const t=g.terminal;
  const el=find('#terminal');
  el.hidden=!t.open;
  if(!t.open) return;
  const log=find('#log'), history=t.log.join('\n');
  if(log.textContent!==history) {
    log.textContent=history;
    log.scrollTop=log.scrollHeight;
  }
  const status=['Trace '+Math.ceil(t.trace)+'%',t.channel||'Disconnected','Lock '+percent(g.home.lock)];
  if(t.upload) status.push('Upload '+percent(t.upload.progress));
  if(t.pending) status.push('Queued '+Math.ceil(t.pending.left)+'s');
  if(t.cooldown) status.push('Reconnect '+Math.ceil(t.cooldown)+'s');
  if(t.counter) status.push('Purge '+t.counter.id+' · '+Math.ceil(t.counter.left)+'s');
  find('#channel').textContent=status.join('  /  ');
  const shake=g.time-g.lastHit<config.terminal.shake;
  el.style.marginLeft=shake?Math.sin(80*g.time)*7+'px':'0';
}

export function bindTerminal(current,leave) {
  const input=find('#input');
  find('#disconnect').onclick=leave;
  find('#shell').onsubmit=e=>{
    e.preventDefault();
    if(input.value.trim()) command(current(),input.value);
    input.value='';
  };
  find('#terminal').onkeydown=e=>{
    e.stopPropagation();
    if(e.code==='Escape') {e.preventDefault();leave();}
    if(e.code==='Tab') {
      e.preventDefault();
      input.value=completion(input.value);
      input.focus();
    }
  };
}
