#!/usr/bin/env node
/**
 * Profile Sync & Consistency Check
 * 
 * Keeps CSV files in sync and checks for consistency across the profile ecosystem.
 * Useful for ensuring that:
 * - All profiles follow the same column structure
 * - Properties are consistent across files
 * - No orphaned properties or unused rules
 * - Column ordering is consistent
 * 
 * Usage:
 *   node tools/sync-profiles.mjs check   # Check consistency only
 *   node tools/sync-profiles.mjs fix     # Auto-fix column ordering
 *   node tools/sync-profiles.mjs report  # Generate detailed report
 */

import { readFileSync, writeFileSync, readdirSync } from 'fs';
import { resolve, join } from 'path';

const REQUIRED_COLUMNS = ['target', 'type', 'default', 'trigger', 'operation', 'formula'];
const OPTIONAL_COLUMNS = ['start_year', 'annual_cap', 'summary', 'weights', 'kind', 'id', 'after'];
const COLUMN_ORDER = [...REQUIRED_COLUMNS, ...OPTIONAL_COLUMNS];

// ANSI colors
const c = {
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  bold: '\x1b[1m',
  reset: '\x1b[0m'
};

function log(type, msg) {
  const prefix = {
    error: `${c.red}✗${c.reset}`,
    success: `${c.green}✓${c.reset}`,
    warning: `${c.yellow}⚠${c.reset}`,
    info: `${c.cyan}ℹ${c.reset}`
  }[type] || '';
  console.log(`${prefix} ${msg}`);
}

function parseCSV(content) {
  const rows = [];
  let currentRow = [];
  let currentCell = '';
  let inQuotes = false;
  
  for (const char of content) {
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === ',' && !inQuotes) {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if ((char === '\n' || char === '\r') && !inQuotes) {
      if (currentCell || currentRow.length > 0) {
        currentRow.push(currentCell.trim());
        rows.push(currentRow);
        currentRow = [];
        currentCell = '';
      }
    } else {
      currentCell += char;
    }
  }
  if (currentCell || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    rows.push(currentRow);
  }
  
  return rows.filter(row => row.some(cell => cell));
}

function normalizeHeaders(headers) {
  return headers.map(h => h.toLowerCase().replace(/[\s-]+/g, '_'));
}

function writeCSV(rows) {
  return rows.map(row => 
    row.map(cell => 
      cell.includes(',') || cell.includes('"') || cell.includes('\n') 
        ? `"${cell.replace(/"/g, '""')}"` 
        : cell
    ).join(',')
  ).join('\n') + '\n';
}

function analyzeFile(filePath) {
  const content = readFileSync(filePath, 'utf8');
  const rows = parseCSV(content);
  
  if (rows.length < 2) {
    return { valid: false, error: 'File must have header and data rows' };
  }
  
  const headers = normalizeHeaders(rows[0]);
  const dataRows = rows.slice(1);
  
  return {
    valid: true,
    filePath,
    fileName: filePath.split('/').pop(),
    headers,
    rawHeaders: rows[0],
    dataRows,
    rowCount: dataRows.length,
    columnCount: headers.length,
    properties: new Set(dataRows.map(r => r[0]?.trim()).filter(Boolean))
  };
}

function reportMissingColumns(files) {
  console.log(`\n${c.bold}Missing Columns Analysis${c.reset}`);
  console.log('-'.repeat(60));
  
  const allColumns = new Set();
  for (const file of files) {
    file.headers.forEach(h => allColumns.add(h));
  }
  
  for (const file of files) {
    const missing = [...allColumns].filter(col => !file.headers.includes(col));
    if (missing.length > 0) {
      log('warning', `${file.fileName}: Missing columns: ${missing.join(', ')}`);
    } else {
      log('success', `${file.fileName}: Has all columns`);
    }
  }
}

function reportProperties(files) {
  console.log(`\n${c.bold}Property Analysis${c.reset}`);
  console.log('-'.repeat(60));
  
  const allProps = new Map();
  
  for (const file of files) {
    for (const prop of file.properties) {
      if (!allProps.has(prop)) {
        allProps.set(prop, []);
      }
      allProps.get(prop).push(file.fileName);
    }
  }
  
  // Show properties that appear in multiple files
  let sharedCount = 0;
  for (const [prop, files] of allProps) {
    if (files.length > 1) {
      log('info', `${prop}: appears in ${files.join(', ')}`);
      sharedCount++;
    }
  }
  
  if (sharedCount === 0) {
    log('info', 'No properties shared across files');
  }
  
  console.log(`\nTotal unique properties: ${allProps.size}`);
}

function reportConsistency(files) {
  console.log(`\n${c.bold}Consistency Analysis${c.reset}`);
  console.log('-'.repeat(60));
  
  const propertyTypes = new Map();
  let issues = 0;
  
  for (const file of files) {
    const typeIdx = file.headers.indexOf('type');
    if (typeIdx < 0) continue;
    
    for (const row of file.dataRows) {
      const target = row[0]?.trim();
      const type = row[typeIdx]?.trim();
      
      if (!target || !type) continue;
      
      if (propertyTypes.has(target)) {
        if (propertyTypes.get(target) !== type) {
          log('error', `${target}: Type mismatch - ${propertyTypes.get(target)} vs ${type} in ${file.fileName}`);
          issues++;
        }
      } else {
        propertyTypes.set(target, type);
      }
    }
  }
  
  if (issues === 0) {
    log('success', 'No type conflicts found');
  }
}

function getOptimalColumnOrder(files) {
  const columns = new Set();
  
  for (const file of files) {
    file.headers.forEach(h => columns.add(h));
  }
  
  // Start with standard order
  const ordered = [];
  for (const col of COLUMN_ORDER) {
    if (columns.has(col)) {
      ordered.push(col);
    }
  }
  
  // Add any extras at the end
  for (const col of columns) {
    if (!ordered.includes(col)) {
      ordered.push(col);
    }
  }
  
  return ordered;
}

function fixColumnOrdering(files, optimalOrder) {
  console.log(`\n${c.bold}Fixing Column Order${c.reset}`);
  console.log('-'.repeat(60));
  
  for (const file of files) {
    const orderMap = new Map(optimalOrder.map((col, idx) => [col, idx]));
    
    // Check if reordering is needed
    let needsReordering = false;
    let lastIdx = -1;
    for (const header of file.headers) {
      const idx = orderMap.get(header) ?? 999;
      if (idx < lastIdx) {
        needsReordering = true;
        break;
      }
      lastIdx = idx;
    }
    
    if (!needsReordering) {
      log('success', `${file.fileName}: Column order is correct`);
      continue;
    }
    
    // Reorder columns
    log('info', `${file.fileName}: Reordering columns`);
    
    // Create column index mapping
    const colIndexes = new Map();
    file.headers.forEach((header, idx) => {
      colIndexes.set(header, idx);
    });
    
    // Reorder data rows
    const newRows = [
      optimalOrder.map(col => file.rawHeaders[file.headers.indexOf(col)] || col)
    ];
    
    for (const dataRow of file.dataRows) {
      const newRow = [];
      for (const header of optimalOrder) {
        const oldIdx = file.headers.indexOf(header);
        newRow.push(oldIdx >= 0 ? dataRow[oldIdx] : '');
      }
      newRows.push(newRow);
    }
    
    // Write back
    const csv = writeCSV(newRows);
    writeFileSync(file.filePath, csv);
    log('success', `${file.fileName}: Reordered`);
  }
}

function getProfileFiles() {
  const profileDir = resolve('public/samples/finance/profiles');
  const files = readdirSync(profileDir)
    .filter(f => f.endsWith('.csv'))
    .map(f => join(profileDir, f));
  return files;
}

async function main() {
  const command = process.argv[2] || 'check';
  
  console.log(`${c.bold}Profile Sync & Consistency Tool${c.reset}\n`);
  
  // Get all profile files
  const profileFiles = getProfileFiles();
  if (profileFiles.length === 0) {
    log('error', 'No CSV files found in public/samples/finance/profiles/');
    process.exit(1);
  }
  
  log('info', `Found ${profileFiles.length} profile files`);
  
  // Analyze all files
  const analyzed = [];
  for (const file of profileFiles) {
    const result = analyzeFile(file);
    if (result.valid) {
      analyzed.push(result);
    } else {
      log('error', `${file}: ${result.error}`);
    }
  }
  
  if (analyzed.length === 0) {
    log('error', 'No valid profile files found');
    process.exit(1);
  }
  
  // Get optimal column order
  const optimalOrder = getOptimalColumnOrder(analyzed);
  
  // Run command
  switch (command) {
    case 'check':
      reportMissingColumns(analyzed);
      reportProperties(analyzed);
      reportConsistency(analyzed);
      console.log(`\n${c.green}${c.bold}✓ Check complete${c.reset}`);
      break;
      
    case 'fix':
      fixColumnOrdering(analyzed, optimalOrder);
      console.log(`\n${c.green}${c.bold}✓ Reordering complete${c.reset}`);
      break;
      
    case 'report':
      reportMissingColumns(analyzed);
      reportProperties(analyzed);
      reportConsistency(analyzed);
      console.log(`\n${c.bold}Column Order${c.reset}`);
      console.log('-'.repeat(60));
      console.log(optimalOrder.join(', '));
      break;
      
    default:
      console.log('Unknown command:', command);
      console.log('Use: check, fix, or report');
      process.exit(1);
  }
}

await main();
