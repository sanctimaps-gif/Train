import { describe, it, expect } from 'vitest';
import { TimeOfDay } from '../src/world/TimeOfDay.js';

describe('TimeOfDay', () => {
  it('le soleil est au sud à midi et plus haut en été qu\'en hiver', () => {
    const t = new TimeOfDay({ latitude: 46, dayOfYear: 172, hour: 12 });
    const summer = t.sunDirection();
    expect(summer[2]).toBeGreaterThan(0); // sud = +Z
    t.dayOfYear = 355;
    const winter = t.sunDirection();
    expect(summer[1]).toBeGreaterThan(winter[1]);
    expect(Math.asin(summer[1]) * 180 / Math.PI).toBeCloseTo(90 - 46 + 23.44, 0);
  });
  it('lever à l\'est, coucher à l\'ouest, nuit sous l\'horizon', () => {
    const t = new TimeOfDay({ latitude: 46, dayOfYear: 80, hour: 6.5 });
    expect(t.sunDirection()[0]).toBeGreaterThan(0.5);
    t.hour = 17.5; expect(t.sunDirection()[0]).toBeLessThan(-0.5);
    t.hour = 0; expect(t.sunDirection()[1]).toBeLessThan(0);
  });
  it('jours plus longs en été', () => {
    const t = new TimeOfDay({ latitude: 46, dayOfYear: 172 });
    const s = t.dayLength(); t.dayOfYear = 355;
    expect(s).toBeGreaterThan(15); expect(t.dayLength()).toBeLessThan(9);
  });
});
