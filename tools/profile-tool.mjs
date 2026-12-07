#!/usr/bin/env node
/**
 * Profile CSV Tool - Combined validation, sync, and reporting
 * 
 * Unified tool for managing finance profile CSV files with commands:
 *   validate  - Check CSV structure and validation rules
 *   sync      - Cross-file consistency checking
 *   fix       - Auto-fix column ordering
 *   report    - Generate detailed report
 * 
 * Usage:
 *   node tools/profile-tool.mjs validate [files...]
 *   node tools/profile-tool.mjs sync|fix|report
 *   
 * npm scripts:
 *   npm run profile:validate
 *   npm run profile:sync
 *   npm run profile:fix
 *   npm run profile:report
 */

import { readFileSync, writeFileSync, readdirSync } from 'fs';
import { resolve, join } from 'path';
import { parseProfileFiles } from '../apps/simulate/simulations/finance/profile.js';

const SCHEMA_VERSION = '1.0';
const REQUIRED_COLS = ['target', 'type', 'default', 'trigger', 'operation', 'formula'];
const OPTIONAL_COLS = ['start_year', 'annual_cap', 'summary', 'weights', 'kind', 'id', 'after'];
const COLUMN_ORDER = [...REQUIRED_COLS, ...OPTIONAL_COLS];

const c = { red: '\x1b[31m', green: '\x1b[32m', yellow: '\x1b[33m', cyan: '\x1b[36m', bold: '\x1b[1m', reset: '\x1b[0m' };
const log = (type, msg) => console.log(`${{ error: `${c.red}✗${c.reset}`, success: `${c.green}✓${c.reset}`, warning: `${c.yellow}⚠${c.reset}`, info: `${c.cyan}ℹ${c.reset}` }[type] || ''} ${msg}`);

// CSV parsing with quote handling
function parseCSV(content) {
  const rows = [];
  let inQuotes = false, currentRow = [], currentCell = '';
  for (const char of content) {
    if (char === '"') inQuotes = !inQuotes;
    else if (char === ',' && !inQuotes) { currentRow.push(currentCell.trim()); currentCell = ''; }
    else if ((char === '\n' || char === '\r') && !inQuotes) {
      if (currentCell || currentRow.length > 0) { currentRow.push(currentCell.trim()); rows.push(currentRow); currentRow = []; currentCell = ''; }
    } else currentCell += char;
  }
  if (currentCell || currentRow.length > 0) rows.push([...currentRow, currentCell.trim()].filter(c => c || currentRow.length > 0));
  return rows.filter(row => row.some(cell => cell));
}

function normalizeHeaders(headers) {
  return headers.map(h => h.toLowerCase().replace(/[\s-]+/g, '_'));
}

function writeCSV(rows) {
  return rows.map(row => row.map(cell => 
    cell.includes(',') || cell.includes('"') || cell.includes('\n') 
      ? `"${cell.replace(/"/g, '""')}"` 
      : cell
  ).join(',')).join('\n') + '\n';
}

function analyzeFile(filePath) {
  const content = readFileSync(filePath, 'utf8');
  const rows = parseCSV(content);
  if (rows.length < 2) return { valid: false, error: 'File must have header and data rows' };
  const headers = normalizeHeaders(rows[0]);
  return {
    valid: true,
    filePath,
    fileName: filePath.split('/').pop(),
    headers,
    rawHeaders: rows[0],
    dataRows: rows.slice(1),
    rowCount: rows.length - 1,
    properties: new Set(rows.slice(1).map(r => r[0]?.trim()).filter(Boolean))
  };
}

function validateStructure(analysis) {
  const errors = [], warnings = [];
  if (analysis.rowCount < 1) errors.push('File must have data rows');
  
  const missing = REQUIRED_COLS.filter(col => !analysis.headers.includes(col));
  if (missing.length > 0) errors.push(`Missing required columns: ${missing.join(', ')}`);
  
  const unknown = analysis.headers.filter(col => !COLUMN_ORDER.includes(col));
  if (unknown.length > 0) warnings.push(`Unknown columns: ${unknown.join(', ')}`);
  
  const headerSet = new Set(analysis.headers);
  if (headerSet.size !== analysis.headers.length) errors.push('Duplicate column names');
  
  // Check type consistency
  const targetIdx = analysis.headers.indexOf('target');
  const typeIdx = analysis.headers.indexOf('type');
  const targets = new Map();
  
  for (let i = 0; i < analysis.dataRows.length; i++) {
    const row = analysis.dataRows[i];
    const target = row[targetIdx]?.trim();
    const type = typeIdx >= 0 ? row[typeIdx]?.trim() : '';
    if (target && type && targets.has(target) && targets.get(target) !== type) {
      errors.push(`Row ${i + 2}: Target "${target}" has conflicting types`);
    }
    if (target && type) targets.set(target, type);
  }
  
  return { errors, warnings };
}

function validateWithEngine(filePath) {
  const content = readFileSync(filePath, 'utf8');
  const fileName = filePath.split('/').pop();
  try {
    parseProfileFiles([{ name: fileName, text: content }]);
    return { success: true };
  } catch (error) {
    return { success: false, error };
  }
}

function getProfileFiles() {
  const profileDir = resolve('public/samples/finance/profiles');
  return readdirSync(profileDir).filter(f => f.endsWith('.csv')).map(f => join(profileDir, f));
}

// Command: validate
async function cmdValidate(files) {
  if (files.length === 0) files = getProfileFiles();
  
  console.log(`${c.bold}Profile CSV Validator (Schema v${SCHEMA_VERSION})${c.reset}\n`);
  
  let totalErrors = 0, totalWarnings = 0, successCount = 0;
  
  for (const filePath of files) {
    console.log(`\nValidating: ${c.cyan}${filePath}${c.reset}`);
    console.log('-'.repeat(60));
    
    try {
      const analysis = analyzeFile(resolve(filePath));
      log('info', `File has ${analysis.rowCount} rows`);
      
      const { errors, warnings } = validateStructure(analysis);
      errors.forEach(e => { log('error', e); totalErrors++; });
      warnings.forEach(w => { log('warning', w); totalWarnings++; });
      
      const result = validateWithEngine(resolve(filePath));
      if (result.success) {
        log('success', 'Parsing successful');
        successCount++;
      } else {
        log('error', result.error.message);
        totalErrors++;
      }
    } catch (error) {
      log('error', error.message);
      totalErrors++;
    }
  }
  
  console.log(`\n${'='.repeat(60)}\n${c.bold}Summary${c.reset}\n${'-'.repeat(60)}`);
  log('info', `Files: ${files.length}, Successful: ${successCount}`);
  if (totalErrors > 0) log('error', `Errors: ${totalErrors}`);
  if (totalWarnings > 0) log('warning', `Warnings: ${totalWarnings}`);
  
  if (totalErrors === 0 && successCount === files.length) {
    console.log(`\n${c.green}${c.bold}✓ All files valid!${c.reset}`);
  } else {
    console.log(`\n${c.red}${c.bold}✗ Validation failed${c.reset}`);
    process.exit(1);
  }
}

// Command: sync/check
async function cmdSync() {
  const files = getProfileFiles();
  if (files.length === 0) { log('error', 'No CSV files found'); process.exit(1); }
  
  console.log(`${c.bold}Profile Sync & Consistency${c.reset}\n`);
  log('info', `Found ${files.length} files\n`);
  
  const analyzed = files.map(f => analyzeFile(f)).filter(a => a.valid);
  if (analyzed.length === 0) { log('error', 'No valid files'); process.exit(1); }
  
  // Missing columns
  console.log(`${c.bold}Missing Columns${c.reset}\n${'-'.repeat(60)}`);
  const allColumns = new Set();
  analyzed.forEach(f => f.headers.forEach(h => allColumns.add(h)));
  
  for (const file of analyzed) {
    const missing = [...allColumns].filter(col => !file.headers.includes(col));
    missing.length > 0 ? log('warning', `${file.fileName}: ${missing.join(', ')}`) : log('success', `${file.fileName}: OK`);
  }
  
  // Type consistency
  console.log(`\n${c.bold}Type Consistency${c.reset}\n${'-'.repeat(60)}`);
  const propertyTypes = new Map();
  let issues = 0;
  
  for (const file of analyzed) {
    const typeIdx = file.headers.indexOf('type');
    if (typeIdx < 0) continue;
    
    for (const row of file.dataRows) {
      const target = row[0]?.trim();
      const type = row[typeIdx]?.trim();
      if (!target || !type) continue;
      
      if (propertyTypes.has(target) && propertyTypes.get(target) !== type) {
        log('error', `${target}: ${propertyTypes.get(target)} vs ${type}`);
        issues++;
      } else {
        propertyTypes.set(target, type);
      }
    }
  }
  
  if (issues === 0) log('success', 'No conflicts');
  
  console.log(`\n${c.green}${c.bold}✓ Check complete${c.reset}`);
}

// Command: fix
async function cmdFix() {
  const files = getProfileFiles();
  const analyzed = files.map(f => analyzeFile(f)).filter(a => a.valid);
  
  console.log(`${c.bold}Fixing Column Order${c.reset}\n`);
  
  // Get optimal order
  const allCols = new Set();
  analyzed.forEach(f => f.headers.forEach(h => allCols.add(h)));
  const optimalOrder = [...COLUMN_ORDER.filter(c => allCols.has(c)), ...[...allCols].filter(c => !COLUMN_ORDER.includes(c))];
  
  for (const file of analyzed) {
    const orderMap = new Map(optimalOrder.map((col, idx) => [col, idx]));
    
    // Check if reordering needed
    let needsReordering = false;
    let lastIdx = -1;
    for (const header of file.headers) {
      const idx = orderMap.get(header) ?? 999;
      if (idx < lastIdx) { needsReordering = true; break; }
      lastIdx = idx;
    }
    
    if (!needsReordering) {
      log('success', `${file.fileName}: OK`);
      continue;
    }
    
    log('info', `${file.fileName}: Reordering`);
    
    const newRows = [optimalOrder.map(col => file.rawHeaders[file.headers.indexOf(col)] || col)];
    for (const dataRow of file.dataRows) {
      const newRow = [];
      for (const header of optimalOrder) {
        const oldIdx = file.headers.indexOf(header);
        newRow.push(oldIdx >= 0 ? dataRow[oldIdx] : '');
      }
      newRows.push(newRow);
    }
    
    writeFileSync(file.filePath, writeCSV(newRows));
    log('success', `${file.fileName}: Fixed`);
  }
  
  console.log(`\n${c.green}${c.bold}✓ Done${c.reset}`);
}

// Command: report
async function cmdReport() {
  const files = getProfileFiles();
  const analyzed = files.map(f => analyzeFile(f)).filter(a => a.valid);
  
  console.log(`${c.bold}Report${c.reset}\n`);
  
  // Properties
  const allProps = new Map();
  for (const file of analyzed) {
    for (const prop of file.properties) {
      if (!allProps.has(prop)) allProps.set(prop, []);
      allProps.get(prop).push(file.fileName);
    }
  }
  
  console.log(`${c.bold}Shared Properties${c.reset}\n${'-'.repeat(60)}`);
  let shared = 0;
  for (const [prop, files] of allProps) {
    if (files.length > 1) { log('info', `${prop}: ${files.join(', ')}`); shared++; }
  }
  if (shared === 0) log('info', 'None');
  console.log(`\nTotal unique properties: ${allProps.size}`);
  
  // Column order
  const allColumns = new Set();
  analyzed.forEach(f => f.headers.forEach(h => allColumns.add(h)));
  console.log(`\n${c.bold}Optimal Column Order${c.reset}\n${'-'.repeat(60)}`);
  const optimalOrder = [...COLUMN_ORDER.filter(c => allColumns.has(c)), ...[...allColumns].filter(c => !COLUMN_ORDER.includes(c))];
  console.log(optimalOrder.join(', '));
}

// Main
async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  
  if (!cmd) {
    console.log('Usage: node tools/profile-tool.mjs <command> [files...]');
    console.log('\nCommands:');
    console.log('  validate [files...]  - Validate files (default: all)');
    console.log('  sync                 - Check consistency');
    console.log('  fix                  - Fix column ordering');
    console.log('  report               - Generate report');
    process.exit(1);
  }
  
  try {
    switch (cmd) {
      case 'validate': await cmdValidate(args); break;
      case 'sync': await cmdSync(); break;
      case 'fix': await cmdFix(); break;
      case 'report': await cmdReport(); break;
      default: console.log(`Unknown command: ${cmd}`); process.exit(1);
    }
  } catch (error) {
    log('error', error.message);
    process.exit(1);
  }
}

await main();
