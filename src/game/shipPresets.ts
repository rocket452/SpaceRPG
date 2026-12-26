import { Ability, Mission, ShipClass, Weapon } from '../types';
import { PLAYABLE_SHIP_ARCHETYPES } from './ShipArchetypeDefinitions';

export const DEFAULT_WEAPONS: Record<string, Weapon> = {
  phaser_array: {
    id: 'phaser_array',
    name: 'Phaser Array',
    type: 'phaser_beam',
    firingArc: 'broadside',
    baseDamage: 21,
    cooldown: 2.0,
    currentCooldown: 0,
    energyCost: 15,
    range: 100,
    color: '#38bdf8',
    isTorpedo: false,
    soundName: 'phaser',
  },
  broadside_phaser: {
    id: 'broadside_phaser',
    name: 'Broadside Phaser Bank',
    type: 'phaser_beam',
    firingArc: 'broadside',
    baseDamage: 18,
    cooldown: 2.2,
    currentCooldown: 0,
    energyCost: 12,
    range: 88,
    color: '#0284c7',
    isTorpedo: false,
    soundName: 'phaser',
  },
  heavy_disruptor: {
    id: 'heavy_disruptor',
    name: 'Heavy Disruptor Cannon',
    type: 'disruptor_beam',
    firingArc: 'broadside',
    baseDamage: 33,
    cooldown: 3.0,
    currentCooldown: 0,
    energyCost: 22,
    range: 95,
    color: '#ef4444',
    isTorpedo: false,
    soundName: 'disruptor',
  },
  plasma_beam: {
    id: 'plasma_beam',
    name: 'Plasma Beam Emitter',
    type: 'plasma_beam',
    firingArc: 'broadside',
    baseDamage: 24,
    cooldown: 2.5,
    currentCooldown: 0,
    energyCost: 18,
    range: 88,
    color: '#10b981',
    isTorpedo: false,
    soundName: 'plasma',
  },
  photon_torpedo: {
    id: 'photon_torpedo',
    name: 'Photon Torpedo Launcher',
    type: 'photon_torpedo',
    firingArc: 'forward_45',
    baseDamage: 70, // High burst damage against unshielded hulls!
    cooldown: 5.0,
    currentCooldown: 0,
    energyCost: 25,
    range: 113,
    color: '#f97316',
    isTorpedo: true,
    soundName: 'photon',
  },
  quantum_torpedo: {
    id: 'quantum_torpedo',
    name: 'Quantum Torpedo Tube',
    type: 'quantum_torpedo',
    firingArc: 'forward_45',
    baseDamage: 95,
    cooldown: 7.0,
    currentCooldown: 0,
    energyCost: 35,
    range: 125,
    color: '#8b5cf6',
    isTorpedo: true,
    soundName: 'quantum',
  },
  aft_torpedo: {
    id: 'aft_torpedo',
    name: 'Aft Photon Torpedo',
    type: 'photon_torpedo',
    firingArc: 'aft_45',
    baseDamage: 60,
    cooldown: 5.5,
    currentCooldown: 0,
    energyCost: 20,
    range: 100,
    color: '#f97316',
    isTorpedo: true,
    soundName: 'photon',
  },
};

export const DEFAULT_ABILITIES: Ability[] = [
  {
    id: 'inertial_mine',
    name: 'MAGNETIC MINE [E]',
    description: 'Ejects a heavy stationary Inertial Magnetic Mine at current location. Arms in 1.2s and projects a 30m Gravity Hazard Field for 12s that detonates on enemy proximity for 800 Kinetic damage & shockwave push.',
    category: 'tactical',
    cooldown: 16,
    currentCooldown: 0,
    powerCost: 20,
    iconName: 'Flame',
  },
  {
    id: 'shield_rebalance',
    name: 'Shield Rebalance',
    description: 'Redirects 25% shield capacity from healthy quadrants to replenish a collapsing quadrant.',
    category: 'engineering',
    cooldown: 15, // 15s cooldown
    currentCooldown: 0,
    powerCost: 20,
    iconName: 'Shield',
  },
  {
    id: 'vector_burst',
    name: 'Vector Burst',
    description: 'Side thrusters push the ship over by about 16 m, the way it is being turned, or ahead.',
    category: 'tactical',
    cooldown: 18, // 18.0s cooldown
    currentCooldown: 0,
    powerCost: 20,
    iconName: 'Navigation',
  },
  {
    id: 'distribute_shields',
    name: 'Distribute Shields',
    description: 'Equalizes energy evenly across all 4 shield arcs, transferring power from stronger quadrants to bolster damaged ones.',
    category: 'engineering',
    cooldown: 12,
    currentCooldown: 0,
    powerCost: 20,
    iconName: 'Shield',
  },
  {
    id: 'fire_at_will',
    name: 'Beams: Fire at Will',
    description: 'Overcharges all beam arrays for 8 seconds, firing at multiple targets with increased rate of fire.',
    category: 'tactical',
    cooldown: 20,
    currentCooldown: 0,
    duration: 8,
    powerCost: 30,
    iconName: 'Zap',
  },
  {
    id: 'torpedo_high_yield',
    name: 'Torpedo: High Yield',
    description: 'Empowers next torpedo attack to deal 80% bonus damage and cause a kinetic shockwave.',
    category: 'tactical',
    cooldown: 18,
    currentCooldown: 0,
    duration: 10,
    powerCost: 25,
    iconName: 'Flame',
  },
  {
    id: 'tachyon_beam',
    name: 'Tachyon Beam Siphon',
    description: 'Drains enemy shield arc facing you and transfers energy to your weakest shield arc.',
    category: 'science',
    cooldown: 15,
    currentCooldown: 0,
    powerCost: 25,
    iconName: 'Radio',
  },
  {
    id: 'hazard_emitters',
    name: 'Hazard Emitters',
    description: 'Repairs hull integrity over 10 seconds and cleanses subsystem disruptions.',
    category: 'science',
    cooldown: 22,
    currentCooldown: 0,
    duration: 10,
    powerCost: 20,
    iconName: 'Activity',
  },
];

export function getShipAbilities(sc: ShipClass): Ability[] {
  const abilities: Ability[] = [
    {
      id: 'distribute_shields',
      name: 'Distribute Shields',
      description: 'Equalize energy across all 4 shield arcs, draining stronger arcs to bolster damaged ones.',
      category: 'engineering',
      cooldown: 12,
      currentCooldown: 0,
      powerCost: 20,
      iconName: 'Shield',
    },
    {
      id: 'fire_at_will',
      name: 'Beams: Fire at Will',
      description: 'Overcharge beam arrays for 8s across all targets.',
      category: 'tactical',
      cooldown: 20,
      currentCooldown: 0,
      duration: 8,
      powerCost: 30,
      iconName: 'Zap',
    },
    {
      id: 'torpedo_high_yield',
      name: 'Torpedo: High Yield',
      description: 'Empower next torpedo payload by +80% kinetic damage.',
      category: 'tactical',
      cooldown: 18,
      currentCooldown: 0,
      duration: 10,
      powerCost: 25,
      iconName: 'Flame',
    },
  ];

  if (sc.id.includes('brawler') || sc.id.includes('dreadnought')) {
    abilities.unshift({
      id: 'inertial_mine',
      name: 'Magnetic Mine',
      description: 'Ejects a heavy stationary Inertial Magnetic Mine at current location. Arms in 1.2s and projects a 30m Gravity Hazard Field for 12s that detonates on enemy proximity for 800 Kinetic damage & shockwave push.',
      category: 'tactical',
      cooldown: 12,
      currentCooldown: 0,
      powerCost: 20,
      iconName: 'Flame',
    });
  }

  if (sc.id.includes('dragoon') || sc.id.includes('interceptor')) {
    abilities.unshift({
      id: 'vector_burst',
      name: 'Vector Burst',
      description: 'Side thrusters push the ship over by about 16 m, the way it is being turned, or ahead.',
      category: 'tactical',
      cooldown: 18,
      currentCooldown: 0,
      powerCost: 20,
      iconName: 'Navigation',
    });
  }

  if (sc.id.includes('carrier') || sc.id.includes('aegis')) {
    abilities.unshift({
      id: 'launch_drone',
      name: 'Launch Fighter',
      description: 'Launches an Interceptor Fighter Drone from the hangar bay to intercept targets and defend the carrier (max 6 active).',
      category: 'tactical',
      cooldown: 1.0,
      currentCooldown: 0,
      powerCost: 10,
      iconName: 'Radio',
    });
    abilities.splice(1, 0, {
      id: 'swarm_detonation',
      name: 'Swarm Detonation',
      description: 'Overloads active drone fusion cores for 1.2s (+40% speed). Drones detonate on arrival or contact, dealing 250 AoE Heavy Kinetic Damage (10m radius).',
      category: 'tactical',
      cooldown: 18,
      currentCooldown: 0,
      powerCost: 20,
      iconName: 'Flame',
    });
  }

  if (sc.id.includes('support') || sc.id.includes('sanctuary')) {
    abilities.unshift({
      id: 'aegis_restoration_pulse',
      name: 'Aegis Restoration Wave',
      description: 'Projects an omni-directional repair pulse restoring +100 shield HP per quadrant and +180 hull HP to all allied vessels within 220m.',
      category: 'science',
      cooldown: 14,
      currentCooldown: 0,
      powerCost: 20,
      iconName: 'Shield',
    });
    abilities.push({
      id: 'hazard_emitters',
      name: 'Hazard Emitters',
      description: 'Repairs own hull integrity over 10s and cleanses subsystem disruptions.',
      category: 'science',
      cooldown: 22,
      currentCooldown: 0,
      duration: 10,
      powerCost: 20,
      iconName: 'Activity',
    });
  }

  return abilities;
}

export const SHIP_CLASSES: ShipClass[] = [
  PLAYABLE_SHIP_ARCHETYPES.vanguard_brawler,
  PLAYABLE_SHIP_ARCHETYPES.vector_dragoon,
  PLAYABLE_SHIP_ARCHETYPES.sanctuary_support,
  PLAYABLE_SHIP_ARCHETYPES.aegis_hive_carrier,
  PLAYABLE_SHIP_ARCHETYPES.micro_recon,
  PLAYABLE_SHIP_ARCHETYPES.infrared_furtive,
];

export const MISSIONS: Mission[] = [
  {
    id: 'mission_duel',
    title: 'Cruiser Duel',
    description: 'One cruiser against an equal one. Choose your weapons, keep them pointed at the enemy and turn your worn shield side away.',
    difficulty: 'Commander',
    objectives: ['Destroy the enemy cruiser', 'Change sides before a shield gives out', 'Put a torpedo into an open side'],
    enemies: [],
    isDuel: true,
  },
  {
    id: 'mission_singing_storm',
    title: 'Raid: The Singing Storm',
    description: 'A boss that never stands still, inside the eye of a giant storm. Ondrith, a creature of the sky, was forced into a war harness and sings waves of gold and violet. Your four shield sides carry the same two colours: catch each wave with the side that matches.',
    difficulty: 'Admiral',
    objectives: [
      'Turn your gold or violet side to each wave and catch it',
      'Break two opposite sides of the harness to stun Ondrith',
      'Stretch the live wire across Ondrith to shock it',
      'Win a Stormforged part that also works in Haven Reach'
    ],
    enemies: [],
    raid: 'singingStorm',
  },
  {
    id: 'mission_hollow_sun',
    title: 'Raid: The Hollow Sun',
    description: 'A new arena and a boss fight in three phases for a crew of five. Fly the Bulwark (tank), Vesper (healer) or Javelin (damage), the computer flies the rest. Caldrith hides behind four faces, and each one powers an attack.',
    difficulty: 'Admiral',
    objectives: [
      'Break a face to stop its attack, then strike the open side',
      'Turn your four shield sides so that no side takes two big hits',
      'Hide behind a moon when the light breaks out',
      'Win a Sunforged part that also works in Haven Reach'
    ],
    enemies: [],
    raid: 'hollowSun',
  },
  {
    id: 'mission_hunting_zone',
    title: 'Open Zone: Haven Reach',
    description: 'A separate open map to hunt at your own pace. Pick a ship, fly out from the outpost and fight common mobs in their camps. You gain levels, find parts for your ship and finish contracts, and your progress is kept. The other captains out there are flown by the computer.',
    difficulty: 'Cadet',
    objectives: [
      'Fight your way from level 1 to 10 through four areas',
      'Pull a few mobs at a time, fly through the line of a Mender Drone to cut it',
      'Every enemy has a habit: find out where to fly, and it opens up',
      'Fly back to the outpost for quick repairs'
    ],
    enemies: [],
    isHuntingZone: true,
  },
  {
    id: 'mission_glass_moons',
    title: 'Glass Moons',
    description: 'A whole war on one large map. Two computer commanders mine crystal moons, build stations and send fleets against each other. You fly one hero ship on one side: gain levels, improve your abilities and buy equipment at your base. The enemy has a hero as well.',
    difficulty: 'Commander',
    objectives: [
      'Join your fleet, hunt miners and break stations: every loss near you makes you stronger',
      'Fly home to repair and to spend your credits',
      'The war ends when a command station falls, usually after 20 to 30 minutes'
    ],
    enemies: [],
    isWar: true,
  },
  {
    id: 'mission_twin_fangs',
    title: 'Twin Fangs',
    description: 'One hero against two CPU captains. Cinder sends a raider down one flank while its other captain leads the fleet. Nine moons supply the war. Both enemies share one command station.',
    difficulty: 'Commander',
    objectives: [
      'Clear Thistle for your second refinery',
      'Watch the crossings between the outer moons for raids',
      'Destroy the Cinder command station before yours falls'
    ],
    enemies: [],
    isWar: true,
  },
  {
    id: 'mission_shipyard',
    title: 'Shipyard',
    description: 'Look at the ships of Haven Reach up close: every gun, where it sits and how far round it shoots. Try all engines, shields, coils and weaves on them, and take a ship on a test flight.',
    difficulty: 'Cadet',
    objectives: [
      'Each ship has guns of its own, and turning the right one to the enemy is half the fight',
      'Guns break the shield of a side, a torpedo through it knocks out engines, weapons or shields',
      'Every part gives something and costs something'
    ],
    enemies: [],
    isShipyard: true,
  },
  {
    id: 'mission_combat_test',
    title: 'Combat Test',
    description: 'An empty arena for trying out fights. Choose your ship, the enemy and how many of them, and start again as often as you like. Nothing here counts towards your progress.',
    difficulty: 'Cadet',
    objectives: [
      'Choose a ship, an enemy and a number at the top left',
      'Press R to start the fight again'
    ],
    enemies: [],
    isCombatTest: true,
  },
  {
    id: 'mission_boss_raid',
    title: 'Raid: The Omega Leviathan',
    description: 'A crew of three against a dreadnought. It fires at the tank and aims its Obliteration Beam at a different ship each time. The ground burns wherever the beam strikes, so the crew has to keep moving round it. You can change ships during the fight, and if yours is lost you carry on in another.',
    difficulty: 'Admiral',
    objectives: [
      'Vanguard: fly between the Leviathan and the ship its beam is aimed at, then lead the crew out of the burning ground',
      'Dragoon: break a shield generator with a charged Plasma Shot, then follow the open side while the Leviathan turns it away',
      'Sanctuary: repair a burning ship twice to put the fire out, and keep the hulls up'
    ],
    isBossRaidMode: true,
    enemies: [],
  },
  {
    id: 'mission_1v1_duel',
    title: 'Duel: Vanguard and Dragoon',
    description: 'A heavy ship against a fast one. Turn a fresh shield side to each attack and choose your moment to strike.',
    difficulty: 'Admiral',
    objectives: [
      'Wear down one shield side, then hit the hull behind it',
      'Move shield strength to the side that is being hit',
      'Destroy the other ship'
    ],
    enemies: [
      { shipClassId: 'vector_dragoon', count: 1, namePrefix: 'Vector Dragoon Skirmisher' },
    ],
  },
  {
    id: 'mission_1',
    title: 'Neutral Zone Patrol',
    description: 'One enemy Dragoon near an asteroid field. A good first fight.',
    difficulty: 'Cadet',
    objectives: ['Destroy the enemy Dragoon', 'Keep all four shield sides up'],
    enemies: [
      { shipClassId: 'vector_dragoon', count: 1, namePrefix: 'IKS Dragoon' },
    ],
  },
  {
    id: 'mission_2',
    title: 'Starbase Sector Defense',
    description: 'An enemy flagship has arrived at one of your starbases. Protect it.',
    difficulty: 'Commander',
    objectives: ['Destroy the enemy flagship'],
    hasStation: true,
    enemies: [
      { shipClassId: 'vector_dragoon', count: 1, namePrefix: 'Vector Dragoon Leader' },
    ],
  },
  {
    id: 'mission_4',
    title: 'Starbase Siege',
    description: 'Two starbases send waves of small ships at each other. Fly with your waves and bring down the enemy base before yours falls.',
    difficulty: 'Admiral',
    objectives: [
      'Fly along with your waves to the enemy starbase',
      'Let them draw the fire of its guns',
      'Wear down one of its shield sides, then hit the hull behind it'
    ],
    hasStation: true,
    isSiegeMode: true,
    enemies: [],
  },
];
