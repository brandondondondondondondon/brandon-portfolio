#!/usr/bin/env node
/**
 * Profile CSV Validator
 * 
 * Validates finance profile CSV files against the schema defined in docs/CSV_PROFILE_SCHEMA.md
 * 
 * Usage:
 *   node tools/validate-profiles.mjs <file1> <file2> ...
 *   node tools/validate-profiles.mjs public/samples/finance/profiles/*.csv
 */

import { readFileSync } from 'fs';
import { resolve } from 'path';
import { parseProfileFiles } from '../apps/simulate/simulations/finance/profile.js';

const SCHEMA_VERSION = '1.0';

// ANSI color codes
const colors = {
  reset: '\x1b[0m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  bold: '\x1b[1m'
};

function log(type, message) {
  const prefix = {
    error: `${colors.red}✗${colors.reset}`,
    success: `${colors.green}✓${colors.reset}`,
    warning: `${colors.yellow}⚠${colors.reset}`,
    info: `${colors.cyan}ℹ${colors.reset}`
  }[type] || '';
  
  console.log(`${prefix} ${message}`);
}

function formatError(error) {
  return error.message.includes(' row ') 
    ? error.message 
    : `${error.message}`;
}

function analyzeFile(filePath) {
  const content = readFileSync(filePath, 'utf8');
  const lines = content.split('\n').filter(line => line.trim());
  
  // Parse CSV manually to show structure
  const rows = [];
  let inQuotes = false;
  let currentRow = [];
  let currentCell = '';
  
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
  
  return {
    path: filePath,
    content,
    lines: lines.length,
    rows: rows.length,
    headers: rows[0] || [],
    dataRows: rows.slice(1) || []
  };
}

function validateStructure(analysis) {
  const errors = [];
  const warnings = [];
  
  // Check row count
  if (analysis.rows < 2) {
    errors.push('File must have a header and at least one data row');
    return { errors, warnings };
  }
  
  // Check header columns
  const required = ['target', 'type', 'default', 'trigger', 'operation', 'formula'];
  const optional = ['start_year', 'annual_cap', 'summary', 'weights', 'kind', 'id', 'after'];
  const allowed = [...required, ...optional];
  
  const headerNormalized = analysis.headers.map(h => 
    h.toLowerCase().replace(/[\s-]+/g, '_')
  );
  
  const missing = required.filter(col => !headerNormalized.includes(col));
  if (missing.length > 0) {
    errors.push(`Missing required columns: ${missing.join(', ')}`);
  }
  
  const unknown = headerNormalized.filter(col => !allowed.includes(col));
  if (unknown.length > 0) {
    warnings.push(`Unknown columns: ${unknown.join(', ')}`);
  }
  
  // Check for duplicates
  const headerSet = new Set(headerNormalized);
  if (headerSet.size !== headerNormalized.length) {
    errors.push('Duplicate column names in header');
  }
  
  // Check column consistency
  const targetIdx = headerNormalized.indexOf('target');
  const typeIdx = headerNormalized.indexOf('type');
  
  if (targetIdx >= 0) {
    const targets = new Map();
    for (let i = 0; i < analysis.dataRows.length; i++) {
      const row = analysis.dataRows[i];
      const target = row[targetIdx]?.trim();
      const type = typeIdx >= 0 ? row[typeIdx]?.trim() : '';
      
      if (target && type && targets.has(target)) {
        if (targets.get(target) !== type) {
          errors.push(`Row ${i + 2}: Target "${target}" has conflicting types (${targets.get(target)} vs ${type})`);
        }
      }
      if (target && type) {
        targets.set(target, type);
      }
    }
  }
  
  return { errors, warnings };
}

function validateWithEngine(filePath) {
  const content = readFileSync(filePath, 'utf8');
  const fileName = filePath.split('/').pop();
  
  try {
    const profiles = parseProfileFiles([{
      name: fileName,
      text: content
    }]);
    return { success: true, profiles };
  } catch (error) {
    return { success: false, error };
  }
}

async function validateFiles(filePaths) {
  if (filePaths.length === 0) {
    console.log('Usage: node tools/validate-profiles.mjs <file1> <file2> ...');
    console.log('Example: node tools/validate-profiles.mjs public/samples/finance/profiles/*.csv');
    process.exit(1);
  }
  
  console.log(`${colors.bold}Profile CSV Validator (Schema v${SCHEMA_VERSION})${colors.reset}\n`);
  
  let totalErrors = 0;
  let totalWarnings = 0;
  let successCount = 0;
  
  for (const filePath of filePaths) {
    const resolvedPath = resolve(filePath);
    console.log(`\nValidating: ${colors.cyan}${filePath}${colors.reset}`);
    console.log('-'.repeat(60));
    
    try {
      // Analyze file structure
      const analysis = analyzeFile(resolvedPath);
      log('info', `File has ${analysis.rows} rows (1 header + ${analysis.dataRows.length} data rows)`);
      
      // Validate structure
      const { errors: structErrors, warnings: structWarnings } = validateStructure(analysis);
      
      if (structErrors.length > 0) {
        for (const error of structErrors) {
          log('error', error);
          totalErrors++;
        }
      }
      
      if (structWarnings.length > 0) {
        for (const warning of structWarnings) {
          log('warning', warning);
          totalWarnings++;
        }
      }
      
      // Validate with parsing engine
      const result = validateWithEngine(resolvedPath);
      
      if (result.success) {
        log('success', 'Parsing successful');
        const profileCount = Object.keys(result.profiles).length;
        log('info', `Contains ${profileCount} profile(s)`);
        successCount++;
      } else {
        log('error', formatError(result.error));
        totalErrors++;
      }
      
    } catch (error) {
      log('error', `${error.message}`);
      totalErrors++;
    }
  }
  
  // Summary
  console.log(`\n${'='.repeat(60)}`);
  console.log(`${colors.bold}Summary${colors.reset}`);
  console.log('-'.repeat(60));
  log('info', `Files validated: ${filePaths.length}`);
  log('info', `Successful: ${successCount}`);
  if (totalErrors > 0) {
    log('error', `Total errors: ${totalErrors}`);
  }
  if (totalWarnings > 0) {
    log('warning', `Total warnings: ${totalWarnings}`);
  }
  
  if (totalErrors === 0 && successCount === filePaths.length) {
    console.log(`\n${colors.green}${colors.bold}✓ All files valid!${colors.reset}`);
    process.exit(0);
  } else {
    console.log(`\n${colors.red}${colors.bold}✗ Validation failed${colors.reset}`);
    process.exit(1);
  }
}

// Get file arguments
const args = process.argv.slice(2);
await validateFiles(args);
