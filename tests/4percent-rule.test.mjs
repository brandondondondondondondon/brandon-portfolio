/**
 * 4% Rule Simulation Test
 * 
 * Tests the complete 4% safe withdrawal rate simulation combining
 * historical salary data with future projections.
 * 
 * Run: npm test -- tests/4percent-rule.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseProfileFiles, simulateProfiles } from '../apps/simulate/simulations/finance/profile.js';

test('4% rule simulation with historical and projection files', () => {
  // Load both profile files
  const files = [
    { 
      name: 'historical.csv', 
      text: readFileSync('public/samples/finance/profiles/historical.csv', 'utf8') 
    },
    { 
      name: 'projection.csv', 
      text: readFileSync('public/samples/finance/profiles/projection.csv', 'utf8') 
    }
  ];
  
  // Parse profiles
  const profiles = parseProfileFiles(files);
  assert.ok(profiles, 'Failed to parse profiles');
  assert.ok(Object.keys(profiles).length > 0, 'No profiles returned');
  
  // Run 70-year simulation (2002-2072)
  const result = simulateProfiles(profiles, {
    year: 2002,
    month: 1,
    months: 840,  // 70 years * 12 months
    seed: 1,
    set: 'none',  // Use defaults from profile
    chart: 'job,401k,retirement_monthly_withdrawal,primary_checking'
  });
  
  assert.ok(result, 'Simulation failed');
  assert.ok(result.points.length > 0, 'No simulation points generated');
  assert.equal(result.points.length, 840, 'Should have 840 monthly points');
  
  // Check initial state
  assert.ok(result.initial.job > 0, 'Starting job salary should be positive');
  assert.ok(result.initial['401k'] >= 0, '401k should start at zero or positive');
  
  // Check final state
  assert.ok(result.state.job > 0, 'Final job salary should be positive');
  assert.ok(result.state['401k'] > 0, 'Final 401k balance should be positive');
  
  // Verify salary growth
  const startSalary = result.initial.job;
  const endSalary = result.state.job;
  assert.ok(endSalary > startSalary, 'Salary should grow over 70 years');
  const growthFactor = endSalary / startSalary;
  console.log(`Salary growth: $${startSalary.toLocaleString()} → $${endSalary.toLocaleString()} (${growthFactor.toFixed(1)}x)`);
  
  // Find retirement start (when retirement_monthly_withdrawal starts)
  const retirementIdx = result.points.findIndex(p => p.retirement_monthly_withdrawal && p.retirement_monthly_withdrawal > 0);
  assert.ok(retirementIdx >= 0, 'Should have retirement withdrawal');
  
  const retirementPoint = result.points[retirementIdx];
  const retirementYear = 2002 + Math.floor(retirementIdx / 12);
  
  console.log(`\nRetirement begins: ${retirementYear}`);
  console.log(`401k at retirement: $${retirementPoint['401k'].toLocaleString('en-US', {maximumFractionDigits: 2})}`);
  console.log(`Monthly withdrawal: $${retirementPoint.retirement_monthly_withdrawal.toLocaleString('en-US', {maximumFractionDigits: 2})}`);
  
  // Verify 4% rule is applied
  const annualWithdrawal = retirementPoint.retirement_monthly_withdrawal * 12;
  const withdrawalRate = (annualWithdrawal / retirementPoint['401k']) * 100;
  
  console.log(`Annual withdrawal: $${annualWithdrawal.toLocaleString('en-US', {maximumFractionDigits: 2})}`);
  console.log(`Actual withdrawal rate: ${withdrawalRate.toFixed(2)}%`);
  
  // Check if approximately 4%
  assert.ok(Math.abs(withdrawalRate - 4) < 0.1, 
    `Withdrawal rate should be ~4%, got ${withdrawalRate.toFixed(2)}%`);
  
  // Verify totals
  assert.ok(result.totals['401k_contributions'], 'Should have 401k contributions total');
  assert.ok(result.totals['401k_contributions'].added > 0, '401k contributions should be positive');
  
  const contributions = result.totals['401k_contributions'].added;
  const finalBalance = result.state['401k'];
  const gains = finalBalance - contributions;
  
  console.log(`\nLifetime 401k contributions: $${contributions.toLocaleString('en-US', {maximumFractionDigits: 2})}`);
  console.log(`401k growth (gains): $${gains.toLocaleString('en-US', {maximumFractionDigits: 2})}`);
  console.log(`Final 401k balance: $${finalBalance.toLocaleString('en-US', {maximumFractionDigits: 2})}`);
  
  // Gains should be significant due to compound growth over 70 years
  assert.ok(gains > 0, 'Should have positive investment gains');
  assert.ok(gains > contributions, 'Gains should exceed contributions due to compounding');
  
  const gainRatio = gains / contributions;
  console.log(`Gain/contribution ratio: ${gainRatio.toFixed(1)}x`);
});

test('4% rule simulation outputs key milestones', () => {
  const files = [
    { 
      name: 'historical.csv', 
      text: readFileSync('public/samples/finance/profiles/historical.csv', 'utf8') 
    },
    { 
      name: 'projection.csv', 
      text: readFileSync('public/samples/finance/profiles/projection.csv', 'utf8') 
    }
  ];
  
  const profiles = parseProfileFiles(files);
  const result = simulateProfiles(profiles, {
    year: 2002,
    month: 1,
    months: 840,
    seed: 1,
    set: 'none',
    chart: 'job,401k'
  });
  
  // Check key milestones
  const milestones = [
    { label: '10 years (120 months)', month: 120, minBalance: 100000 },
    { label: '20 years (240 months)', month: 240, minBalance: 500000 },
    { label: '30 years (360 months)', month: 360, minBalance: 1000000 },
  ];
  
  console.log('\nKey Milestones:');
  for (const milestone of milestones) {
    if (milestone.month <= result.points.length) {
      const point = result.points[milestone.month - 1];
      const year = 2002 + Math.floor((milestone.month - 1) / 12);
      
      console.log(`${milestone.label} (${year}):`);
      console.log(`  Job: $${point.job.toLocaleString('en-US', {maximumFractionDigits: 2})}`);
      console.log(`  401k: $${point['401k'].toLocaleString('en-US', {maximumFractionDigits: 2})}`);
      
      // Verify reasonable progression
      assert.ok(point['401k'] > 0, `401k should be positive at ${milestone.label}`);
    }
  }
});
