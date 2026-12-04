import { describe, expect, it } from 'vitest';
import { deviceColors, graphColor } from '../src/colors';

describe('device colours', () => {
  it('follows the frontend graph colours, 1-based and cycling over 54', () => {
    expect(graphColor(0)).toBe('var(--graph-color-1, var(--color-1, #4269d0))');
    expect(graphColor(4)).toBe('var(--graph-color-5, var(--color-5, #a463f2))');
    expect(graphColor(55)).toBe('var(--graph-color-56, var(--color-2, #f4bd4a))');
  });

  it('takes the position of the device in the Energy preferences', () => {
    const prefs = {
      device_consumption: [
        { stat_consumption: 'sensor.b_energy' },
        { stat_consumption: 'sensor.x_energy', stat_rate: 'sensor.c_power' },
        { stat_consumption: 'sensor.a_energy' },
      ],
    };
    const colors = deviceColors(
      [
        { energy: 'sensor.a_energy' },
        { energy: 'sensor.b_energy', color: '#123456' },
        { power: 'sensor.c_power' },
        { power: 'sensor.d_power', energy: 'sensor.d_energy' },
      ],
      prefs,
    );
    expect(colors).toEqual([graphColor(2), '#123456', graphColor(1), undefined]);
    expect(deviceColors([{ energy: 'sensor.a_energy' }])).toEqual([undefined]);
  });
});
