// Build the downloads from a finished `npm run build`: release/ctrlpen-<version>.zip for Windows and
// release/ctrlpen-<version>-linux.tar.gz.
// Needs npm and cargo.
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { zipSync } from 'fflate'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const run = (cmd, args) => execFileSync(cmd, args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 })
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const name = `ctrlpen-${version}`
const out = join(root, 'release', name)

if (!existsSync(join(root, 'dist', 'index.html'))) throw new Error('Run `npm run build` first.')
rmSync(join(root, 'release'), { recursive: true, force: true })
mkdirSync(join(out, 'print-helper'), { recursive: true })

const copy = (from, to = from) => cpSync(join(root, from), join(out, to), { recursive: true, filter: (f) => !f.includes('__pycache__') })
copy('dist')
copy('LICENSE')
copy('crate/fonts/LICENSE-DejaVu.txt', 'LICENSE-DejaVu.txt')
for (const part of ['src', 'windows', 'pyproject.toml', 'uv.lock', 'README.md', 'LICENSE']) copy(`print-helper/${part}`)

const crlf = (s) => s.replace(/\r?\n/g, '\r\n')
writeFileSync(
  join(out, 'Install.cmd'),
  crlf(`@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0print-helper\\windows\\install.ps1"
echo.
pause
`),
)
writeFileSync(
  join(out, 'README.txt'),
  crlf(`CtrlPen ${version}
Turns a pen plotter into a Windows printer.

1. Unzip this whole folder. Don't run anything from inside the ZIP.
2. Double-click Install.cmd and answer the questions. It offers to install uv, a free tool that
   the print helper needs, if you don't have it.

After that, CtrlPen is in the Start menu.

You can delete this folder afterwards. To update, do the same with a newer version.

Guide:   https://github.com/caio-donalisio/ctrlpen/blob/main/docs/getting-started.md
Source:  https://github.com/caio-donalisio/ctrlpen/tree/v${version}

CtrlPen is a modified version of Kurvengefahr by Tibor Djurica Potpara. It comes without any
warranty, under the GNU GPL v2.0 (LICENSE). The print helper is under the MIT license. The other
software it contains is listed in THIRD-PARTY-LICENSES.txt.
`),
)

// Everything built into dist/ keeps its license text.
const notices = new Map()
function notice(title, license, dir, source) {
  const texts = readdirSync(dir)
    .filter((f) => /^(licen[cs]e|copying|notice|unlicense)/i.test(f) && !/\.(js|ts|json|html)$/i.test(f))
    .map((f) => readFileSync(join(dir, f), 'utf8').trim())
  notices.set(title, `${title} (${license})\n\n${texts.join('\n\n') || `The package has no license text of its own. Source: ${source}`}`)
}
for (const dir of run('npm', ['ls', '--omit=dev', '--all', '--parseable']).trim().split('\n').slice(1)) {
  const p = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  if (!p.name.startsWith('@types/') && p.name !== 'csstype') notice(`${p.name} ${p.version}`, p.license, dir, p.repository?.url ?? p.repository)
}
const crates = ['tree', '--manifest-path', 'crate/Cargo.toml', '--target', 'wasm32-unknown-unknown', '-e', 'normal', '--prefix', 'none', '-f', '{p}']
const used = new Set(run('cargo', crates).split('\n').map((l) => l.split(' ').slice(0, 2).join(' ').replace(' v', ' ')))
for (const p of JSON.parse(run('cargo', ['metadata', '--manifest-path', 'crate/Cargo.toml', '--format-version', '1'])).packages)
  if (p.source && used.has(`${p.name} ${p.version}`)) notice(`${p.name} ${p.version}`, p.license, dirname(p.manifest_path), p.repository)
writeFileSync(join(out, 'THIRD-PARTY-LICENSES.txt'), crlf([...notices.values()].join(`\n\n${'-'.repeat(80)}\n\n`) + '\n'))

const missing = [...notices].filter(([, t]) => t.includes('has no license text')).map(([n]) => n)
if (missing.length) console.warn(`No license text found for: ${missing.join(', ')}`)
const files = {}
for (const f of readdirSync(out, { recursive: true, withFileTypes: true }))
  if (f.isFile()) {
    const path = join(f.parentPath, f.name)
    files[relative(join(root, 'release'), path).replaceAll('\\', '/')] = readFileSync(path)
  }
writeFileSync(join(root, 'release', `${name}.zip`), zipSync(files, { level: 9 }))

// Linux: the same files with its own installer.
const linux = join(root, 'release', 'linux', name)
cpSync(out, linux, { recursive: true })
for (const f of ['Install.cmd', 'print-helper/windows']) rmSync(join(linux, f), { recursive: true })
cpSync(join(root, 'print-helper/linux'), join(linux, 'print-helper/linux'), { recursive: true })
writeFileSync(join(linux, 'install.sh'), '#!/bin/sh\nexec bash "$(dirname "$0")/print-helper/linux/install.sh" "$@"\n', { mode: 0o755 })
const readme = readFileSync(join(linux, 'README.txt'), 'utf8').replaceAll('\r\n', '\n')
const steps = /1\. Unzip[^]*?Start menu\.\n/
if (!steps.test(readme)) throw new Error('README.txt has changed: update the Linux steps too.')
writeFileSync(
  join(linux, 'README.txt'),
  readme.replace('Windows printer', 'printer').replace(steps, 'In a terminal, in this folder, run ./install.sh and answer the questions.\nAfter that, CtrlPen is in the applications menu.\n'),
)
run('tar', ['-czf', `release/${name}-linux.tar.gz`, '--owner=0', '--group=0', '-C', 'release/linux', name])
rmSync(join(root, 'release', 'linux'), { recursive: true })
console.log(`release/${name}.zip and -linux.tar.gz, ${notices.size} notices`)
