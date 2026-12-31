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
  crew: [
    { name: 'Captain', color: '#ffbf50', x: -1.55, z: -10.1, yaw: 0.04 },
    { name: 'Tactical', color: '#44dacf', x: 2.1, z: -13.7, yaw: 0 },
    { name: 'Engineer', color: '#fb875b', x: -2.6, z: 12.4, yaw: Math.PI },
    { name: 'Security', color: '#aa9afe', x: 1.6, z: -1.7, yaw: Math.PI / 2 }
  ]
};
