import { mkdir, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { createWindowsInstaller } from 'electron-winstaller';

const root = resolve(import.meta.dirname, '..');
const appDirectory = join(root, 'release', 'win-unpacked');
const outputDirectory = join(root, 'release', 'installer');

await rm(outputDirectory, { recursive: true, force: true });
await mkdir(outputDirectory, { recursive: true });
await writeFile(
  join(appDirectory, 'LICENSE'),
  'Internal desktop build for TRPG Desk.\n',
  'utf8',
);

await createWindowsInstaller({
  appDirectory,
  outputDirectory,
  authors: 'TRPG Desk',
  owners: 'TRPG Desk',
  description: 'TRPG desktop map and token manager',
  title: 'TRPG 跑团桌面',
  name: 'trpg-desk',
  version: '0.1.0',
  exe: 'TRPG 跑团桌面.exe',
  setupExe: 'TRPG-Desk-Setup.exe',
  noMsi: true,
  setupIcon: join(root, 'src', 'app', 'favicon.ico'),
});

console.log(`Installer created: ${join(outputDirectory, 'TRPG-Desk-Setup.exe')}`);
