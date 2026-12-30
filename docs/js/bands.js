// The numbers everything else agrees on.

export const NM = [415, 445, 480, 515, 555, 590, 630, 680];
export const BAND_NAMES = ['violet', 'indigo', 'blue', 'teal', 'green', 'yellow', 'orange', 'red'];
export const BAND_COLORS = ['#7a50d8', '#4464dc', '#1f8fd4', '#15a193', '#5fa62f', '#e0a80c', '#e2602b', '#b0232d'];

// Each band has its own ringing pattern, from busy to simple.
export const MODES = [[5, 8], [4, 7], [5, 6], [3, 6], [3, 4], [2, 5], [1, 4], [1, 2]];
export const TILT = 0.8;                 // makes a quarter turn look different
export const STEPS = [0.12, 0.38, 0.68]; // where the three raised steps start

export const FULL_SCALE = 65535;

// Something the person using the page can fix. The message says how.
export class Problem extends Error {}
