import fs from 'node:fs';
import pool = require('./pool');
import { importHospitals, type HospitalImport } from './import-hospitals';
const file = process.argv[2];
if (!file) {
  console.error('usage: npm run import:hospitals -- <reviewed-hospitals.json>');
  process.exit(1);
}
const rows = JSON.parse(fs.readFileSync(file, 'utf8')) as HospitalImport[];
importHospitals(pool, rows)
  .then(() => pool.end())
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
