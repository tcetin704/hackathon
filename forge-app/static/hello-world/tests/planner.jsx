import React from 'react';
import ReactDOM from 'react-dom';
import AdvancedAnalysis from '../src/AdvancedAnalysis';
import '../src/App.css';

const root = document.getElementById('root');
const find = selector => root.querySelector('.rg-lab ' + selector);
function check(value) {
  if (!value) throw new Error('Planning UI assertion failed');
}
function fail(err) {
  document.body.dataset.planner = 'failed';
  const details=document.createElement('pre');
  details.textContent=String(err?.stack || err).slice(0,1000);
  document.body.appendChild(details);
}
window.addEventListener('error', e => fail(e.error || e.message));
async function run() {
  ReactDOM.render(<AdvancedAnalysis/>, root);
  find('[type=submit]').click();
  check(find('tbody').innerText.includes('5,000'));
  check(find('svg') && find('.rg-player'));
  find('tbody tr:last-child button').click();
  check(root.innerText.includes('Digital twin replay · Plan B'));
  find('.rg-line button').click();
  check(find('input[type=range]').value === '0');
  const transfer = new DataTransfer();
  transfer.items.add(new File([JSON.stringify(__SAMPLE_EXPORT__)], 'test.routeguard.json'));
  const upload = find('input[type=file]');
  upload.files = transfer.files;
  upload.dispatchEvent(new Event('change', { bubbles: true }));
  // The SLA checkbox is present even in demo mode. Wait for the file read
  // to finish and for the form to become actionable before submitting.
  for (let i = 0; i < 100 && find('fieldset').disabled; i++) {
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  check(!find('fieldset').disabled);
  check(find('.rg-source').textContent.includes('NetBox export'));
  find('[type=submit]').click();
  check(find('[role=status]').textContent.includes('SLA estimates withheld'));
  find('.rg-actions button:last-child').click();
  check(!find('.rg-player') && find('.rg-source').textContent.includes('Synthetic demo'));
  document.body.dataset.planner = 'passed';
}
run().catch(fail);
