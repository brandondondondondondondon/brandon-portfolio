/**
 * Profile Validation Tests
 * 
 * Integrates CSV profile validation into the test suite.
 * Ensures all profile files remain consistent and valid.
 * 
 * Run: npm test -- profile-validation.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { parseProfileFiles } from '../apps/simulate/simulations/finance/profile.js';

const profileDir = resolve('public/samples/finance/profiles');

function getProfileFiles() {
  return readdirSync(profileDir)
    .filter(f => f.endsWith('.csv'))
    .map(f => join(profileDir, f));
}

test('profile files exist', () => {
  const files = getProfileFiles();
  assert.ok(files.length > 0, 'No profile CSV files found');
  console.log(`Found ${files.length} profile files`);
});

test('profile files have required columns', () => {
  const required = ['target', 'type', 'default', 'trigger', 'operation', 'formula'];
  const files = getProfileFiles();
  
  for (const file of files) {
    const content = readFileSync(file, 'utf8');
    const lines = content.split('\n');
    const header = lines[0];
    
    const normalizedHeader = header.toLowerCase().replace(/[\s-]+/g, '_');
    for (const col of required) {
      assert.ok(normalizedHeader.includes(col), 
        `${file}: Missing required column '${col}'`);
    }
  }
});

test('profile files parse without errors', () => {
  const files = getProfileFiles();
  
  for (const file of files) {
    const fileName = file.split('/').pop();
    const content = readFileSync(file, 'utf8');
    
    try {
      parseProfileFiles([{ name: fileName, text: content }]);
    } catch (error) {
      assert.fail(`${fileName}: ${error.message}`);
    }
  }
});

test('combined profile files parse without errors', () => {
  // Test the main historical + projection combination
  const files = [
    'public/samples/finance/profiles/historical.csv',
    'public/samples/finance/profiles/projection.csv'
  ];
  
  const profileData = files.map(file => ({
    name: file.split('/').pop(),
    text: readFileSync(file, 'utf8')
  }));
  
  try {
    const result = parseProfileFiles(profileData);
    assert.ok(result, 'Failed to parse combined profiles');
    assert.ok(Object.keys(result).length > 0, 'No profiles returned');
  } catch (error) {
    assert.fail(`Combined profiles: ${error.message}`);
  }
});

test('profile properties have consistent types', () => {
  const files = getProfileFiles();
  const properties = new Map(); // property -> type
  
  for (const file of files) {
    const content = readFileSync(file, 'utf8');
    const lines = content.split('\n').filter(l => l.trim());
    
    if (lines.length < 2) continue;
    
    const headers = lines[0].split(',').map(h => h.trim().toLowerCase().replace(/[\s-]+/g, '_'));
    const targetIdx = headers.indexOf('target');
    const typeIdx = headers.indexOf('type');
    
    if (targetIdx < 0 || typeIdx < 0) continue;
    
    for (let i = 1; i < lines.length; i++) {
      const values = lines[i].split(',').map(v => v.trim());
      const target = values[targetIdx];
      const type = values[typeIdx];
      
      if (!target || !type) continue;
      
      if (properties.has(target)) {
        assert.equal(properties.get(target), type,
          `Property '${target}' has conflicting types: ${properties.get(target)} vs ${type}`);
      } else {
        properties.set(target, type);
      }
    }
  }
  
  console.log(`Validated ${properties.size} unique properties for type consistency`);
});

test('profile properties have defaults', () => {
  const files = getProfileFiles();
  const properties = new Map(); // property -> has default
  
  for (const file of files) {
    const content = readFileSync(file, 'utf8');
    const lines = content.split('\n').filter(l => l.trim());
    
    if (lines.length < 2) continue;
    
    const headers = lines[0].split(',').map(h => h.trim().toLowerCase().replace(/[\s-]+/g, '_'));
    const targetIdx = headers.indexOf('target');
    const defaultIdx = headers.indexOf('default');
    
    if (targetIdx < 0 || defaultIdx < 0) continue;
    
    for (let i = 1; i < lines.length; i++) {
      const values = lines[i].split(',').map(v => v.trim());
      const target = values[targetIdx];
      const hasDefault = defaultIdx < values.length && values[defaultIdx];
      
      if (!target) continue;
      
      if (!properties.has(target)) {
        properties.set(target, hasDefault);
      }
    }
  }
  
  for (const [prop, hasDefault] of properties) {
    assert.ok(hasDefault, `Property '${prop}' has no default value`);
  }
  
  console.log(`All ${properties.size} properties have defaults`);
});

test('column counts are consistent within files', () => {
  const files = getProfileFiles();
  
  for (const file of files) {
    const content = readFileSync(file, 'utf8');
    const lines = content.split('\n').filter(l => l.trim());
    
    if (lines.length < 2) continue;
    
    const headerCols = lines[0].split(',').length;
    
    for (let i = 1; i < lines.length; i++) {
      const dataCols = lines[i].split(',').length;
      assert.equal(dataCols, headerCols,
        `${file} row ${i + 1}: Expected ${headerCols} columns, got ${dataCols}`);
    }
  }
});

test('no duplicate rule IDs within profile', () => {
  const files = getProfileFiles();
  
  for (const file of files) {
    const content = readFileSync(file, 'utf8');
    const lines = content.split('\n').filter(l => l.trim());
    
    if (lines.length < 2) continue;
    
    const headers = lines[0].split(',').map(h => h.trim().toLowerCase().replace(/[\s-]+/g, '_'));
    const idIdx = headers.indexOf('id');
    
    if (idIdx < 0) continue;
    
    const ids = new Set();
    for (let i = 1; i < lines.length; i++) {
      const values = lines[i].split(',').map(v => v.trim());
      const id = values[idIdx];
      
      if (!id) continue; // ID is optional, auto-generated if not provided
      
      assert.ok(!ids.has(id), `${file} row ${i + 1}: Duplicate rule ID '${id}'`);
      ids.add(id);
    }
  }
});
