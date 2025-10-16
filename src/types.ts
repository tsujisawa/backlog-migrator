// Backlog API Types

export interface BacklogIssue {
  id: number;
  projectId: number;
  issueKey: string;
  keyId: number;
  issueType: {
    id: number;
    projectId: number;
    name: string;
    color: string;
    displayOrder: number;
  };
  summary: string;
  description: string;
  resolution?: {
    id: number;
    name: string;
  };
  priority: {
    id: number;
    name: string;
  };
  status: {
    id: number;
    projectId: number;
    name: string;
    color: string;
    displayOrder: number;
  };
  assignee?: {
    id: number;
    userId: string;
    name: string;
    roleType: number;
    lang: string;
    mailAddress: string;
  };
  category: Array<{
    id: number;
    name: string;
    displayOrder: number;
  }>;
  versions: Array<{
    id: number;
    projectId: number;
    name: string;
    description: string;
    startDate?: string;
    releaseDueDate?: string;
    archived: boolean;
    displayOrder: number;
  }>;
  milestone: Array<{
    id: number;
    projectId: number;
    name: string;
    description: string;
    startDate?: string;
    releaseDueDate?: string;
    archived: boolean;
    displayOrder: number;
  }>;
  startDate?: string;
  dueDate?: string;
  estimatedHours?: number;
  actualHours?: number;
  parentIssueId?: number;
  createdUser: {
    id: number;
    userId: string;
    name: string;
    roleType: number;
    lang: string;
    mailAddress: string;
  };
  created: string;
  updatedUser?: {
    id: number;
    userId: string;
    name: string;
    roleType: number;
    lang: string;
    mailAddress: string;
  };
  updated?: string;
  customFields: Array<any>;
  attachments: Array<{
    id: number;
    name: string;
    size: number;
    createdUser: {
      id: number;
      userId: string;
      name: string;
      roleType: number;
      lang: string;
      mailAddress: string;
    };
    created: string;
  }>;
  sharedFiles: Array<any>;
  stars: Array<any>;
}

export interface BacklogComment {
  id: number;
  content: string;
  changeLog: Array<any>;
  createdUser: {
    id: number;
    userId: string;
    name: string;
    roleType: number;
    lang: string;
    mailAddress: string;
  };
  created: string;
  updated?: string;
  stars: Array<any>;
  notifications: Array<any>;
  attachments?: Array<{
    id: number;
    name: string;
    size: number;
    createdUser: {
      id: number;
      userId: string;
      name: string;
      roleType: number;
      lang: string;
      mailAddress: string;
    };
    created: string;
  }>;
}

export interface BacklogWiki {
  id: number;
  projectId: number;
  name: string;
  content: string;
  tags: Array<{
    id: number;
    name: string;
  }>;
  attachments: Array<{
    id: number;
    name: string;
    size: number;
    createdUser: {
      id: number;
      userId: string;
      name: string;
      roleType: number;
      lang: string;
      mailAddress: string;
    };
    created: string;
  }>;
  sharedFiles: Array<any>;
  stars: Array<any>;
  createdUser: {
    id: number;
    userId: string;
    name: string;
    roleType: number;
    lang: string;
    mailAddress: string;
  };
  created: string;
  updatedUser?: {
    id: number;
    userId: string;
    name: string;
    roleType: number;
    lang: string;
    mailAddress: string;
  };
  updated?: string;
}

export interface BacklogProject {
  id: number;
  projectKey: string;
  name: string;
  chartEnabled: boolean;
  subtaskingEnabled: boolean;
  projectLeaderCanEditProjectLeader: boolean;
  useWikiTreeView: boolean;
  textFormattingRule: string;
  archived: boolean;
}

export interface BacklogAttachment {
  id: number;
  name: string;
  size: number;
}

export interface MigrationResult {
  success: boolean;
  sourceId: number;
  targetId?: number;
  error?: string;
}

export interface MigrationStats {
  issuesMigrated: number;
  issuesFailed: number;
  wikisMigrated: number;
  wikisFailed: number;
  attachmentsMigrated: number;
  attachmentsFailed: number;
  commentsMigrated: number;
  commentsFailed: number;
}
