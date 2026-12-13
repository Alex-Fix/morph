import { CronError } from '../../time/domain/cron';

export type Frequency = 'minutes' | 'hourly' | 'daily' | 'weekly' | 'monthly';
export interface CronSpec {
  frequency: Frequency;
  every: number;
  minute: number;
  hour: number;
  days: number[]; // 0 = Sunday
  dayOfMonth: number;
}

function int(v: number, min: number, max: number, label: string): number {
  if (!Number.isInteger(v) || v < min || v > max) throw new CronError(`${label} must be a whole number from ${min} to ${max}.`);
  return v;
}

export function buildCron(s: CronSpec): string {
  switch (s.frequency) {
    case 'minutes': {
      const n = int(s.every, 1, 59, 'The interval');
      return n === 1 ? '* * * * *' : `*/${n} * * * *`;
    }
    case 'hourly':
      return `${int(s.minute, 0, 59, 'The minute')} * * * *`;
    case 'daily':
      return `${int(s.minute, 0, 59, 'The minute')} ${int(s.hour, 0, 23, 'The hour')} * * *`;
    case 'weekly': {
      const days = [...new Set(s.days.map((d) => int(d, 0, 6, 'A weekday')))].sort((a, b) => a - b);
      if (days.length === 0) throw new CronError('Pick at least one weekday.');
      return `${int(s.minute, 0, 59, 'The minute')} ${int(s.hour, 0, 23, 'The hour')} * * ${days.length === 7 ? '*' : days.join(',')}`;
    }
    case 'monthly':
      return `${int(s.minute, 0, 59, 'The minute')} ${int(s.hour, 0, 23, 'The hour')} ${int(s.dayOfMonth, 1, 31, 'The day of the month')} * *`;
    default:
      throw new CronError('Unknown frequency.');
  }
}
