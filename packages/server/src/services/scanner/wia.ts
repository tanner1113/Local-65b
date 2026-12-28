import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AppError } from '../../errors.js';

export interface WiaDevice {
  id: string;
  name: string;
  type: string;
}

const WIA_SCRIPT = `
param(
  [Parameter(Mandatory=$true)][string]$Action,
  [string]$DeviceId = "",
  [string]$Source = "flatbed",
  [string]$ColorMode = "color",
  [int]$Dpi = 200,
  [string]$OutDir = ""
)

$ErrorActionPreference = "Stop"

function Get-DeviceManager {
  return New-Object -ComObject WIA.DeviceManager
}

function Get-DeviceInfo([string]$id) {
  $manager = Get-DeviceManager
  foreach ($info in $manager.DeviceInfos) {
    if ([string]$info.DeviceID -eq $id) { return $info }
  }
  throw "Scanner '$id' was not found"
}

function Get-Prop($props, [int]$id) {
  foreach ($prop in $props) {
    if ($prop.PropertyID -eq $id) { return $prop }
  }
  return $null
}

if ($Action -eq "list") {
  $devices = @()
  $manager = Get-DeviceManager
  foreach ($info in $manager.DeviceInfos) {
    if ($info.Type -ne 1) { continue }
    $name = "WIA Scanner"
    try { $name = [string]$info.Properties.Item("Name").Value } catch {}
    $devices += @{ id = [string]$info.DeviceID; name = $name; type = "wia" }
  }
  $devices | ConvertTo-Json -Compress
  exit 0
}

if ($Action -ne "scan") { throw "Unknown action" }
if (-not $OutDir) { throw "OutDir is required" }
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$info = if ($DeviceId) { Get-DeviceInfo $DeviceId } else {
  $manager = Get-DeviceManager
  $first = $null
  foreach ($candidate in $manager.DeviceInfos) {
    if ($candidate.Type -eq 1) { $first = $candidate; break }
  }
  if (-not $first) { throw "No WIA scanner was found" }
  $first
}

$device = $info.Connect()
$item = $device.Items.Item(1)

$intent = 1
if ($ColorMode -eq "grayscale") { $intent = 2 }
if ($ColorMode -eq "bw") { $intent = 4 }
$intentProp = Get-Prop $item.Properties 6146
if ($intentProp) { $intentProp.Value = $intent }

$xdpi = Get-Prop $item.Properties 6147
$ydpi = Get-Prop $item.Properties 6148
if ($xdpi) { $xdpi.Value = $Dpi }
if ($ydpi) { $ydpi.Value = $Dpi }

$handling = Get-Prop $device.Properties 3088
if ($handling) {
  if ($Source -eq "feeder") { $handling.Value = 1 } else { $handling.Value = 2 }
}

$formatPng = "{B96B3CAF-0728-11D3-9D7B-0000F81EF32E}"
$pages = @()
$page = 1
do {
  try {
    $image = $item.Transfer($formatPng)
  } catch {
    if ($page -eq 1) { throw }
    break
  }
  $file = Join-Path $OutDir ("page-{0:D3}.png" -f $page)
  if (Test-Path $file) { Remove-Item $file -Force }
  $image.SaveFile($file)
  $pages += $file
  $page += 1
  if ($Source -ne "feeder") { break }
} while ($page -le 50)

@{ pages = $pages } | ConvertTo-Json -Compress
`;

export function isMockScanner(): boolean {
  return process.env.GFS_MOCK_SCANNER === '1' || process.platform !== 'win32';
}

export async function listWiaDevices(): Promise<WiaDevice[]> {
  const raw = await runWia({ Action: 'list' });
  if (!raw.trim()) {
    return [];
  }
  const parsed = JSON.parse(raw) as WiaDevice | WiaDevice[];
  return Array.isArray(parsed) ? parsed : [parsed];
}

export async function scanWia(options: {
  deviceId?: string;
  source: 'flatbed' | 'feeder';
  colorMode: 'color' | 'grayscale' | 'bw';
  dpi: number;
  outDir: string;
}): Promise<string[]> {
  const raw = await runWia({
    Action: 'scan',
    DeviceId: options.deviceId ?? '',
    Source: options.source,
    ColorMode: options.colorMode,
    Dpi: String(options.dpi),
    OutDir: options.outDir,
  });
  const parsed = JSON.parse(raw) as { pages?: string | string[] };
  const pages = parsed.pages ? (Array.isArray(parsed.pages) ? parsed.pages : [parsed.pages]) : [];
  return pages.filter((file) => fs.existsSync(file));
}

async function runWia(args: Record<string, string>): Promise<string> {
  const scriptPath = path.join(os.tmpdir(), `gfs-wia-${process.pid}.ps1`);
  fs.writeFileSync(scriptPath, WIA_SCRIPT, 'utf8');
  const psArgs = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath];
  for (const [key, value] of Object.entries(args)) {
    psArgs.push(`-${key}`, value);
  }

  try {
    return await new Promise<string>((resolve, reject) => {
      const child = spawn('powershell.exe', psArgs, { windowsHide: true });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (chunk) => {
        stdout += String(chunk);
      });
      child.stderr.on('data', (chunk) => {
        stderr += String(chunk);
      });
      child.on('error', (error) => {
        reject(new AppError(500, 'SCANNER_ERROR', `Could not start the Windows scanner bridge: ${error.message}`));
      });
      child.on('close', (code) => {
        if (code === 0) {
          resolve(stdout.trim());
          return;
        }
        reject(new AppError(500, 'SCANNER_ERROR', stderr.trim() || 'Windows scanner request failed'));
      });
    });
  } finally {
    fs.rmSync(scriptPath, { force: true });
  }
}
