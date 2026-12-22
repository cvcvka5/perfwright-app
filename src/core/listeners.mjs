// Finds the model of a part that follows the levels on its pins: displays and converters.
import { CONVERTERS } from './converters.mjs';
import { SCREENS } from './screens.mjs';
import { STEP_DRIVERS } from './stepdrivers.mjs';
import { TFTS } from './tft.mjs';

// { kind, Make, supply, ground, held, driven, knobs } or undefined.
// held: pins with a pull-up resistor on the module, driven: pins it can put a level on
export const listenerModel = id =>
  [...SCREENS, ...TFTS, ...STEP_DRIVERS, ...CONVERTERS].find(({ test }) => test.test(id));
