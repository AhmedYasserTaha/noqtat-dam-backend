import type { Response } from 'express';
const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const URGENCIES = ['critical', 'within_24h', 'scheduled'];
const MAX_BAGS = 20;
const REPORT_REASONS = ['spam', 'fake', 'abusive', 'sensitive_info', 'other'];
const MAX_NOTIFY_RECIPIENTS = 1000;
const SMS_PER_PHONE_PER_HOUR = 3;

const iso = (d: Date | string | number | null | undefined) => (d ? new Date(d).toISOString() : null);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
const bad = (res: Response, msg: string) => res.status(400).json({ error: msg });


export { BLOOD_TYPES, URGENCIES, MAX_BAGS, REPORT_REASONS, MAX_NOTIFY_RECIPIENTS, SMS_PER_PHONE_PER_HOUR, iso, isStr, bad };
