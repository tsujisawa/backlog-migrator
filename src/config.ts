import dotenv from 'dotenv';

dotenv.config();

export interface IssueFilter {
  createdSince?: string;
  updatedSince?: string;
  issueKeyFrom?: string;
  issueKeyTo?: string;
  issueKeys?: string[];
}

export interface Config {
  backlogSpaceUrl: string;
  backlogApiKey: string;
  sourceProjectKey: string;
  targetProjectKey: string;
  migrateIssues: boolean;
  migrateWiki: boolean;
  migrateAttachments: boolean;
  migrateComments: boolean;
  dryRun: boolean;
  issueFilter: IssueFilter;
}

function getEnvVar(key: string, defaultValue?: string): string {
  const value = process.env[key] || defaultValue;
  if (!value) {
    throw new Error(`Environment variable ${key} is required`);
  }
  return value;
}

function getEnvBool(key: string, defaultValue: boolean = false): boolean {
  const value = process.env[key];
  if (!value) return defaultValue;
  return value.toLowerCase() === 'true';
}

function getEnvOptional(key: string): string | undefined {
  const value = process.env[key];
  return value && value.trim() !== '' ? value : undefined;
}

function parseIssueFilter(): IssueFilter {
  const filter: IssueFilter = {};

  const createdSince = getEnvOptional('FILTER_CREATED_SINCE');
  if (createdSince) {
    filter.createdSince = createdSince;
  }

  const updatedSince = getEnvOptional('FILTER_UPDATED_SINCE');
  if (updatedSince) {
    filter.updatedSince = updatedSince;
  }

  const issueKeyFrom = getEnvOptional('FILTER_ISSUE_KEY_FROM');
  if (issueKeyFrom) {
    filter.issueKeyFrom = issueKeyFrom;
  }

  const issueKeyTo = getEnvOptional('FILTER_ISSUE_KEY_TO');
  if (issueKeyTo) {
    filter.issueKeyTo = issueKeyTo;
  }

  const issueKeys = getEnvOptional('FILTER_ISSUE_KEYS');
  if (issueKeys) {
    filter.issueKeys = issueKeys.split(',').map(key => key.trim()).filter(key => key !== '');
  }

  return filter;
}

export const config: Config = {
  backlogSpaceUrl: getEnvVar('BACKLOG_SPACE_URL'),
  backlogApiKey: getEnvVar('BACKLOG_API_KEY'),
  sourceProjectKey: getEnvVar('SOURCE_PROJECT_KEY'),
  targetProjectKey: getEnvVar('TARGET_PROJECT_KEY'),
  migrateIssues: getEnvBool('MIGRATE_ISSUES', true),
  migrateWiki: getEnvBool('MIGRATE_WIKI', true),
  migrateAttachments: getEnvBool('MIGRATE_ATTACHMENTS', true),
  migrateComments: getEnvBool('MIGRATE_COMMENTS', true),
  dryRun: getEnvBool('DRY_RUN', false),
  issueFilter: parseIssueFilter(),
};
