/* Portable, credential-free workspace and configuration backup formats. */
const fullFormat = 'folio-backup';
const configurationFormat = 'folio-configuration';
const formatVersion = 1;
const configurationKeys = [
  'currency',
  'reportRate',
  'reportDate',
  'assetCategories',
  'assetGroups',
  'accounts',
  'unassignedCashAssignment',
];

const clone = value => structuredClone(value);

export function createFullBackup(workspace, exportedAt = new Date().toISOString()) {
  return { format: fullFormat, formatVersion, exportedAt, workspace: clone(workspace) };
}

export function createConfigurationBackup(workspace, exportedAt = new Date().toISOString()) {
  const configuration = {};
  for (const key of configurationKeys) {
    if (workspace[key] !== undefined) configuration[key] = clone(workspace[key]);
  }
  return { format: configurationFormat, formatVersion, exportedAt, configuration };
}

export function unpackBackup(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  if (value.format === fullFormat && value.formatVersion === formatVersion && value.workspace) {
    return { kind: 'full', workspace: value.workspace };
  }
  if (value.format === configurationFormat && value.formatVersion === formatVersion && value.configuration) {
    return { kind: 'configuration', configuration: value.configuration };
  }
  if (value.version === 1) return { kind: 'full', workspace: value };
  return null;
}

function mergeById(current = [], incoming = []) {
  const rows = new Map(current.map(row => [row.id, clone(row)]));
  for (const row of incoming) rows.set(row.id, clone(row));
  return [...rows.values()];
}

export function applyConfiguration(workspace, configuration) {
  const next = clone(workspace);
  next.currency = configuration.currency;
  next.reportRate = configuration.reportRate;
  next.reportDate = configuration.reportDate;
  next.assetCategories = mergeById(next.assetCategories, configuration.assetCategories);
  next.assetGroups = mergeById(next.assetGroups, configuration.assetGroups);
  next.accounts = mergeById(next.accounts, configuration.accounts);
  if (configuration.unassignedCashAssignment === undefined) delete next.unassignedCashAssignment;
  else next.unassignedCashAssignment = clone(configuration.unassignedCashAssignment);
  return next;
}
