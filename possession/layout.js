import {config} from './config.js';
export const bays=[
  {id:'Weapons',name:'Weapons Array',color:'#ff424d',x:-11,z:4,bank:[-4.6,17.74,Math.PI]},
  {id:'Shields',name:'Shield Generator',color:'#348aff',x:11,z:4,bank:[4.6,17.74,Math.PI]},
  {id:'Engines',name:'Engines',color:'#46ef93',x:11,z:12,bank:[0,17.74,Math.PI]},
  {id:'Life Support',name:'Life Support',color:'#f6fcff',x:-11,z:-4,bank:[-6.74,13,Math.PI/2]},
  {id:'Sensors',name:'Sensors',color:'#b667ff',x:11,z:-4,bank:[6.74,15.45,-Math.PI/2]}
];
export const core={kind:'core',x:0,z:13,access:{x:0,z:11.4}};
export const storage={kind:'storage',x:-4.8,z:8.5,access:{x:-4.8,z:9.6}};
export const hardware=[];
for(const bay of bays) {
  const [x,z,yaw]=bay.bank;
  for(let i=0;i<config.laser.slots;i++) {
    const offset=(i-(config.laser.slots-1)/2)*config.laser.spacing;
    const sx=x+Math.cos(yaw)*offset,sz=z-Math.sin(yaw)*offset;
    hardware.push({id:bay.id,kind:'wall',x:sx,z:sz,yaw,access:{x:sx+Math.sin(yaw),z:sz+Math.cos(yaw)}});
  }
  for(const dx of [-1,1]) for(const dz of [-1,1]) {
    hardware.push({id:bay.id,kind:'pillar',x:bay.x+dx*config.grid.edge*config.grid.pitch,z:bay.z+dz*config.grid.edge*config.grid.pitch,
      access:{x:bay.x+dx*1.95,z:bay.z+dz*1.95}});
  }
}
