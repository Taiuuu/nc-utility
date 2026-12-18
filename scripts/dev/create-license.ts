import { resolve, relative, sep, isAbsolute, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  generateLicenseKey,
  hashLicenseKey,
} from '../../supabase/functions/_shared/license-key.ts';
import { licenseKeyHint } from '../../packages/shared/src/licensing/index.ts';

const REPO_ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const PEPPER_FILE = 'license-key-pepper.hex';

export interface CreateLicenseOptions {
  secretsDir: string;
  plan: string;
  days: number | null;
  maxDevices: number;
  note: string | null;
}

function isWithinDirectory(path: string, directory: string): boolean {
  const pathFromDirectory = relative(directory, path);
  return (
    pathFromDirectory === '' ||
    (!pathFromDirectory.startsWith(`..${sep}`) &&
      pathFromDirectory !== '..' &&
      !isAbsolute(pathFromDirectory))
  );
}

export function parseCreateLicenseArgs(
  args: string[],
  cwd = Deno.cwd(),
  repoRoot = REPO_ROOT,
): CreateLicenseOptions {
  const values = new Map<string, string>();
  const allowed = new Set(['--secrets-dir', '--plan', '--days', '--max-devices', '--note']);

  for (let index = 0; index < args.length; index += 1) {
    const option = args[index];
    if (!option || !allowed.has(option) || values.has(option)) {
      throw new Error('Invalid create-license arguments');
    }
    const value = args[index + 1];
    if (!value || value.startsWith('--')) throw new Error('Invalid create-license arguments');
    values.set(option, value);
    index += 1;
  }

  const secretsArgument = values.get('--secrets-dir');
  if (!secretsArgument) throw new Error('A secrets directory is required');
  const secretsDir = resolve(cwd, secretsArgument);
  const normalizedRepoRoot = resolve(repoRoot);
  if (isWithinDirectory(secretsDir, normalizedRepoRoot)) {
    throw new Error('The secrets directory must be outside the repository');
  }

  const plan = values.get('--plan') ?? 'gaming';
  if (!/^[a-z0-9]+([._-][a-z0-9]+)*$/.test(plan)) {
    throw new Error('Invalid plan code');
  }

  const daysValue = values.get('--days') ?? 'none';
  let days: number | null = null;
  if (daysValue !== 'none') {
    if (!/^[1-9][0-9]*$/.test(daysValue)) throw new Error('Invalid license duration');
    days = Number(daysValue);
    if (!Number.isSafeInteger(days) || days > 2_147_483_647) {
      throw new Error('Invalid license duration');
    }
  }

  const maxDevicesValue = values.get('--max-devices') ?? '1';
  if (!/^(?:[1-9]|10)$/.test(maxDevicesValue)) throw new Error('Invalid device limit');
  const maxDevices = Number(maxDevicesValue);

  const noteValue = values.get('--note');
  if (
    noteValue !== undefined &&
    (noteValue.length > 200 || !/^[A-Za-z0-9][A-Za-z0-9 ._-]*$/.test(noteValue))
  ) {
    throw new Error('Invalid development note');
  }

  return {
    secretsDir,
    plan,
    days,
    maxDevices,
    note: noteValue === undefined ? null : `dev:${noteValue}`,
  };
}

function sqlLiteral(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export function buildCreateLicenseSql(
  options: CreateLicenseOptions,
  keyHash: string,
  keyHint: string,
): string {
  if (!/^[0-9a-f]{64}$/.test(keyHash) || !/^[A-Z0-9]{4}$/.test(keyHint)) {
    throw new Error('Invalid generated license data');
  }
  if (!/^[a-z0-9]+([._-][a-z0-9]+)*$/.test(options.plan)) {
    throw new Error('Invalid plan code');
  }
  if (options.days !== null && (!Number.isSafeInteger(options.days) || options.days < 1)) {
    throw new Error('Invalid license duration');
  }
  if (!Number.isInteger(options.maxDevices) || options.maxDevices < 1 || options.maxDevices > 10) {
    throw new Error('Invalid device limit');
  }
  if (
    options.note !== null &&
    (options.note.length > 204 || !/^dev:[A-Za-z0-9][A-Za-z0-9 ._-]*$/.test(options.note))
  ) {
    throw new Error('Invalid development note');
  }

  const noteSql = options.note === null ? 'NULL' : sqlLiteral(options.note);
  const durationSql = options.days === null ? 'NULL' : String(options.days);
  return `insert into public.licenses (key_hash, key_hint, plan_id, status, duration_days, max_devices, notes) select '${keyHash}', '${keyHint}', p.id, 'active', ${durationSql}, ${options.maxDevices}, ${noteSql} from public.plans p where p.code = '${options.plan}' returning id, key_hint;`;
}

async function loadPepper(secretsDir: string): Promise<Uint8Array> {
  const pepperPath = join(secretsDir, PEPPER_FILE);
  const permission = await Deno.permissions.request({ name: 'read', path: pepperPath });
  if (permission.state !== 'granted')
    throw new Error('Read permission for the pepper file was denied');

  const canonicalPepperPath = await Deno.realPath(pepperPath);
  const canonicalDir = dirname(canonicalPepperPath);
  if (isWithinDirectory(resolve(canonicalDir), REPO_ROOT)) {
    throw new Error('The secrets directory must be outside the repository');
  }
  const pepperHex = (await Deno.readTextFile(canonicalPepperPath)).trim();
  if (!/^(?:[0-9a-fA-F]{2}){32,}$/.test(pepperHex)) {
    throw new Error('The license pepper file is invalid');
  }
  return Uint8Array.from(pepperHex.match(/.{2}/g)?.map((pair) => Number.parseInt(pair, 16)) ?? []);
}

export async function createLicenseSql(
  options: CreateLicenseOptions,
  pepper: Uint8Array,
): Promise<{ key: string; sql: string }> {
  const key = generateLicenseKey();
  const keyHash = await hashLicenseKey(pepper, key);
  const keyHint = licenseKeyHint(key);
  return { key, sql: buildCreateLicenseSql(options, keyHash, keyHint) };
}

if (import.meta.main) {
  try {
    const options = parseCreateLicenseArgs(Deno.args);
    const pepper = await loadPepper(options.secretsDir);
    const { key, sql } = await createLicenseSql(options, pepper);
    console.error(`Key (se muestra una sola vez; guardala ahora): ${key}`);
    console.log(sql);
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'License creation failed');
    Deno.exitCode = 1;
  }
}
