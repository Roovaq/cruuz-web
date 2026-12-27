const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
test('company billing distinguishes reconciliation from recent ledger and displays mismatch without auto-adjustment',()=>{
 const source=fs.readFileSync('components/business/CompanyTravelWorkspace.tsx','utf8');
 assert.match(source,/data\.reconciliation\.balanced===true/);
 assert.match(source,/Discrepancy detected/);
 assert.match(source,/Reconciliation unavailable on this API version/);
 for(const field of ['expected_prepaid','expected_credit_used','expected_prepaid_reserved','expected_credit_reserved','invalid_fare_entries','invalid_settled_bookings'])assert.ok(source.includes('data.reconciliation.'+field));
 assert.match(source,/does not change any balance/);
});

test('statement export fails closed on excluded fare entries, missing validation or unbalanced company subledger',()=>{
 const source=fs.readFileSync('components/business/CompanyTravelWorkspace.tsx','utf8');
 assert.match(source,/statement\?\.excludedInvalidEntries===0&&data\?\.reconciliation\?\.balanced===true/);
 assert.match(source,/if\(!statement\|\|!exportReady\)return/);
 assert.match(source,/disabled=\{!exportReady\}/);
 assert.match(source,/does not certify external bank, payment-provider or general-ledger settlement/);
});
