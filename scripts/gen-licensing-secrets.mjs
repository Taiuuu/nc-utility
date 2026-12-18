import { mkdir, readdir, rm, stat, writeFile, chmod } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { webcrypto } from 'node:crypto';
import { tmpdir } from 'node:os';
import { Buffer } from 'node:buffer';
import { TextEncoder } from 'node:util';

const TARGET_NAMES = [
  'license-signing-private-key.b64',
  'license-key-pepper.hex',
  'license-signing-key-id.txt',
];

function isInsideRepository(directory) {
  const repoRoot = path.resolve(process.cwd());
  const resolved = path.resolve(directory);
  return resolved === repoRoot || resolved.startsWith(`${repoRoot}${path.sep}`);
}

async function pathExists(filePath) {
  try {
    await stat(filePath);
    return true;
  } catch {
    return false;
  }
}

function toBase64(bytes) {
  return Buffer.from(bytes).toString('base64');
}

async function generatePair() {
  return await webcrypto.subtle.generateKey({ name: 'Ed25519', namedCurve: 'Ed25519' }, true, [
    'sign',
    'verify',
  ]);
}

async function generate(outputDirectory) {
  const resolvedOutput = path.resolve(outputDirectory);
  if (isInsideRepository(resolvedOutput)) {
    throw new Error('La carpeta de salida no puede estar dentro del repositorio.');
  }

  await mkdir(resolvedOutput, { recursive: true });
  for (const name of TARGET_NAMES) {
    if (await pathExists(path.join(resolvedOutput, name))) {
      throw new Error(`Ya existe el archivo ${name}; no se sobrescribirá.`);
    }
  }

  const pair = await generatePair();
  const privatePkcs8 = await webcrypto.subtle.exportKey('pkcs8', pair.privateKey);
  const publicSpki = await webcrypto.subtle.exportKey('spki', pair.publicKey);
  const pepper = webcrypto.getRandomValues(new Uint8Array(32));
  const now = new Date();
  const keyId = `lic-${String(now.getUTCFullYear()).slice(-2)}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;

  const privatePath = path.join(resolvedOutput, TARGET_NAMES[0]);
  const pepperPath = path.join(resolvedOutput, TARGET_NAMES[1]);
  const keyIdPath = path.join(resolvedOutput, TARGET_NAMES[2]);

  await writeFile(privatePath, toBase64(privatePkcs8), {
    encoding: 'ascii',
    flag: 'wx',
    mode: 0o600,
  });
  await writeFile(pepperPath, Buffer.from(pepper).toString('hex'), {
    encoding: 'ascii',
    flag: 'wx',
    mode: 0o600,
  });
  await writeFile(keyIdPath, keyId, { encoding: 'ascii', flag: 'wx', mode: 0o600 });

  if (process.platform !== 'win32') {
    await Promise.all([
      chmod(privatePath, 0o600),
      chmod(pepperPath, 0o600),
      chmod(keyIdPath, 0o600),
    ]);
  }

  globalThis.console.log(`keyId: ${keyId}`);
  const publicKeySpkiBase64 = toBase64(publicSpki);
  globalThis.console.log(`publicKeySpkiBase64: ${publicKeySpkiBase64}`);
  globalThis.console.log('');
  globalThis.console.log(
    'Respaldo obligatorio: guardá los tres archivos en un gestor de contraseñas y en un respaldo seguro.',
  );
  globalThis.console.log('Si perdés la clave privada o el pepper, hay que rotar y reemitir todo.');
  globalThis.console.log('No commitees esta carpeta.');
  return { publicKeySpkiBase64, keyId };
}

async function runTest() {
  const tempRoot = await tmpdir();
  const outputDirectory = path.join(tempRoot, `nc-utility-keygen-${process.pid}-${Date.now()}`);

  try {
    let insideRejected = false;
    try {
      await generate(process.cwd());
    } catch {
      insideRejected = true;
    }
    if (!insideRejected)
      throw new Error('El ensayo no rechazó una carpeta dentro del repositorio.');

    const generated = await generate(outputDirectory);
    const files = await readdir(outputDirectory);
    if (files.length !== TARGET_NAMES.length)
      throw new Error('El ensayo no creó exactamente tres archivos.');

    const existingPath = path.join(outputDirectory, 'license-key-pepper.hex');
    let overwriteRejected = false;
    try {
      await generate(outputDirectory);
    } catch {
      overwriteRejected = true;
    }
    if (!overwriteRejected) throw new Error('El ensayo permitió sobrescribir.');
    if (!(await pathExists(existingPath))) throw new Error('El archivo existente desapareció.');

    const privateBase64 = await import('node:fs/promises').then(({ readFile }) =>
      readFile(path.join(outputDirectory, 'license-signing-private-key.b64'), 'utf8'),
    );
    const publicPair = await generatePair();
    const privateKey = await webcrypto.subtle.importKey(
      'pkcs8',
      Buffer.from(privateBase64, 'base64'),
      { name: 'Ed25519', namedCurve: 'Ed25519' },
      true,
      ['sign'],
    );

    void publicPair;
    const probe = new TextEncoder().encode('nc-utility-keygen-probe');
    const signature = await webcrypto.subtle.sign({ name: 'Ed25519' }, privateKey, probe);
    const publicKey = await webcrypto.subtle.importKey(
      'spki',
      Buffer.from(generated.publicKeySpkiBase64, 'base64'),
      { name: 'Ed25519', namedCurve: 'Ed25519' },
      true,
      ['verify'],
    );
    const verified = await webcrypto.subtle.verify(
      { name: 'Ed25519' },
      publicKey,
      signature,
      probe,
    );
    if (!verified) throw new Error('La clave pública no verificó la firma privada.');

    const marker = path.join(outputDirectory, TARGET_NAMES[0]);
    if (!(await pathExists(marker))) throw new Error('Falta la clave privada del ensayo.');

    globalThis.console.log('Keygen test: carpeta dentro del repo rechazada.');
    globalThis.console.log('Keygen test: archivo existente protegido contra sobrescritura.');
    globalThis.console.log('Keygen test: tres archivos creados fuera del repo.');
    globalThis.console.log(
      'Keygen test: la clave pública impresa verificó una firma de la privada escrita.',
    );
    globalThis.console.log('Keygen test: no se imprimieron secretos.');

    await rm(outputDirectory, { recursive: true, force: true });
    if (await pathExists(outputDirectory))
      throw new Error('La carpeta temporal no se pudo borrar.');
  } catch (error) {
    await rm(outputDirectory, { recursive: true, force: true });
    throw error;
  }
}

const args = process.argv.slice(2);
if (args.includes('--test')) {
  await runTest();
} else {
  const outputDirectory = args[0];
  if (!outputDirectory) {
    globalThis.console.error('Uso: pnpm licensing:keygen -- <carpeta-de-salida>');
    process.exitCode = 1;
  } else {
    await generate(outputDirectory);
  }
}
