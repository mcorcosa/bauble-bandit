/** Native stage registration of the isolated portrait. */
export const CAT_GESTURE_ART = {
  x: 496, y: 162, width: 152, height: 122,
} as const;

export const CAT_GESTURE_CLIPS = {
  'pocket': {
    durations: [65, 75, 150, 70, 180, 95, 520, 90, 90, 105, 85, 65],
    reducedFrame: 6,
  },
  'bulb': {
    durations: [55, 75, 150, 70, 170, 80, 460, 95, 90, 95, 80, 60],
    reducedFrame: 6,
  },
  'doze': {
    durations: [80, 110, 150, 130, 180, 175, 940, 145, 130, 130, 100, 75],
    reducedFrame: 6,
  },
  'pounce-left': {
    durations: [55, 50, 70, 95, 220, 85, 90, 90, 55, 55, 40, 35],
    reducedFrame: 4,
  },
  'pounce': {
    durations: [55, 50, 70, 95, 220, 85, 90, 90, 55, 55, 40, 35],
    reducedFrame: 4,
  },
  'pounce-right': {
    durations: [55, 50, 70, 95, 220, 85, 90, 90, 55, 55, 40, 35],
    reducedFrame: 4,
  },
  'clamp': {
    durations: [20, 42, 60, 45, 170, 65, 340, 70, 70, 65, 55, 40],
    reducedFrame: 6,
  },
  'innocent': {
    durations: [80, 90, 90, 90, 90, 80, 670, 150, 120, 110, 200, 230],
    reducedFrame: 6,
  },
} as const;
