// Distances in metres, times in seconds, angles in radians.
export const config = {
  transfer: 1.5,
  walk: 3.8,
  sprint: 6.5,
  radius: 0.34,
  eyeHeight: 1.62,
  sensitivity: 0.0022,
  pitchLimit: 1.45,
  fieldOfView: 72,
  maxFrame: 0.1,
  step: 0.05,
  noticeTime: 3,
  reach: 2.35,
  battle: {
    hull: 1500, shield: 300, subsystem: 155, reactor: 680, reboot: 0.3,
    shieldRate: 1.45, shieldDelay: 4, interval: 6.05, damage: 41, systemShare: 0.59,
    accuracy: 0.86, dodge: 0.09, evade: 0.19, evadePenalty: 0.12,
    closeBonus: 1.24, closeAccuracy: 0.1, protect: 0.38, escapeTime: 65,
    turn: 5, turnCooldown: 44, turnDodge: 0.78,
    lockRate: 0.04, lockBoost: 0.16, lockAccuracy: 0.12, weakBonus: 1.28,
    scanTime: 28, modTime: 8, modCooldown: 34, modAbsorb: 0.52,
    torpedoes: 4, travel: 4.5, torpedoDamage: 128, intercept: 0.45, torpedoReload: 22,
    beamTime: 1.5, decision: 17, firstDecision: 9, volleyAt: 0.45,
    alphaTime: 1.85, alphaDamage: 1.9, disableDamage: 0.72, disableShare: 1.9,
    enemyDamage: 1.2, enemyHP: 1, initialCharge: 0.35, highDraw: 0.5, aiWeapons:4, enemyTurnAt:0.76, enemyModAt:0.8,
    minDifficulty: 0.5, maxDifficulty: 2, difficultyStep: 0.1
  },
  power: {
    initial:[3,3,2,2], reserved:1, output:14, safe:11, maximum:5, spool:1.25,
    baseline:[3,3,2,2], extra:2, boostTime:14, boostCooldown:38, boostHeat:2.9,
    cap:100, warn:70, critical:90, build:1.1, cool:0.6, faultEvery:9,
    fault:22, burn:46, ventTime:5, ventRate:18, lifeHeal:0.5
  },
  damage: {
    crewHP:100, repairTime:7, juryTime:2.2, partial:0.60, juryFail:0.12,
    engineerSpeed:1.65, aiSpeed:0.78, assist:0.24, walk:3.1, reach:1.55,
    spread:34, fireDps:1.9, burnRate:0.6, leakHeat:1.15, oxygenLoss:0.09,
    oxygenGain:0.08, thinAir:0.32, suffocate:3, enemyRepair:20, hazardThreshold:0.08,
    ventRoom:8, arrival:0.28
  },
  engineering: {
    valveTime:1.8, steamFill:3, steamClear:1.1, fogDensity:0.94,
    leakWarmup:10, leakDamage:8, leakCool:5, thermalLimit:100,
    lineHeat:4, lineCool:6, bypass:1.3, blowoutRate:0.018,
    coreBoost:1.3, coreHeat:2.8, coreDamage:13, burnThrough:10, fireRadius:1.55,
    valves:{
      Weapons:{x:-2.55,z:-2.6},Shields:{x:4.9,z:-11.8},Engines:{x:-4.4,z:10.6},
      Reactor:{x:2.35,z:10.1},'Life Support':{x:1.95,z:3.4}
    },
    spares:3, carrySpeed:0.84, pullTime:1.2, salvageTime:2.4,
    spliceTime:3.6, rerouteTime:11, rerouteEfficiency:0.8, inspectRange:5,
    storage:{x:4.55,z:14.6}, hall:{x:0,z:-6.4},
    audioRange:6, humFade:0.09, pitchVariation:0.28, humHz:88, humVolume:0.019, alarmVolume:0.065, ambientVolume:0.055,
    sounds:{
      'Coolant leak':{alarm:[890,870,0.65],local:[2400,1450,0.24],period:0.23},
      Conduit:{alarm:[1180,510,0.24],local:[1560,220,0.07],period:0.29},
      Component:{alarm:[420,135,0.75],local:[270,63,0.32],period:1.8},
      Fire:{alarm:[570,1060,0.55],local:[125,42,0.16],period:0.14}
    }
  },
  terminal: {
    trace:1.7, penalty:12, mask:24, maskCooldown:15, cap:100, firewallStep:0.2,
    upload:5, aiUpload:15, aiCommand:9, minLock:0.32, enemyPurge:22, maxDelay:30,
    siphonTime:20, stolen:2, outage:12, cooldown:24, counterTime:22, resetTime:3,
    logSize:40, shake:0.35
  },
  boarding: {
    threshold:0.65, arrival:94, minimum:2, maximum:3, hp:72, speed:2.2,
    grace:3, reach:1.25, interval:1.8, wound:8, sabotage:16,
    securityRange:7, securityInterval:1.5, securityDamage:6, panic:5.8, heal:20, follow:1,
    magazine:10, damage:36, spread:0.022, recoil:0.026, intervalRifle:0.23,
    reload:1.8, width:0.4, height:1.85, fallback:0.22
  },
  feedback:{shake:0.35, angle:0.019, marker:0.85, muzzle:0.18},
  simulation:{runs:100,seed:1701,limit:600,sample:1,reaction:0.25,dodgeAt:0.78},
  crew: [
    { name: 'Captain', color: '#ffbf50', x: -1.55, z: -10.1, yaw: 0.04 },
    { name: 'Tactical', color: '#44dacf', x: 2.1, z: -13.7, yaw: 0 },
    { name: 'Engineer', color: '#fb875b', x: -2.6, z: 12.4, yaw: Math.PI },
    { name: 'Security', color: '#aa9afe', x: 1.6, z: -1.7, yaw: Math.PI / 2 }
  ]
};
