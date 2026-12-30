import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const pageSource = readFileSync(resolve(process.cwd(), 'src/app/ann/page.tsx'), 'utf8');
const clusterPageSource = readFileSync(resolve(process.cwd(), 'src/app/cluster/page.tsx'), 'utf8');
const logPanelSource = readFileSync(resolve(process.cwd(), 'src/components/LogPanel.tsx'), 'utf8');
const mobileLayoutSource = readFileSync(resolve(process.cwd(), 'src/components/MobileLayoutWrapper.tsx'), 'utf8');
const appFooterSource = readFileSync(resolve(process.cwd(), 'src/components/AppFooter.tsx'), 'utf8');
const annControlsSource = readFileSync(resolve(process.cwd(), 'src/components/ANNControlsPanel.tsx'), 'utf8');

test('ANN workspace provides five fixed-height tab pages in the requested order', () => {
  assert.match(pageSource, /\{ id: 'data', label: 'Data Labeling'/);
  assert.match(pageSource, /\{ id: 'model', label: 'Model Inspection'/);
  assert.match(pageSource, /\{ id: 'performance', label: 'Performance'/);
  assert.match(pageSource, /\{ id: 'visualization', label: 'Data Visualization'/);
  assert.match(pageSource, /\{ id: 'logs', label: 'Program Logs'/);
  assert.match(pageSource, /data-ann-workspace-pages/);
  assert.match(pageSource, /data-ann-workspace-page="visualization"/);
  assert.match(pageSource, /grid-cols-5/);
  assert.match(pageSource, /role="tablist"/);
  assert.match(pageSource, /role="tabpanel"/);
  assert.match(pageSource, /isVisible=\{workspacePage === 'model'\}/);
});

test('Cluster and ANN logs append chronologically and follow the latest row', () => {
  assert.match(clusterPageSource, /setLogMessages\(prevLogs => \[\.\.\.prevLogs, logEntry\]\)/);
  assert.match(pageSource, /setLogMessages\(prevLogs => \[\.\.\.prevLogs\.slice\(-199\), logEntry\]\)/);
  assert.match(logPanelSource, /scrollContainer\.scrollTop = scrollContainer\.scrollHeight/);
  assert.match(logPanelSource, /role="log"/);
  assert.doesNotMatch(logPanelSource, /scrollTop = 0/);
});

test('Desktop and landscape phones share the same bounded ANN workspace', () => {
  assert.match(pageSource, /data-ann-shell/);
  assert.match(pageSource, /h-full min-h-0 overflow-hidden/);
  assert.match(pageSource, /data-ann-content/);
  assert.match(pageSource, /min-h-0 flex-1/);
  assert.match(pageSource, /flex-1 overflow-hidden/);
  assert.match(pageSource, /h-full min-h-0 grid-cols-\[3fr_1fr\]/);
  assert.match(mobileLayoutSource, /data-ann-layout-wrapper/);
  assert.match(mobileLayoutSource, /h-full overflow-hidden/);
  assert.match(mobileLayoutSource, /orientation: landscape/);
  assert.match(mobileLayoutSource, /inert=\{!view.open\}/);
  assert.match(mobileLayoutSource, /data-rotate-studio/);
  assert.doesNotMatch(pageSource, /h-\[(85vh|980px)\]/);
});

test('Cluster and ANN share a fixed footer and give desktop panel height to their workspaces', () => {
  assert.match(clusterPageSource, /<AppFooter onAbout=\{handleToggleAboutDialog\} \/>/);
  assert.match(pageSource, /<AppFooter onAbout=\{handleToggleAboutDialog\} \/>/);
  assert.match(appFooterSource, /h-10 min-h-10 max-h-10/);
  assert.match(clusterPageSource, /data-cluster-shell/);
  assert.match(clusterPageSource, /data-cluster-content/);
  assert.match(clusterPageSource, /pb-0/);
  assert.match(pageSource, /pb-0/);
  assert.match(annControlsSource, /h-full min-h-0/);
});

test('switching an active session to Automatic waits for explicit authorization', () => {
  assert.match(pageSource, /setIsAutomaticTrainingArmed\(false\)/);
  assert.match(pageSource, /const handleStartAutomaticTraining = useCallback/);
  assert.match(pageSource, /\|\| !isAutomaticTrainingArmed/);
  assert.match(pageSource, /onStartAutomaticTraining=\{handleStartAutomaticTraining\}/);
  assert.match(pageSource, /Click Train Automatic to resume this session/);
});

test('ANN program logs cover training modes, epochs, and both inference paths', () => {
  assert.match(pageSource, /\[ANN Train\]\[\$\{getTrainingModeLabel\(mode\)\}\] Epoch/);
  assert.match(pageSource, /\[ANN Train\]\[Internal Steps\]/);
  assert.match(pageSource, /\[ANN Infer\]\[Dataset\]/);
  assert.match(pageSource, /\[ANN Infer\]\[Uploaded\]/);
});
